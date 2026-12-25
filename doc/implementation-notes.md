# Moving Man — Implementation Notes

See the [model](model.md) for the control modes and physical meaning of the graphs.

## Architecture

`IntroScreen` and `ChartsScreen` each create a `MovingManModel`. It owns time,
recording and preferences. `MovingMan` owns the motion strategy, kinematics,
pointer samples and separate model and graph series. Introduction sets
`noRecording: true`. Its graph series are bounded rolling buffers, while
Charts keeps time-limited series for plotting and a separate state history
for playback. A false `recordingProperty` alone cannot identify playback.
Use `playingBack()`.

## Key design decisions

- Speed scales incoming elapsed time. Both recording and replay consume
  1/24 s slices, with at most ten per frame. `TIME_EPSILON` lets the clock
  snap to the endpoint despite accumulated rounding error. Play at the
  end of playback starts again at zero. This is linked to `isPlayingProperty`
  because the play button sets it directly. `canPlayProperty` and
  `canStepProperty` disable the buttons when the clock cannot advance.
- `ensureSampleAt` runs before each step and samples its starting instant if
  that is missing. `placeAt` empties the rolling windows, so a reposition is
  neither smoothed nor differentiated. `clearHistoryAfter` reloads them from
  the kept graph samples. `targetPositionProperty` holds the user's target,
  which the Position slider follows while the man catches up.
- `VariableControl` replaces NumberControl's display, which can only show the
  clamped slider value, with one bound to the man's true value.
- `src/MovingManConstants.ts` derives the sample capacities from
  `DERIVATIVE_RADIUS`. Two centered derivatives require 4R + 1 positions.
  `addDerivativeSample` keeps the center timestamp. `addGraphPoint` rejects
  non-increasing times when a strategy change would duplicate an earlier
  sample. `snapToZero` removes small numerical residuals from readouts.
- `recordWallImpact` restarts derivative histories after a velocity jump.
  `bounceOffWall` solves the within-step crossing before applying the
  remaining displacement. A collision also triggers `collideEmitter` for
  sound. The walls setting stays editable during playback but does not
  affect the recorded motion. `wallsEnabled` and `elasticWalls`
  initialize the preferences, which are reapplied on reset.
- Selecting a function in `functionPresets.ts` starts a fresh run. The
  listener assigns the position strategy directly because `setPositionDriven`
  would clear the function. Rewinding a live preset restores x(0), v(0) and a(0).
  `takeControlFromPlayback` discards history from the cursor onward and
  preserves pause state so sliders can set initial conditions.

## Chart interaction and accessibility

`ChartNode` follows the cursor after it passes 90% of a zoomed time window.
`tangentSegment` uses the nearest slope's timestamp to find the matching
ordinate and hides the line if the slope is more than 0.5 s away. The
tangent toggle belongs to the Charts view.

The chart becomes focusable during playback. Left and right scrub, Home
and End jump to the endpoints. `speakValueOnFocus` announces cursor time
or the man's position as the focused control changes.

## Testing

`kinematics.test.ts` checks closed-form motion, graph alignment, both
impact responses and overwriting part of a run. `MovingManModel.test.ts`
covers endpoint handling, preferences and preset restarts.
`runControl.test.ts` covers starting states, re-recording at the cursor,
playback readouts and Play/Step availability. `VariableControl.test.ts` checks
out-of-range readouts and the slider target.
`functionPresets.test.ts` compares derivatives with numerical estimates
and checks the braking transitions. `ChartNode.test.ts` checks window
following and tangent geometry, including missing and delayed samples.
