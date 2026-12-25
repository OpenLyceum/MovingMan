/**
 * MovingManModel.ts
 *
 * The simulation model: owns the man, advances him on a fixed timestep, and (on the
 * Charts screen) records his state over time so it can be played back and scrubbed.
 * Ported from the original moving-man-simulation.js + its Simulation base. Backbone
 * change-events become axon Properties; the recorded-state machinery is preserved.
 *
 * The Introduction screen constructs this with `noRecording: true`, which makes the
 * man run live (no history) and the graph series behave as short rolling windows.
 */

import { BooleanProperty, DerivedProperty, NumberProperty, type TReadOnlyProperty } from "scenerystack/axon";
import type { TModel } from "scenerystack/joist";
import { secondsUnit } from "scenerystack/scenery-phet";
import MovingManConstants from "../../MovingManConstants.js";
import type { MovingManPreferencesModel } from "../../preferences/MovingManPreferencesModel.js";
import movingManQueryParameters from "../../preferences/movingManQueryParameters.js";
import { closestIndex } from "./binarySearch.js";
import { MotionStrategy } from "./MotionStrategy.js";
import type { ManState } from "./MovingMan.js";
import { type ManContext, MovingMan } from "./MovingMan.js";

const { FIXED_DT, MAX_CATCHUP_STEPS, HALF_CONTAINER_WIDTH, MAX_TIME } = MovingManConstants;

// Summing FIXED_DT drifts (480 slices of 1/24 s reach 20.00000000000002), so time limits
// are compared with this tolerance and snapped to exactly when reached.
const TIME_EPSILON = 1e-9;

// The walls setting is deliberately not part of the record: it is a live user setting (also
// exposed in Preferences), so playback shows the recorded motion without overwriting it.
type HistoryRecord = { time: number; man: ManState };

export type MovingManModelOptions = { noRecording?: boolean; preferences?: MovingManPreferencesModel };

export class MovingManModel implements TModel, ManContext {
  public readonly halfContainerWidth = HALF_CONTAINER_WIDTH;
  public readonly maxTime = MAX_TIME;
  public readonly noRecording: boolean;

  public readonly wallsEnabledProperty = new BooleanProperty(movingManQueryParameters.wallsEnabled);
  // Slider-driven motion bounces off the walls (v → −v) instead of stopping dead.
  public readonly elasticWallsProperty = new BooleanProperty(movingManQueryParameters.elasticWalls);
  public readonly recordingProperty = new BooleanProperty(true);
  public readonly isPlayingProperty = new BooleanProperty(false);
  public readonly timeProperty = new NumberProperty(0, { units: secondsUnit });
  public readonly furthestRecordedTimeProperty = new NumberProperty(0, { units: secondsUnit });
  public readonly playbackSpeedProperty = new NumberProperty(1);

  // Whether Play / Step can do anything: not once the recording is full, nor in playback with
  // nothing recorded. Play at the end of a recording replays it, but Step has nowhere to go.
  public readonly canPlayProperty: TReadOnlyProperty<boolean>;
  public readonly canStepProperty: TReadOnlyProperty<boolean>;

  // Vector-arrow visibility (shown on the man in the play area).
  public readonly showVelocityVectorProperty = new BooleanProperty(movingManQueryParameters.showVelocityVector);
  public readonly showAccelerationVectorProperty = new BooleanProperty(movingManQueryParameters.showAccelerationVector);

  public readonly movingMan: MovingMan;

  private history: HistoryRecord[] = [];
  private historyTimes: number[] | null = null;
  private time = 0;
  private timeAccumulator = 0;

  private readonly preferences: MovingManPreferencesModel | undefined;

  public constructor(providedOptions?: MovingManModelOptions) {
    this.noRecording = providedOptions?.noRecording ?? false;
    this.preferences = providedOptions?.preferences;
    this.applyPreferences();
    if (this.noRecording) {
      this.recordingProperty.value = false;
    }
    this.movingMan = new MovingMan(this, this.noRecording);

    this.canPlayProperty = new DerivedProperty(
      [this.recordingProperty, this.timeProperty, this.furthestRecordedTimeProperty],
      (recording, time, furthest) =>
        this.noRecording || (recording ? time < this.maxTime - TIME_EPSILON : furthest > TIME_EPSILON),
    );
    this.canStepProperty = new DerivedProperty(
      [
        this.isPlayingProperty,
        this.canPlayProperty,
        this.recordingProperty,
        this.timeProperty,
        this.furthestRecordedTimeProperty,
      ],
      (isPlaying, canPlay, recording, time, furthest) =>
        !isPlaying && canPlay && (this.noRecording || recording || time < furthest - TIME_EPSILON),
    );

    // Starting playback at the end of a recording replays it from the start. Linked here because
    // the play button sets isPlayingProperty directly.
    this.isPlayingProperty.lazyLink((isPlaying) => {
      if (isPlaying && this.playingBack()) {
        this.prepareForPlayback();
        if (this.time >= this.furthestRecordedTimeProperty.value - TIME_EPSILON) {
          this.time = 0;
          this.timeProperty.value = 0;
          this.applyPlaybackState();
        }
      }
    });

    // Changing a preference applies it right away; Reset All re-applies it as the default.
    if (this.preferences) {
      this.preferences.wallsEnabledProperty.lazyLink((enabled) => {
        this.wallsEnabledProperty.value = enabled;
      });
      this.preferences.elasticWallsProperty.lazyLink((elastic) => {
        this.elasticWallsProperty.value = elastic;
      });
      this.preferences.showVelocityVectorProperty.lazyLink((visible) => {
        this.showVelocityVectorProperty.value = visible;
      });
      this.preferences.showAccelerationVectorProperty.lazyLink((visible) => {
        this.showAccelerationVectorProperty.value = visible;
      });
    }

    // When walls are toggled on, immediately clamp the man if he is currently standing
    // past the wall position so he doesn't remain outside the boundary. Playback is left alone:
    // it shows the motion as it was recorded.
    this.wallsEnabledProperty.lazyLink(() => {
      if (!this.playingBack()) {
        this.bringManInsideWalls();
      }
    });

    // Choosing a preset function restarts the run from t = 0 so the whole trajectory
    // plays out. On the Charts screen we record it live; on Intro it just runs.
    this.movingMan.functionProperty.lazyLink((preset) => {
      if (preset) {
        // A preset drives position, so make position the driving quantity (set directly:
        // setPositionDriven() would clear the preset). Otherwise choosing "Off" later hands
        // control back to a stale velocity/acceleration and the man runs off.
        this.movingMan.motionStrategyProperty.value = MotionStrategy.POSITION;
        this.pause();
        if (!this.noRecording) {
          this.recordingProperty.value = true;
        }
        this.resetTimeAndHistory();
        this.play();
      }
    });
  }

  // ── ManContext ────────────────────────────────────────────────────────────────

  public get wallsEnabled(): boolean {
    return this.wallsEnabledProperty.value;
  }

  public get elasticWalls(): boolean {
    return this.elasticWallsProperty.value;
  }

  public isPaused(): boolean {
    return !this.isPlayingProperty.value;
  }

  // ── Stepping ──────────────────────────────────────────────────────────────────

  /** Called by joist each frame with the real (variable) elapsed time. */
  public step(dt: number): void {
    if (!this.isPlayingProperty.value) {
      return;
    }
    // Playback speed scales how fast model time progresses; the integration dt itself
    // stays fixed so the derivative estimates remain stable.
    this.timeAccumulator += dt * this.playbackSpeedProperty.value;
    let steps = 0;
    while (this.timeAccumulator >= FIXED_DT && steps < MAX_CATCHUP_STEPS && this.isPlayingProperty.value) {
      this.timeAccumulator -= FIXED_DT;
      this.stepInternal(FIXED_DT);
      steps++;
    }
    if (steps >= MAX_CATCHUP_STEPS) {
      this.timeAccumulator = 0;
    }
  }

  /** Advance exactly one fixed slice regardless of play state (the Step button). */
  public stepOnce(): void {
    this.stepInternal(FIXED_DT);
  }

  /** If the walls are on and the man is beyond one, stand him at it, at rest. */
  private bringManInsideWalls(): void {
    const wallResult = this.movingMan.clampIfWalled(this.movingMan.positionProperty.value);
    if (wallResult.collided) {
      this.movingMan.placeAt(wallResult.position);
      this.movingMan.velocityProperty.value = 0;
    }
  }

  private stepInternal(delta: number): void {
    if (this.recordingProperty.value) {
      // Check the limit before advancing, so stepping at the end is a no-op rather than
      // pushing the clock past the recording.
      if (this.time + delta > this.maxTime + TIME_EPSILON) {
        this.pause();
        return;
      }
      this.recordStartingState();
      this.advanceTime(delta, this.maxTime);
      this.movingMan.update(this.time, delta);
      this.recordState();
      this.furthestRecordedTimeProperty.value = this.time;
      if (this.time >= this.maxTime) {
        this.pause();
      }
    } else if (!this.noRecording) {
      const end = this.furthestRecordedTimeProperty.value;
      if (this.time >= end - TIME_EPSILON) {
        this.pause();
        return;
      }
      this.advanceTime(delta, end);
      this.applyPlaybackState();
      if (this.time >= end) {
        this.pause();
      }
    } else {
      this.movingMan.ensureSampleAt(this.time);
      this.advanceTime(delta, Number.POSITIVE_INFINITY);
      this.movingMan.update(this.time, delta);
    }
  }

  /** Advance the clock by delta, never past limit (snapping to it when within TIME_EPSILON). */
  private advanceTime(delta: number, limit: number): void {
    const next = this.time + delta;
    this.time = next >= limit - TIME_EPSILON ? limit : next;
    this.timeProperty.value = this.time;
  }

  // ── Recording / playback ──────────────────────────────────────────────────────

  private recordState(): void {
    this.history.push({ time: this.time, man: this.movingMan.getState() });
  }

  /** Record the state a step starts from, if this instant has no up-to-date sample yet. */
  private recordStartingState(): void {
    if (this.movingMan.ensureSampleAt(this.time)) {
      this.dropHistoryFrom(this.time - FIXED_DT / 2);
      this.recordState();
    }
  }

  private dropHistoryFrom(time: number): void {
    this.history = this.history.filter((record) => record.time < time);
    this.historyTimes = null;
  }

  private applyPlaybackState(): void {
    const record = this.findStateWithClosestTime(this.time);
    if (record) {
      this.movingMan.applyState(record.time, record.man);
    }
  }

  private findStateWithClosestTime(time: number): HistoryRecord | null {
    if (!this.historyTimes) {
      return null;
    }
    const index = closestIndex(this.historyTimes, time);
    return index >= 0 ? (this.history[index] ?? null) : null;
  }

  private prepareForPlayback(): void {
    this.history.sort((a, b) => a.time - b.time);
    this.historyTimes = this.history.map((record) => record.time);
  }

  public playingBack(): boolean {
    return !(this.recordingProperty.value || this.noRecording);
  }

  // ── Public controls ───────────────────────────────────────────────────────────

  /** Start the clock. No-op when it could not advance (see canPlayProperty). */
  public play(): void {
    if (this.canPlayProperty.value) {
      this.isPlayingProperty.value = true;
    }
  }

  public pause(): void {
    this.isPlayingProperty.value = false;
  }

  /**
   * Pause and jump back to t = 0: clears the history when recording (or on the Intro screen,
   * which has none), otherwise shows the first recorded frame. With a preset active, the
   * man moves to x(0) so pressing play runs the preset again from its start.
   */
  public rewind(): void {
    this.pause();
    this.time = 0;
    this.timeProperty.value = 0;
    if (this.recordingProperty.value || this.noRecording) {
      this.resetTimeAndHistory();
    } else {
      this.applyPlaybackState();
    }
  }

  /** Pause and wipe all recorded time and history, ready to record again. */
  public clear(): void {
    this.pause();
    this.recordingProperty.value = !this.noRecording;
    this.resetTimeAndHistory();
  }

  private resetTimeAndHistory(): void {
    this.history.length = 0;
    this.historyTimes = null;
    this.timeAccumulator = 0;
    this.time = 0;
    this.timeProperty.value = 0;
    this.furthestRecordedTimeProperty.value = 0;
    this.movingMan.clear();

    // A running preset starts over from x(0), v(0), a(0).
    this.movingMan.goToPresetStart();
  }

  /**
   * Switch into record mode, recording over anything after the current cursor. The man carries on
   * from the frame shown there; the next step records that frame as the new starting point.
   */
  public record(): void {
    this.pause();
    if (this.playingBack()) {
      // The frame shown is the recorded one nearest the cursor, so resume from its own time.
      if (!this.historyTimes) {
        this.prepareForPlayback();
      }
      const shown = this.findStateWithClosestTime(this.time);
      if (shown && Math.abs(shown.time - this.time) > TIME_EPSILON) {
        this.time = shown.time;
        this.timeProperty.value = shown.time;
      }
    }
    const firstDropped = this.time - FIXED_DT / 2;
    this.dropHistoryFrom(firstDropped);
    this.movingMan.clearHistoryAfter(firstDropped);
    this.furthestRecordedTimeProperty.value = this.time;
    this.recordingProperty.value = true;
    this.bringManInsideWalls();
  }

  /**
   * The user took hold of the man (drag or slider). If that happens during playback, record
   * over the rest of the run from the current cursor so the input isn't overwritten by the
   * next playback frame. The play/pause state is kept, so paused users can still set up
   * several initial values before pressing play.
   */
  public takeControlFromPlayback(): void {
    if (!this.playingBack()) {
      return;
    }
    const wasPlaying = this.isPlayingProperty.value;
    this.record();
    if (wasPlaying) {
      this.play();
    }
  }

  /** Switch into playback mode, rewinding to the start. */
  public stopRecording(): void {
    this.pause();
    // Recording was resumed over an old run but never stepped: keep the frame at the cursor.
    const lastRecord = this.history[this.history.length - 1];
    if (lastRecord && lastRecord.time < this.time - FIXED_DT / 2) {
      this.recordStartingState();
    }
    this.prepareForPlayback();
    this.time = 0;
    this.timeProperty.value = 0;
    this.recordingProperty.value = false;
    this.applyPlaybackState();
  }

  /** Scrub to a recorded time and show that frame (used by the chart cursor). */
  public setPlaybackTime(time: number): void {
    this.time = time;
    this.timeProperty.value = time;
    if (!this.historyTimes) {
      this.prepareForPlayback();
    }
    this.applyPlaybackState();
  }

  // ── Reset ─────────────────────────────────────────────────────────────────────

  /**
   * Applies the simulation preferences (Preferences → Simulation). Called on
   * construction and Reset All so the preference defaults take effect.
   */
  private applyPreferences(): void {
    if (!this.preferences) {
      return;
    }
    this.wallsEnabledProperty.value = this.preferences.wallsEnabledProperty.value;
    this.elasticWallsProperty.value = this.preferences.elasticWallsProperty.value;
    this.showVelocityVectorProperty.value = this.preferences.showVelocityVectorProperty.value;
    this.showAccelerationVectorProperty.value = this.preferences.showAccelerationVectorProperty.value;
  }

  public reset(): void {
    this.pause();
    this.wallsEnabledProperty.reset();
    this.elasticWallsProperty.reset();
    this.recordingProperty.value = !this.noRecording;
    this.timeProperty.reset();
    this.furthestRecordedTimeProperty.reset();
    this.playbackSpeedProperty.reset();
    this.showVelocityVectorProperty.reset();
    this.showAccelerationVectorProperty.reset();

    this.movingMan.functionProperty.reset();
    this.movingMan.positionProperty.reset();
    this.movingMan.velocityProperty.reset();
    this.movingMan.accelerationProperty.reset();
    this.movingMan.motionStrategyProperty.reset();
    this.movingMan.targetPositionProperty.reset();

    this.applyPreferences();
    this.resetTimeAndHistory();
  }
}
