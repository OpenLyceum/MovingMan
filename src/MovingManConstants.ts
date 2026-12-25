/**
 * MovingManConstants.ts
 *
 * Numeric physics and layout constants, ported from the original HTML5 Moving Man
 * (itself a port of the PhET "Moving Man" Java sim). Colors live in MovingManColors;
 * user-facing strings live in StringManager.
 */

import { Range } from "scenerystack/dot";
import MovingManNamespace from "./MovingManNamespace.js";

// Half-window of the centered least-squares derivative (see DERIVATIVE_RADIUS below). Hoisted so
// the buffer sizes that depend on it are derived rather than hand-maintained.
const DERIVATIVE_RADIUS = 3;

const MovingManConstants = {
  // The track runs from -HALF_CONTAINER_WIDTH to +HALF_CONTAINER_WIDTH meters.
  CONTAINER_WIDTH: 20,
  HALF_CONTAINER_WIDTH: 10,

  // Longest stretch of motion that the Charts screen records / plays back, in seconds.
  MAX_TIME: 20,

  // The model advances on a fixed internal timestep, matching the Java original's clock
  // of 24 fps (dt = 1/24 s ≈ 41.7 ms). Every derivative / integration step is calibrated
  // around this dt, so we substep instead of using the (variable) real frame dt.
  FIXED_DT: 1 / 24,
  MAX_CATCHUP_STEPS: 10,

  // ── Derivative / sampling tuning ─────────────────────────────────────────────
  // Number of recent mouse samples averaged to smooth pointer-driven position. Kept small
  // so the man tracks the pointer closely (no laggy "rubber-banding").
  NUMBER_MOUSE_POINTS_TO_AVERAGE: 4,
  // Half-window of the centered least-squares derivative. Widened from PhET's 1 to 3: a
  // 7-point regression rejects the high-frequency noise that double-differentiating a
  // hand-dragged position otherwise dumps into the acceleration, without faking the value
  // (it is still a real least-squares slope). The trade-off is lag: each derivative is taken
  // at its most-recent *fully centered* point — DERIVATIVE_RADIUS steps back for velocity,
  // twice that for acceleration — so the readouts trail by ~RADIUS*dt ≈ 125 ms (v) and
  // ~2*RADIUS*dt ≈ 250 ms (a). The chart points keep their true (centered) time, so the x, v
  // and a graphs stay aligned; only the end of the v/a lines trails the cursor. Lower it for
  // snappier (but jitterier) readouts; 1 restores exact PhET parity. The two buffer sizes
  // below are derived from it, so any value >= 1 is safe.
  DERIVATIVE_RADIUS,
  // Fixed-size queues used to compute centered derivatives. Must hold 4*RADIUS+1 points so the
  // acceleration sample (read 2*RADIUS steps back) still has a full symmetric window of
  // velocity samples, each of which has its own full window of position samples.
  SERIES_SIZE_LIMIT: 4 * DERIVATIVE_RADIUS + 1,
  // How many recent frame times the man remembers (for the centered-derivative lookup).
  // Must exceed 2*DERIVATIVE_RADIUS so the acceleration sample time can be looked up.
  NUM_TIME_POINTS_TO_RECORD: 4 * DERIVATIVE_RADIUS,

  // ── View arrow scaling (from PhET; tuned so the arrows read well on screen) ───
  VELOCITY_SCALE: 0.2,
  ACCELERATION_SCALE: 0.8,

  // ── Control ranges ───────────────────────────────────────────────────────────
  POSITION_RANGE: new Range(-10, 10),
  VELOCITY_RANGE: new Range(-16, 16),
  ACCELERATION_RANGE: new Range(-60, 60),
  // The readouts show the man's true values, which can leave the slider ranges. They reserve
  // width for this range; anything longer is scaled to fit.
  READOUT_RANGE: new Range(-999.99, 999.99),

  // ── Chart zoom levels ────────────────────────────────────────────────────────
  // Each level is { max, step }: the axis extent and the tick/grid spacing at that
  // zoom, from zoomed out to zoomed in. The value axes start at the level that matches the
  // control ranges above, so every value a slider can set is visible; the wider levels are for
  // walls-off runs (the t² − 8 preset reaches 392 m and 40 m/s at 20 s).
  // The shared time (x) axis runs 0..max; the value (y) axes run -max..+max.
  TIME_ZOOM_LEVELS: [
    { max: 20, step: 5 },
    { max: 10, step: 2 },
    { max: 4, step: 1 },
  ],
  POSITION_ZOOM_LEVELS: [
    { max: 400, step: 200 },
    { max: 50, step: 25 },
    { max: 10, step: 5 },
    { max: 6, step: 3 },
    { max: 2, step: 1 },
  ],
  VELOCITY_ZOOM_LEVELS: [
    { max: 40, step: 20 },
    { max: 16, step: 8 },
    { max: 6, step: 3 },
    { max: 2, step: 1 },
  ],
  ACCELERATION_ZOOM_LEVELS: [
    { max: 60, step: 30 },
    { max: 30, step: 15 },
    { max: 10, step: 5 },
  ],
} as const;

MovingManNamespace.register("MovingManConstants", MovingManConstants);

export default MovingManConstants;
