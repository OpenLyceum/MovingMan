/**
 * MovingManScreenSummaryContent.ts
 *
 * Accessible screen summary (SceneryStack Interactive Description) shared by both
 * Moving Man screens. Describes the play area and controls, gives an interaction
 * hint, and exposes a LIVE "current details" paragraph derived from the model
 * (the man's position, velocity, acceleration, and playback state).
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
        a11y.currentDetailsStringProperty,
        a11y.playingLabelStringProperty,
        a11y.pausedLabelStringProperty,
        model.movingMan.positionProperty,
        model.movingMan.velocityProperty,
        model.movingMan.accelerationProperty,
        model.isPlayingProperty,
      ],
      (template, playingLabel, pausedLabel, position, velocity, acceleration, isPlaying) =>
        StringUtils.fillIn(template, {
          position: toFixed(position, 1),
          velocity: toFixed(velocity, 1),
          acceleration: toFixed(acceleration, 1),
          state: isPlaying ? playingLabel : pausedLabel,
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
