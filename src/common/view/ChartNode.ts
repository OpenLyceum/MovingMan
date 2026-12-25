/**
 * ChartNode.ts
 *
 * A bamboo-based time-series chart for one of the man's quantities on the Charts
 * screen. Draws background, grid lines, tick marks/labels, a zero axis, the data line,
 * and a vertical playback cursor that tracks the current simulation time. While in
 * playback mode the user can click or drag inside the chart to scrub.
 *
 * Both axes are zoomable. A per-chart value (y) zoom level and a shared time (x) zoom
 * level are passed in as integer NumberProperties; changing either rescales the
 * transform and the tick/grid spacing for that axis. When zoomed in on time, the visible
 * window slides to keep the playback cursor in view (see timeWindowStart).
 *
 * Optionally the chart draws a tangent line at the cursor whose slope is read from another
 * series (the next derivative down: v on the x chart, a on the v chart), making "the slope of
 * this graph is the value on the next one" visible directly.
 */

import { type NumberProperty, PatternStringProperty, type TReadOnlyProperty } from "scenerystack/axon";
import {
  AxisLine,
  ChartRectangle,
  ChartTransform,
  GridLineSet,
  LinePlot,
  TickLabelSet,
  TickMarkSet,
} from "scenerystack/bamboo";
import { Range, roundSymmetric, toFixed, Vector2 } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { Orientation } from "scenerystack/phet-core";
import { HStrut, KeyboardListener, Line, Node, RichDragListener, type TColor, Text } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { StringManager } from "../../i18n/StringManager.js";
import MovingManColors from "../../MovingManColors.js";
import type { DataSeries } from "../model/DataSeries.js";
import type { MovingManModel } from "../model/MovingManModel.js";
import { speakValueOnFocus } from "./speakValueOnFocus.js";

// Pixel insets reserved for tick labels around the plot rectangle.
const LEFT_INSET = 36; // y-axis labels
const BOTTOM_INSET = 22; // x-axis labels
const TOP_INSET = 6;
const RIGHT_INSET = 6;

const TICK_LABEL_FONT = new PhetFont(10);

const LINE_PLOT_LINE_WIDTH = 2;
const AXIS_LINE_WIDTH = 1;
const CURSOR_LINE_WIDTH = 1.5;

const GRID_LINE_WIDTH = 0.5;

// Model-time scrub speed (seconds per view-pixel of keyboard drag).
const SCRUB_PER_PX = 0.02;

// Half-length of the tangent line, as a fraction of the visible time window.
const TANGENT_HALF_SPAN_FRACTION = 0.12;
const TANGENT_LINE_WIDTH = 2;
const TANGENT_LINE_DASH = [6, 4];
// The tangent is hidden when no slope sample lies within this many seconds of the cursor
// (e.g. before anything has been recorded).
const TANGENT_MAX_TIME_GAP = 0.5;

// Once the cursor passes this fraction of a zoomed-in time window, the window slides along with it.
const TIME_FOLLOW_FRACTION = 0.9;

/**
 * Start of the visible time window of width `span` that keeps time `t` in view: fixed at 0
 * until `t` passes TIME_FOLLOW_FRACTION of the window, then sliding with `t`, but never
 * past the end of the recordable range [0, maxTime].
 * @internal Exported for unit tests; not part of the application API.
 */
export function timeWindowStart(t: number, span: number, maxTime: number): number {
  return Math.max(0, Math.min(t - TIME_FOLLOW_FRACTION * span, maxTime - span));
}

/** One zoom level: axis extent `max` and tick/grid `step`, both in model units. */
export type ZoomLevel = { readonly max: number; readonly step: number };

/** A tangent line drawn at the cursor, with its slope taken from `slopeSeries`. */
export type ChartTangentOptions = {
  slopeSeries: DataSeries;
  visibleProperty: TReadOnlyProperty<boolean>;
  color: TColor;
};

/**
 * Endpoints (model coordinates) of the tangent line at the cursor time `t`: anchored at the slope
 * sample closest to `t` (its own time, so the line touches the curve even while the derivative
 * readout trails the cursor during recording), through the value series' point at that time.
 * Returns null when either series has no sample near `t`.
 * @internal Exported for unit tests; not part of the application API.
 */
export function tangentSegment(
  series: DataSeries,
  slopeSeries: DataSeries,
  t: number,
  halfSpan: number,
): { x1: number; y1: number; x2: number; y2: number } | null {
  const slopePoint = slopeSeries.getClosestPoint(t);
  if (!slopePoint || Math.abs(slopePoint.time - t) > TANGENT_MAX_TIME_GAP) {
    return null;
  }
  const valuePoint = series.getClosestPoint(slopePoint.time);
  if (!valuePoint || Math.abs(valuePoint.time - slopePoint.time) > TANGENT_MAX_TIME_GAP) {
    return null;
  }
  const t0 = valuePoint.time;
  const y0 = valuePoint.value;
  const m = slopePoint.value;
  return { x1: t0 - halfSpan, y1: y0 - m * halfSpan, x2: t0 + halfSpan, y2: y0 + m * halfSpan };
}

export type ChartNodeOptions = {
  series: DataSeries;
  color: TColor;
  /** Localized name of the plotted quantity, which tells the three time cursors apart. */
  quantityStringProperty: TReadOnlyProperty<string>;
  /** Per-chart value (y) zoom: integer level into `valueLevels`, range [0, n-1]. */
  valueZoomLevelProperty: NumberProperty;
  valueLevels: readonly ZoomLevel[];
  /** Shared time (x) zoom: integer level into `timeLevels`, range [0, n-1]. */
  timeZoomLevelProperty: NumberProperty;
  timeLevels: readonly ZoomLevel[];
  /** Total width and height in px of the ChartNode (including tick-label insets). */
  width: number;
  height: number;
  /** Optional tangent line at the cursor. */
  tangent?: ChartTangentOptions;
};

export class ChartNode extends Node {
  private readonly chartTransform: ChartTransform;
  private readonly series: DataSeries;
  private readonly linePlot: LinePlot;
  private readonly cursorLine: Line;
  private readonly tangentLine: Line | null;
  private readonly tangent: ChartTangentOptions | null;
  private readonly dataset: Vector2[] = [];
  private datasetSize = 0;
  private readonly timeProperty: TReadOnlyProperty<number>;
  private readonly maxTime: number;
  private timeSpan: number;

  public constructor(model: MovingManModel, timeProperty: TReadOnlyProperty<number>, options: ChartNodeOptions) {
    // This chart lives for the lifetime of the Charts screen and is never disposed; declare that
    // so the model/zoom/emitter links registered below are not mistaken for an unmanaged leak.
    super({ isDisposable: false });
    this.series = options.series;
    this.timeProperty = timeProperty;
    this.maxTime = model.maxTime;

    const valueLevel = options.valueLevels[options.valueZoomLevelProperty.value] ?? options.valueLevels[0];
    const timeLevel = options.timeLevels[options.timeZoomLevelProperty.value] ?? options.timeLevels[0];
    if (!(valueLevel && timeLevel)) {
      throw new Error("ChartNode requires at least one zoom level per axis");
    }
    this.timeSpan = timeLevel.max;

    const plotWidth = options.width - LEFT_INSET - RIGHT_INSET;
    const plotHeight = options.height - TOP_INSET - BOTTOM_INSET;

    const chartTransform = new ChartTransform({
      viewWidth: plotWidth,
      viewHeight: plotHeight,
      modelXRange: new Range(0, timeLevel.max),
      modelYRange: new Range(-valueLevel.max, valueLevel.max),
      // Bamboo's default has +y in model = -y in view. We want larger values up.
      modelYRangeInverted: false,
    });
    this.chartTransform = chartTransform;

    // Background and border.
    const chartRectangle = new ChartRectangle(chartTransform, {
      fill: MovingManColors.chartBackgroundProperty,
      stroke: MovingManColors.chartBorderProperty,
      lineWidth: 1,
    });

    // Grid lines. Horizontal lines are spaced by the value step; vertical by the time step.
    const horizontalGridLines = new GridLineSet(chartTransform, Orientation.VERTICAL, valueLevel.step, {
      stroke: MovingManColors.chartGridProperty,
      lineWidth: GRID_LINE_WIDTH,
    });
    const verticalGridLines = new GridLineSet(chartTransform, Orientation.HORIZONTAL, timeLevel.step, {
      stroke: MovingManColors.chartGridProperty,
      lineWidth: GRID_LINE_WIDTH,
    });

    // Tick marks and labels.
    const yTickMarks = new TickMarkSet(chartTransform, Orientation.VERTICAL, valueLevel.step, { edge: "min" });
    const yTickLabels = new TickLabelSet(chartTransform, Orientation.VERTICAL, valueLevel.step, {
      edge: "min",
      createLabel: (value: number) => new Text(ChartNode.formatTickValue(value), { font: TICK_LABEL_FONT }),
    });
    const xTickMarks = new TickMarkSet(chartTransform, Orientation.HORIZONTAL, timeLevel.step, { edge: "min" });
    const xTickLabels = new TickLabelSet(chartTransform, Orientation.HORIZONTAL, timeLevel.step, {
      edge: "min",
      createLabel: (value: number) => new Text(ChartNode.formatTickValue(value), { font: TICK_LABEL_FONT }),
    });

    // The zero-axis line, drawn as a slightly darker line at y = 0.
    const zeroAxis = new AxisLine(chartTransform, Orientation.HORIZONTAL, {
      stroke: MovingManColors.chartBorderProperty,
      lineWidth: AXIS_LINE_WIDTH,
    });

    // The series data line.
    this.linePlot = new LinePlot(chartTransform, this.dataset, {
      stroke: options.color,
      lineWidth: LINE_PLOT_LINE_WIDTH,
    });

    // Cursor that tracks the current playback time.
    this.cursorLine = new Line(0, 0, 0, plotHeight, {
      stroke: MovingManColors.chartCursorProperty,
      lineWidth: CURSOR_LINE_WIDTH,
      // Presses on the line go to the chart rectangle beneath, which does the scrubbing.
      pickable: false,
    });
    this.tangent = options.tangent ?? null;
    this.tangentLine = this.tangent
      ? new Line(0, 0, 0, 0, {
          stroke: this.tangent.color,
          lineWidth: TANGENT_LINE_WIDTH,
          lineDash: TANGENT_LINE_DASH,
          pickable: false,
          visible: false,
        })
      : null;

    timeProperty.link(() => this.updateCursor());

    // The plot area is offset inside the ChartNode by the tick insets.
    const plotContainer = new Node({
      x: LEFT_INSET,
      y: TOP_INSET,
      children: [
        chartRectangle,
        verticalGridLines,
        horizontalGridLines,
        zeroAxis,
        // Clip the line plot and the playback cursor to the chart rectangle. Clipping the
        // cursor matters as much as clipping the line: when the (zoomed) time range is
        // smaller than the current time, the cursor's view-x lands far past the right edge,
        // and without a clip it would both draw outside the chart and — because clipArea
        // constrains bounds — stretch this node's bounds and the surrounding layout.
        new Node({
          clipArea: Shape.bounds(chartRectangle.bounds),
          children: this.tangentLine
            ? [this.linePlot, this.tangentLine, this.cursorLine]
            : [this.linePlot, this.cursorLine],
        }),
        yTickMarks,
        yTickLabels,
        xTickMarks,
        xTickLabels,
      ],
    });

    // The strut fixes the width, so the plots stay aligned whatever the width of their tick labels.
    this.children = [new HStrut(options.width), plotContainer];

    // ── Zoom ──────────────────────────────────────────────────────────────────
    // Value (y) zoom: rescale the y range and the spacing of the y grid/ticks.
    options.valueZoomLevelProperty.link((level) => {
      const l = options.valueLevels[level];
      if (!l) {
        return;
      }
      chartTransform.setModelYRange(new Range(-l.max, l.max));
      horizontalGridLines.setSpacing(l.step);
      yTickMarks.setSpacing(l.step);
      yTickLabels.setSpacing(l.step);
    });
    // Time (x) zoom: change the window width and the spacing of the x grid/ticks, then
    // reposition the window and cursor (both derived from the current time).
    options.timeZoomLevelProperty.link((level) => {
      const l = options.timeLevels[level];
      if (!l) {
        return;
      }
      this.timeSpan = l.max;
      verticalGridLines.setSpacing(l.step);
      xTickMarks.setSpacing(l.step);
      xTickLabels.setSpacing(l.step);
      this.updateCursor();
    });

    // ── Scrubbing inside the chart ────────────────────────────────────────────
    // Click or drag inside the chart background to seek (only while in playback).
    // Home/End remain on KeyboardListener; Left/Right scrub via RichDragListener.
    const scrub = (globalX: number): void => {
      if (model.recordingProperty.value || model.noRecording) {
        return;
      }
      const localX = chartRectangle.globalToLocalPoint(new Vector2(globalX, 0)).x;
      const t = Math.max(0, Math.min(model.furthestRecordedTimeProperty.value, chartTransform.viewToModelX(localX)));
      model.setPlaybackTime(t);
    };
    const a11yStrings = StringManager.getInstance().getChartsA11yStrings();
    chartRectangle.tagName = "div";
    chartRectangle.accessibleName = new PatternStringProperty(a11yStrings.timeCursorAccessibleNameStringProperty, {
      quantity: options.quantityStringProperty,
    });
    chartRectangle.accessibleHelpText = a11yStrings.timeCursorHelpTextStringProperty;
    // Screen readers hear the cursor time after each keyboard scrub.
    speakValueOnFocus(
      chartRectangle,
      new PatternStringProperty(
        a11yStrings.timeCursorResponseStringProperty,
        { time: timeProperty },
        { maps: { time: (time: number) => toFixed(time, 1) } },
      ),
    );
    model.recordingProperty.link((recording) => {
      const canScrub = !(recording || model.noRecording);
      chartRectangle.focusable = canScrub;
      chartRectangle.cursor = canScrub ? "ew-resize" : null;
    });
    chartRectangle.addInputListener(
      new RichDragListener({
        dragListenerOptions: {
          press: (event) => scrub(event.pointer.point.x),
          drag: (event) => scrub(event.pointer.point.x),
        },
        keyboardDragListenerOptions: {
          keyboardDragDirection: "leftRight",
          dragSpeed: 200,
          shiftDragSpeed: 80,
          drag: (_event, listener) => {
            if (model.recordingProperty.value || model.noRecording) {
              return;
            }
            const max = model.furthestRecordedTimeProperty.value;
            const t = timeProperty.value + listener.modelDelta.x * SCRUB_PER_PX;
            model.setPlaybackTime(Math.max(0, Math.min(max, t)));
          },
        },
      }),
    );
    chartRectangle.addInputListener(
      new KeyboardListener({
        keys: ["home", "end"],
        fire: (_event, keysPressed) => {
          if (model.recordingProperty.value || model.noRecording) {
            return;
          }
          const max = model.furthestRecordedTimeProperty.value;
          model.setPlaybackTime(keysPressed === "home" ? 0 : max);
        },
      }),
    );

    // Refresh the line whenever the model series may have changed.
    model.movingMan.historyClearedEmitter.addListener(() => this.refresh());

    // Redraw the tangent when it is toggled or the axes rescale.
    this.tangent?.visibleProperty.link(() => this.updateTangent());
    chartTransform.changedEmitter.addListener(() => this.updateTangent());

    // Make sure the (initially-empty) line plot is positioned correctly.
    this.refresh();
  }

  /** Slide the time window to keep the current time in view, then position the cursor at it. */
  private updateCursor(): void {
    const t = this.timeProperty.value;
    const start = timeWindowStart(t, this.timeSpan, this.maxTime);
    const xRange = this.chartTransform.modelXRange;
    if (xRange.min !== start || xRange.max !== start + this.timeSpan) {
      this.chartTransform.setModelXRange(new Range(start, start + this.timeSpan));
    }
    const x = this.chartTransform.modelToViewX(t);
    this.cursorLine.x1 = x;
    this.cursorLine.x2 = x;
    this.updateTangent();
  }

  /** Position (or hide) the tangent line at the current cursor time. */
  private updateTangent(): void {
    const line = this.tangentLine;
    const tangent = this.tangent;
    if (!(line && tangent)) {
      return;
    }
    const segment = tangent.visibleProperty.value
      ? tangentSegment(
          this.series,
          tangent.slopeSeries,
          this.timeProperty.value,
          TANGENT_HALF_SPAN_FRACTION * this.timeSpan,
        )
      : null;
    line.visible = segment !== null;
    if (segment) {
      const p1 = this.chartTransform.modelToViewXY(segment.x1, segment.y1);
      const p2 = this.chartTransform.modelToViewXY(segment.x2, segment.y2);
      line.setLine(p1.x, p1.y, p2.x, p2.y);
    }
  }

  /**
   * Recompute the line-plot data set from the latest values in the series.
   * Called every frame by the screen view's step() — bamboo is fine with that.
   */
  public refresh(): void {
    const size = this.series.size();
    if (size === this.datasetSize) {
      return;
    }
    if (size < this.datasetSize) {
      // Series was cleared; re-sync all points from scratch.
      this.dataset.length = size;
      for (let i = 0; i < size; i++) {
        const point = this.series.getPoint(i);
        if (!point) {
          continue;
        }
        const existing = this.dataset[i];
        if (existing) {
          existing.x = point.time;
          existing.y = point.value;
        } else {
          this.dataset[i] = new Vector2(point.time, point.value);
        }
      }
    } else {
      // Series grew; only append the new tail.
      for (let i = this.datasetSize; i < size; i++) {
        const point = this.series.getPoint(i);
        if (point) {
          this.dataset.push(new Vector2(point.time, point.value));
        }
      }
    }
    this.datasetSize = size;
    this.linePlot.setDataSet(this.dataset);
    this.updateTangent();
  }

  /** Pixel width of the inner plot area (handy for siblings that want to align). */
  public get plotWidth(): number {
    return this.chartTransform.viewWidth;
  }

  /** A neat short label for tick values (e.g. avoid "-0", drop trailing zeros). */
  private static formatTickValue(value: number): string {
    const rounded = roundSymmetric(value * 100) / 100;
    if (rounded === 0) {
      return "0";
    }
    return String(rounded);
  }
}
