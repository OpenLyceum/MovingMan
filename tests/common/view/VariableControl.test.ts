import type { Node } from "scenerystack/scenery";
import { NumberControl, NumberDisplay } from "scenerystack/scenery-phet";
import { describe, expect, it } from "vitest";
import { MovingManModel } from "../../../src/common/model/MovingManModel.js";
import { VariableControl, type VariableControlKind } from "../../../src/common/view/VariableControl.js";
import MovingManConstants from "../../../src/MovingManConstants.js";

const FIXED_DT: number = MovingManConstants.FIXED_DT;

const RANGES = {
  position: MovingManConstants.POSITION_RANGE,
  velocity: MovingManConstants.VELOCITY_RANGE,
  acceleration: MovingManConstants.ACCELERATION_RANGE,
};

function findAll<T extends Node>(root: Node, type: abstract new (...args: never[]) => T): T[] {
  const own = root instanceof type ? [root] : [];
  return [...own, ...root.children.flatMap((child) => findAll(child, type))];
}

function create(model: MovingManModel, kind: VariableControlKind) {
  const control = new VariableControl(model, { kind, range: RANGES[kind] });
  const slider = findAll(control, NumberControl)[0]?.slider;
  const displays = findAll(control, NumberDisplay);
  const display = displays[0];
  if (!(slider && display)) {
    throw new Error("VariableControl should contain a slider and a readout");
  }
  // Only the true-value readout may be on screen, not NumberControl's clamped one.
  expect(displays).toHaveLength(1);
  return {
    /** Set the value the way the slider's own input does. */
    setSlider: (value: number) => {
      (slider as unknown as { _valueProperty: { value: number } })._valueProperty.value = value;
    },
    sliderValue: () => (slider as unknown as { _valueProperty: { value: number } })._valueProperty.value,
    valueText: () => slider.pdomCreateAriaValueText(0, 0, null),
    readout: () => Number(display.valueStringProperty.value.replaceAll(/[^\d.−-]/g, "").replace("−", "-")),
  };
}

describe("VariableControl", () => {
  it("shows the true value when it leaves the slider range", () => {
    const model = new MovingManModel({ noRecording: true });
    model.wallsEnabledProperty.value = false;
    const position = create(model, "position");
    const velocity = create(model, "velocity");
    model.movingMan.positionProperty.value = 102.2;
    model.movingMan.targetPositionProperty.value = 102.2;
    model.movingMan.velocityProperty.value = -21;

    expect(position.readout()).toBe(102.2);
    expect(position.sliderValue()).toBe(10);
    expect(velocity.readout()).toBe(-21);
    expect(velocity.sliderValue()).toBe(-16);
    expect(position.valueText()).toBe("102.20 meters");
    expect(velocity.valueText()).toBe("-21.00 meters per second");
  });

  it("the Position slider keeps the chosen target while the man catches up", () => {
    const model = new MovingManModel({ noRecording: true });
    const position = create(model, "position");
    model.play();
    for (let i = 0; i < 10; i++) {
      model.step(FIXED_DT);
    }

    position.setSlider(8);
    const visited: number[] = [];
    for (let i = 0; i < 6; i++) {
      model.step(FIXED_DT);
      visited.push(model.movingMan.positionProperty.value);
      expect(position.sliderValue()).toBe(8);
    }
    expect(visited).toEqual([2, 4, 6, 8, 8, 8]);
  });

  it("successive slider increments add up while running", () => {
    const model = new MovingManModel({ noRecording: true });
    const position = create(model, "position");
    model.play();
    for (let i = 0; i < 8; i++) {
      position.setSlider(position.sliderValue() + 1);
      model.step(FIXED_DT);
    }
    expect(position.sliderValue()).toBe(8);
  });
});
