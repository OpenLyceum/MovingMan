# Moving Man — Model

See the [implementation notes](implementation-notes.md) for how the graphs and playback share a clock.

## Overview

**Introduction** lets students drag the man, set a slider or choose a position
function and watch the motion along a ruler. Optional arrows show velocity
and acceleration. **Charts** adds three graphs against time and records up to
20 s for scrubbing and replay. Introduction runs live without that limit.

## Quantities and units

The man starts at rest at the origin. The sliders span −10 to 10 m for
position x, −16 to 16 m/s for velocity v, and −60 to 60 m/s² for acceleration
a. These are input ranges. Calculated values can exceed them;
the number readouts show the true value while the slider stays at its end.

## From one quantity to the other two

The model advances by h = 1/24 s. Away from the walls, v = dx/dt and a = dv/dt.

- **Position** averages up to four recent pointer targets. A straight-line
  fit to seven position samples estimates velocity at the middle time.
  A second fit to velocities gives acceleration. With full windows the
  latest estimates lag the smoothed position by 0.125 s and 0.25 s.
  A position set while paused is a new starting point, not a motion.
- **Velocity** adds vh to position and estimates acceleration from the
  slope of the velocity history.
- **Acceleration** gives v₁ = v₀ + ah and x₁ = x₀ + (v₀ + v₁)h/2. The mean
  velocity gives the exact displacement for constant acceleration.
- **Position functions** supply their own derivatives. For x = t² − 8,
  v = 2t and a = 2. The menu also includes linear, trigonometric, square-root,
  turnaround, exponential and damped motions. Cruise, brake, stop starts at
  −8 m, travels at 4 m/s for 2 s, then brakes at −2 m/s² until it stops at
  x = 4 m at t = 4 s.

## Reading the graphs

Each slope estimate belongs at the center of its sample window. A live
velocity or acceleration curve can therefore end before the cursor.
Tangent Lines uses velocity for the slope on x(t) and acceleration for
the slope on v(t). A tangent follows the nearest available slope sample,
so it can trail the cursor too. In playback the readouts are taken from the
graphs at the cursor, so they no longer lag.

## Walls and impacts

Walls start enabled at ±10 m. In velocity or acceleration control, crossing
a wall normally stops the man. Acceleration control then switches to
velocity control with both quantities zero. With Elastic Walls enabled,
the model solves for the impact time within the step, reverses velocity
there and completes the remaining time with the same acceleration. If the
acceleration holds the man against the wall with too little speed for a bounce
of two steps, he stops there instead.

Walls affect new motion only. Playback shows recorded positions as they were.

Dragging still uses smoothed position samples. A prescribed function that
would go beyond a wall instead holds the man there with v = a = 0 until
the function returns to the track.

## Simplifications and assumptions

The man represents a point on a line. There is no gait or force model.
The acceleration graph omits the brief impulse required to stop or bounce
in velocity and acceleration control. For √(20t) − 10 the derivatives are
singular at zero, so the formulas use a minimum time of one step, 1/24 s, for
those derivatives. The t = 0 readouts show the values of the first step.

## References

PhET Interactive Simulations, [The Moving Man](https://phet.colorado.edu/en/simulations/moving-man),
the Java simulation on which this port is based.
