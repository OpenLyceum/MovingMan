/**
 * StringManager.ts
 *
 * Centralizes string management for Moving Man.
 *
 * Strings are loaded from JSON files per locale and wrapped in reactive
 * Property objects by SceneryStack. When the user switches language in the
 * Preferences dialog, all StringProperties update automatically.
 *
 * ── How to add a locale ───────────────────────────────────────────────────────
 * 1. Create src/i18n/strings_XX.json with the same keys as strings_en.json
 * 2. Import it below and add `XX: stringsXX` to the locale map
 * 3. Add "XX" to `availableLocales` in src/init.ts
 *
 * ── How to add a string ───────────────────────────────────────────────────────
 * 1. Add the key + English value to strings_en.json
 * 2. Add the same key + translated value to ALL other locale files
 *    (TypeScript will show an error here if any locale is missing a key)
 * 3. Expose the new StringProperty via a new getter method below
 *
 * ── JSON and getter layout (fleet standard, see Baton CONVENTIONS.md §4) ──────
 * Top-level keys, in order: "title", "screens", domain groups, "a11y", "preferences".
 * Accessibility text is nested per screen: "a11y.<screenKey>" matches "screens.<screenKey>";
 * text shared by several screens goes in "a11y.common".
 * Getters: getTitleStringProperty, getScreenNames, getA11yStrings (whole a11y tree),
 * get<Screen>A11yStrings (one screen), getPreferences, and get<Group>Strings for every
 * other top-level group. Fill {{placeholders}} with PatternStringProperty or
 * StringUtils.fillIn, never String.replace.
 */

import type { ReadOnlyProperty } from "scenerystack/axon";
import { LocalizedString } from "scenerystack/chipper";
import stringsEn from "./strings_en.json";
import stringsEs from "./strings_es.json";
import stringsFr from "./strings_fr.json";

// ── Compile-time key-parity check ─────────────────────────────────────────────
// satisfies errors immediately if any locale file is missing keys from another. All three
// shipped locales (en/fr/es) are mutually checked so none can silently drift.
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEn satisfies typeof stringsFr);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsFr satisfies typeof stringsEn);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEn satisfies typeof stringsEs);
// biome-ignore lint/complexity/noVoid: intentional compile-time type assertion
void (stringsEs satisfies typeof stringsEn);

// ── Build the reactive string property tree ───────────────────────────────────
const stringProperties = LocalizedString.getNestedStringProperties({
  en: stringsEn,
  fr: stringsFr,
  es: stringsEs,
});

export class StringManager {
  private static instance: StringManager | null = null;

  private constructor() {
    // Private — obtain via getInstance()
  }

  public static getInstance(): StringManager {
    if (StringManager.instance === null) {
      StringManager.instance = new StringManager();
    }
    return StringManager.instance;
  }

  public getTitleStringProperty(): ReadOnlyProperty<string> {
    return stringProperties.titleStringProperty;
  }

  public getScreenNames(): {
    introStringProperty: ReadOnlyProperty<string>;
    chartsStringProperty: ReadOnlyProperty<string>;
  } {
    return {
      introStringProperty: stringProperties.screens.introStringProperty,
      chartsStringProperty: stringProperties.screens.chartsStringProperty,
    };
  }

  public getQuantityStrings() {
    return stringProperties.quantities;
  }

  public getUnitStrings() {
    return stringProperties.units;
  }

  public getVectorStrings() {
    return stringProperties.vectors;
  }

  public getControlStrings() {
    return stringProperties.controls;
  }

  public getPlaybackStrings() {
    return stringProperties.playback;
  }

  public getClockStrings() {
    return stringProperties.clock;
  }

  public getChartStrings() {
    return stringProperties.chart;
  }

  public getPatternStrings() {
    return stringProperties.patterns;
  }

  /** The whole `a11y` tree: `common` (shared) plus one group per screen. */
  public getA11yStrings() {
    return stringProperties.a11y;
  }

  /** The Introduction screen's `a11y.intro` group. */
  public getIntroA11yStrings() {
    return stringProperties.a11y.intro;
  }

  /** The Charts screen's `a11y.charts` group. */
  public getChartsA11yStrings() {
    return stringProperties.a11y.charts;
  }

  public getKeyboardHelpStrings() {
    return stringProperties.keyboardHelp;
  }

  /** Simulation-specific preference labels shown in Preferences → Simulation. */
  public getPreferences() {
    return stringProperties.preferences;
  }

  /** Preset combo-box labels in the same order as FUNCTION_PRESETS. */
  public getPresetLabelStrings(): ReadOnlyProperty<string>[] {
    const p = stringProperties.controls.presets;
    return [
      p.linearStringProperty,
      p.quadraticStringProperty,
      p.sineStringProperty,
      p.cosineStringProperty,
      p.fastSineStringProperty,
      p.sqrtLinearStringProperty,
      p.turnaroundStringProperty,
      p.exponentialStringProperty,
      p.dampedOscillationStringProperty,
      p.cruiseBrakeStopStringProperty,
    ];
  }
}
