/**
 * MovingManScreenSummaryContent.ts
 *
 * Accessible screen summary (SceneryStack Interactive Description) shared by both
 * Moving Man screens. Describes the play area and controls, gives an interaction
 * hint, and exposes a LIVE "current details" paragraph derived from the model
 * (the man's position, velocity and acceleration, the walls, and the clock and record state).
 *
 * Follows the OpenLyceum accessibility convention; see the canonical
 * SceneryStackTemplate/SimScreenSummaryContent.ts.
 */

import { DerivedProperty } from "scenerystack/axon";
import { toFixed } from "scenerystack/dot";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { StringManager } from "../../i18n/StringManager.js";
import type { MovingManModel } from "../model/MovingManModel.js";

export class MovingManScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: MovingManModel, screenKey: "intro" | "charts") {
    const a11yStrings = StringManager.getInstance().getA11yStrings();
    const a11y = a11yStrings.common;
    const screenSummary = a11yStrings[screenKey].screenSummary;

    const currentDetailsProperty = new DerivedProperty(
      [
        screenSummary.currentDetailsStringProperty,
        a11y.playingLabelStringProperty,
        a11y.pausedLabelStringProperty,
        a11y.wallsOnLabelStringProperty,
        a11y.wallsOffLabelStringProperty,
        a11y.recordModeLabelStringProperty,
        a11y.playbackModeLabelStringProperty,
        model.movingMan.positionProperty,
        model.movingMan.velocityProperty,
        model.movingMan.accelerationProperty,
        model.isPlayingProperty,
        model.wallsEnabledProperty,
        model.recordingProperty,
      ],
      (
        template,
        playingLabel,
        pausedLabel,
        wallsOnLabel,
        wallsOffLabel,
        recordModeLabel,
        playbackModeLabel,
        position,
        velocity,
        acceleration,
        isPlaying,
        wallsEnabled,
        recording,
      ) =>
        StringUtils.fillIn(template, {
          position: toFixed(position, 1),
          velocity: toFixed(velocity, 1),
          acceleration: toFixed(acceleration, 1),
          state: isPlaying ? playingLabel : pausedLabel,
          walls: wallsEnabled ? wallsOnLabel : wallsOffLabel,
          // Only the Charts template has a {{mode}} placeholder; Introduction does not record.
          mode: recording ? recordModeLabel : playbackModeLabel,
        }),
    );

    super({
      playAreaContent: screenSummary.playAreaStringProperty,
      controlAreaContent: screenSummary.controlAreaStringProperty,
      currentDetailsContent: currentDetailsProperty,
      interactionHintContent: screenSummary.interactionHintStringProperty,
    });
  }
}
