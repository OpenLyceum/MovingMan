# AGENTS.md — Moving Man

Sim-specific context for AI assistants. General SceneryStack guidance: [OpenLyceum/.github/AGENTS.md](https://github.com/OpenLyceum/.github/blob/main/AGENTS.md).

## Project

SceneryStack port of the PhET Java *Moving Man* simulation. Two screens: **Introduction** (play area + sliders, live motion, no graphs) and **Charts** (record/playback time-series graphs). The man moves in **1D**; you drive one kinematic quantity and the other two are derived.

Physics for educators: `doc/model.md`. Architecture: `doc/implementation-notes.md`.

## Key files

| Area | Location |
|---|---|
| Screens | `src/intro/IntroScreen.ts` + `view/IntroScreenView.ts`, `src/charts/ChartsScreen.ts` + `view/ChartsScreenView.ts` |
| Model | `src/common/model/MovingManModel.ts` (screen state + step), `MovingMan.ts` (kinematics + motion strategies), `DataSeries.ts` (time-series buffers), `MotionStrategy.ts`, `functionPresets.ts` (x(t) presets) |
| Constants | `src/MovingManConstants.ts` |
| Numerics | `model/motionMath.ts` (centered derivatives), `model/binarySearch.ts` |
| View | `src/common/view/ChartNode.ts`, `MovingManSpriteNode.ts`, `PlayAreaNode.ts`, `MovingManScreenSummaryContent.ts` |
| Sounds | `view/MovingManSounds.ts` — wall collision thud + grunt |
| A11y helpers | `view/speakValueOnFocus.ts` — announces the man's position / chart cursor time while focused |
| Colors / strings | `MovingManColors.ts`, `MovingManNamespace.ts`, `src/i18n/StringManager.ts` |

## Model

`MovingManModel` owns the screen-level state and the play/record loop; `MovingMan` owns the man's kinematics. `MotionStrategy` is a string-union (`position` / `velocity` / `acceleration`) — the **driving** quantity; the others are derived from it.

| Property | Owner · type | Meaning |
|---|---|---|
| `recordingProperty` | model · `BooleanProperty` (true) | recording vs. playback |
| `isPlayingProperty` | model · `BooleanProperty` (false) | play/pause |
| `timeProperty` / `furthestRecordedTimeProperty` | model · `NumberProperty` (s) | playback cursor / recording length |
| `playbackSpeedProperty` | model · `NumberProperty` | playback rate multiplier |
| `wallsEnabledProperty` | model · `BooleanProperty` | bound the man between walls |
| `elasticWallsProperty` | model · `BooleanProperty` (false) | slider-driven motion bounces (v → −v) instead of stopping |
| `showVelocityVectorProperty` / `showAccelerationVectorProperty` | model · `BooleanProperty` | vector overlays |
| `canPlayProperty` / `canStepProperty` | model · derived | whether Play / Step can advance (off at `MAX_TIME`, or in playback with nothing recorded) |
| `targetPositionProperty` | man · `NumberProperty` (m) | where user input is sending the man; the Position slider follows it |
| `positionProperty` / `velocityProperty` / `accelerationProperty` | man · `NumberProperty` (m, m/s, m/s²) | kinematics |
| `motionStrategyProperty` | man · `Property<MotionStrategy>` (default `position`) | which quantity drives motion |
| `functionProperty` | man · `Property<MovingManFunctionPreset \| null>` | active x(t) preset, or null |

### Stepping, derivation & walls

- **Fixed timestep accumulator.** `step(dt)` runs whole `FIXED_DT` slices (capped by `MAX_CATCHUP_STEPS`), gated on play state; recording vs. playback branches per slice. Introduction uses `noRecording: true` for live-only motion.
- **Strategy determines derivation direction:** position-driven → velocity & acceleration by **differentiation** (`estimatedCenteredDerivatives` over the data series, with mid-point smoothing); velocity-driven → position by **integration**, acceleration by differentiation; acceleration-driven → velocity & position by integration (trapezoidal mid-velocity). x(t) presets use their **exact** `velocity`/`acceleration` functions. `snapToZero` cleans tiny residuals so a parked man reads exactly 0.
- **Graph alignment:** differentiated points are plotted at their centered sample time (`addDerivativeSample`), not restamped to "now", so the x/v/a graphs line up; `addGraphPoint` keeps every graph series strictly increasing in time.
- **Starting samples:** `ensureSampleAt` samples the instant a step starts from (t = 0, after a reposition, at a re-record cursor) in the windows, graphs and history. `setMousePosition` eases while running but calls `placeAt` while paused, which restarts the windows so the jump is not differentiated.
- **Playback readouts:** v and a come from the graph series at the cursor, not from the lagged live values, so history stores only position and strategy.
- **Walls:** `clampIfWalled` clamps the new position to the wall. Slider-driven impacts go through `recordWallImpact` (no differentiated a-spike): inelastic zeroes v (acceleration mode also switches to velocity-driven); elastic (`elasticWallsProperty`) reverses v at the exact impact time (`bounceOffWall`), except that a man pressed against the wall with too little energy to bounce (`restsOnWall`) stops there. `collideEmitter` fires → `MovingManSounds` thud. Playback does not overwrite the walls toggle, and ignores it: recorded positions beyond the walls are shown as is until recording resumes.
- **Time limit:** recording stops at exactly `MAX_TIME`; the clock never advances past it (or past the end of a recording in playback), and Play at the end of a recording replays from 0. Limits are compared with `TIME_EPSILON` because summed `FIXED_DT` drifts.
- **User input during playback:** dragging the man or touching a slider calls `takeControlFromPlayback()`, which records over the rest of the run from the cursor. A drag also starts playing; a slider keeps the play/pause state so initial values can be set while paused.
- **Presets:** choosing an x(t) preset sets the strategy to `position` (directly, since `setPositionDriven()` clears the preset). Rewind (the Intro restart button, the Charts rewind button) restarts the clock and puts the man in the preset's t = 0 state (x, v and a), so a preset can be replayed without re-picking it.
- **Charts tangent lines:** a view-only toggle draws a dashed tangent at the cursor on the x and v charts (`ChartNode` `tangent` option / `tangentSegment`).
- **Preferences** (walls, elastic walls, vector arrows) apply live (lazy-linked to the model Properties) and are re-applied as defaults by Reset All.
- `DataSeries` keeps parallel *model* and *graph* series per quantity (plus a `mouseDataSeries` for pointer drags) feeding the Charts screen.

## Accessibility

Follows the shared [OpenLyceum accessibility convention](https://github.com/OpenLyceum/Baton/blob/main/ACCESSIBILITY.md).
Both screens register the shared `MovingManScreenSummaryContent` (live current-details: the man's
position/velocity/acceleration + playback state) via the `screenSummaryContent` super-option, and
order the PDOM through `pdomPlayAreaNode`/`pdomControlAreaNode`. The draggable man and the chart
time cursor have help text and speak their value (position / time) after keyboard moves via
`speakValueOnFocus`; the Charts keyboard-help dialog documents cursor scrubbing (arrows, Home/End). A11y strings live under `a11y` in
each locale JSON, nested per screen (`a11y.intro`, `a11y.charts`, shared text in `a11y.common`), via
`StringManager.getA11yStrings()` / `getIntroA11yStrings()` / `getChartsA11yStrings()`.

## Compliance carve-outs

None. This sim follows the template, the compliance audit and the skill probes without approved deviations.

## Design decisions

Deliberate departures from fleet conventions, kept here to explain them. No Baton check reads this section; exemptions a check needs stay under Compliance carve-outs.

- **Domain clock:** recording/playback uses the model's own `recordingProperty` / `isPlayingProperty` / `timeProperty` instead of composing fleet-standard `TimeModel`.
- **PWA splash:** `background_color` is `#ffffff` (and `index.html` body matches) because this PhET port uses a light play area; other sims keep `#000000`.

## Testing

| Path | Purpose |
|---|---|
| `vitest.config.ts` | `happy-dom` environment, `setupFiles`, `execArgv: ["--expose-gc"]` |
| `tests/setup.ts` | Canvas / AudioContext mocks + `init({ name: "…" })` before SceneryStack imports |
| `tests/**/*.test.ts` | Model/physics unit tests — mirror `src/` under `tests/` |
| `tests/memory-leak.test.ts` | WeakRef + `forceGC` dispose regression (fleet pattern) |

Actual specs:

- `tests/common/model/MovingManModel.test.ts`
- `tests/common/model/kinematics.test.ts` (closed-form physics, graph alignment, walls)
- `tests/common/model/{motionMath,binarySearch,DataSeries,functionPresets}.test.ts`
- `tests/common/model/runControl.test.ts` (run starts, re-recording, playback readouts, Play/Step availability)
- `tests/common/view/VariableControl.test.ts` (true-value readout, slider target)
- `tests/precache.test.ts` (asset types vs. `sim.config.json`)
- `tests/common/view/ChartNode.test.ts` (time-window follow, tangent geometry)
- `tests/memory-leak.test.ts`

Run `npm test`. CI runs the suite when a `test` script is present.

## Development notes

- Free-form x(t) formula entry replaced by an **x(t) preset menu** (`FunctionComboBox`) — SceneryStack has no built-in text input.
- Man rendered as a sprite with walking animation and wall-collision lean. Easter-egg cloud animation from the original is not included.
- Enums use a `const` object + string-literal union (not a TS `enum`) to stay compatible with `erasableSyntaxOnly`.
