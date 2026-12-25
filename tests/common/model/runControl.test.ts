/**
 * Where a run starts, how it is resumed, and what playback shows: the state at t = 0 and at the
 * cursor, positions set while paused, and readouts that agree with the graphs.
 */

import { describe, expect, it } from "vitest";
import type { DataSeries } from "../../../src/common/model/DataSeries.js";
import { FUNCTION_PRESETS } from "../../../src/common/model/functionPresets.js";
import { MotionStrategy } from "../../../src/common/model/MotionStrategy.js";
import { MovingManModel } from "../../../src/common/model/MovingManModel.js";
import MovingManConstants from "../../../src/MovingManConstants.js";

const FIXED_DT: number = MovingManConstants.FIXED_DT;
const HALF_WIDTH: number = MovingManConstants.HALF_CONTAINER_WIDTH;

const stepN = (model: MovingManModel, n: number): void => {
  for (let i = 0; i < n; i++) {
    model.step(FIXED_DT);
  }
};

const choosePreset = (model: MovingManModel, label: string): void => {
  const preset = FUNCTION_PRESETS.find((p) => p.labelString === label);
  if (!preset) {
    throw new Error(`no preset ${label}`);
  }
  model.movingMan.functionProperty.value = preset;
};

const points = (series: DataSeries) =>
  Array.from({ length: series.size() }, (_, i) => series.getPoint(i)).filter((p) => p !== undefined);

const recordConstantVelocity = (model: MovingManModel, velocity: number, steps: number): void => {
  model.movingMan.setVelocityDriven();
  model.movingMan.velocityProperty.value = velocity;
  model.play();
  stepN(model, steps);
};

describe("positions set while paused", () => {
  it("the run starts from the new position, without a jump back or a velocity spike", () => {
    const model = new MovingManModel();
    model.play();
    stepN(model, 24);
    model.pause();
    model.movingMan.setPositionDriven();
    model.movingMan.setMousePosition(8);
    expect(model.movingMan.positionProperty.value).toBe(8);

    model.play();
    for (let i = 0; i < 24; i++) {
      model.step(FIXED_DT);
      expect(model.movingMan.positionProperty.value).toBe(8);
    }
    for (const series of [model.movingMan.velocityGraphSeries, model.movingMan.accelerationGraphSeries]) {
      for (const p of points(series)) {
        expect(p.value).toBeCloseTo(0, 9);
      }
    }
  });

  it("keeps the velocity set beforehand, so initial values can be set in any order", () => {
    const model = new MovingManModel();
    model.movingMan.setVelocityDriven();
    model.movingMan.velocityProperty.value = 3;
    model.movingMan.setPositionDriven();
    model.movingMan.setMousePosition(-5);
    model.movingMan.setAccelerationDriven();
    model.movingMan.accelerationProperty.value = 1;
    model.play();
    stepN(model, 24);
    expect(model.movingMan.velocityProperty.value).toBeCloseTo(4, 9);
    expect(model.movingMan.positionProperty.value).toBeCloseTo(-1.5, 9);
  });
});

describe("playback", () => {
  it("shows the graphs' velocity and acceleration at the cursor for dragged motion", () => {
    const model = new MovingManModel();
    const man = model.movingMan;
    model.play();
    for (let i = 1; i <= 240; i++) {
      man.setMousePosition(5 * Math.sin(2 * i * FIXED_DT));
      model.step(FIXED_DT);
    }
    model.stopRecording();
    for (let t = 0; t <= 10; t += 0.31) {
      model.setPlaybackTime(t);
      expect(man.velocityProperty.value).toBeCloseTo(man.velocityGraphSeries.getClosestPoint(t)?.value ?? NaN, 5);
      expect(man.accelerationProperty.value).toBeCloseTo(
        man.accelerationGraphSeries.getClosestPoint(t)?.value ?? NaN,
        5,
      );
    }
  });

  it("shows positions recorded past the walls, whatever the walls setting is now", () => {
    const model = new MovingManModel();
    model.wallsEnabledProperty.value = false;
    choosePreset(model, "3·t − 5");
    stepN(model, 192);
    model.stopRecording();
    model.setPlaybackTime(7);
    model.wallsEnabledProperty.value = true;
    expect(model.movingMan.positionProperty.value).toBeCloseTo(16, 9);
    model.setPlaybackTime(6);
    expect(model.movingMan.positionProperty.value).toBeCloseTo(13, 9);

    // Recording from there obeys the walls again.
    model.record();
    expect(model.movingMan.positionProperty.value).toBe(HALF_WIDTH);
    expect(model.movingMan.velocityProperty.value).toBe(0);
  });

  it("the play button replays a finished recording from the start", () => {
    const model = new MovingManModel();
    recordConstantVelocity(model, 1, 24);
    model.stopRecording();
    model.setPlaybackTime(model.furthestRecordedTimeProperty.value);
    // The button sets the Property directly rather than calling play().
    model.isPlayingProperty.value = true;
    expect(model.timeProperty.value).toBe(0);
    stepN(model, 3);
    expect(model.isPlayingProperty.value).toBe(true);
  });
});

describe("the start of a preset", () => {
  it("has the preset's exact x, v and a, in the readouts and at t = 0 of the graphs", () => {
    const model = new MovingManModel();
    choosePreset(model, "t² − 8");
    stepN(model, 72);
    choosePreset(model, "Cruise, brake, stop");
    stepN(model, 24);
    model.stopRecording();
    const man = model.movingMan;
    expect(model.timeProperty.value).toBe(0);
    expect(man.positionProperty.value).toBe(-8);
    expect(man.velocityProperty.value).toBe(4);
    expect(man.accelerationProperty.value).toBe(0);
    expect(man.positionGraphSeries.getPoint(0)).toEqual({ time: 0, value: -8 });
    expect(man.velocityGraphSeries.getPoint(0)).toEqual({ time: 0, value: 4 });
    expect(man.accelerationGraphSeries.getPoint(0)).toEqual({ time: 0, value: 0 });
  });

  it("gives √(20·t) − 10 its first-step velocity at t = 0, where the true one is infinite", () => {
    const model = new MovingManModel();
    choosePreset(model, "√(20·t) − 10");
    const v0 = model.movingMan.velocityProperty.value;
    model.step(FIXED_DT);
    expect(v0).toBeCloseTo(model.movingMan.velocityProperty.value, 9);
  });
});

describe("recording over a run", () => {
  it("keeps the frame at the cursor and leaves no gap", () => {
    const model = new MovingManModel();
    recordConstantVelocity(model, 2, 96);
    model.stopRecording();
    model.setPlaybackTime(2);
    model.record();
    recordConstantVelocity(model, 2, 24);

    const man = model.movingMan;
    for (const series of [man.positionGraphSeries, man.velocityGraphSeries]) {
      const pts = points(series);
      expect(pts).toHaveLength(73);
      for (let i = 1; i < pts.length; i++) {
        expect((pts[i]?.time ?? NaN) - (pts[i - 1]?.time ?? NaN)).toBeCloseTo(FIXED_DT, 9);
      }
    }
    for (const p of points(man.accelerationGraphSeries)) {
      expect(p.value).toBeCloseTo(0, 9);
    }
    model.stopRecording();
    model.setPlaybackTime(2);
    expect(man.positionProperty.value).toBeCloseTo(4, 9);
  });

  it("resumes from the time of the frame shown when the cursor is between samples", () => {
    const model = new MovingManModel();
    recordConstantVelocity(model, 2, 96);
    model.stopRecording();
    model.setPlaybackTime(2 + 0.4 * FIXED_DT);
    model.record();
    expect(model.timeProperty.value).toBeCloseTo(2, 9);
  });

  it("keeps the frame at the cursor even if nothing new is recorded", () => {
    const model = new MovingManModel();
    recordConstantVelocity(model, 2, 96);
    model.stopRecording();
    model.setPlaybackTime(2);
    model.record();
    model.stopRecording();
    model.setPlaybackTime(2);
    expect(model.movingMan.positionProperty.value).toBeCloseTo(4, 9);
  });
});

describe("a man pressed against an elastic wall", () => {
  it("comes to rest without colliding over and over", () => {
    for (const side of [-1, 1]) {
      for (const a of [1, 5, 20]) {
        const model = new MovingManModel({ noRecording: true });
        model.elasticWallsProperty.value = true;
        let collisions = 0;
        model.movingMan.collideEmitter.addListener(() => collisions++);
        model.movingMan.setMousePosition(side * HALF_WIDTH);
        model.movingMan.setAccelerationDriven();
        model.movingMan.accelerationProperty.value = side * a;
        model.play();
        stepN(model, 240);
        expect(collisions).toBe(0);
        expect(model.movingMan.positionProperty.value).toBe(side * HALF_WIDTH);
        expect(model.movingMan.velocityProperty.value).toBe(0);
      }
    }
  });
});

describe("turning the walls on", () => {
  it("stops a man beyond them in acceleration mode too", () => {
    const model = new MovingManModel();
    model.wallsEnabledProperty.value = false;
    model.movingMan.setMousePosition(16);
    model.movingMan.setAccelerationDriven();
    model.movingMan.velocityProperty.value = 8;
    model.wallsEnabledProperty.value = true;
    expect(model.movingMan.positionProperty.value).toBe(HALF_WIDTH);
    expect(model.movingMan.velocityProperty.value).toBe(0);
    expect(model.movingMan.motionStrategyProperty.value).toBe(MotionStrategy.ACCELERATION);
  });
});

describe("Play and Step availability", () => {
  it("are off when the recording is full and back on in playback", () => {
    const model = new MovingManModel();
    expect(model.canPlayProperty.value).toBe(true);
    model.play();
    stepN(model, 480);
    expect(model.canPlayProperty.value).toBe(false);
    expect(model.canStepProperty.value).toBe(false);
    model.play();
    expect(model.isPlayingProperty.value).toBe(false);

    model.stopRecording();
    expect(model.canPlayProperty.value).toBe(true);
    expect(model.canStepProperty.value).toBe(true);
    model.setPlaybackTime(20);
    expect(model.canPlayProperty.value).toBe(true);
    expect(model.canStepProperty.value).toBe(false);
  });

  it("are off in playback with nothing recorded, and erasing returns to Record", () => {
    const model = new MovingManModel();
    model.stopRecording();
    expect(model.canPlayProperty.value).toBe(false);
    model.record();
    recordConstantVelocity(model, 1, 24);
    model.stopRecording();
    model.clear();
    expect(model.recordingProperty.value).toBe(true);
    expect(model.canPlayProperty.value).toBe(true);
  });
});
