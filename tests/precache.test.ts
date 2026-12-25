/** Every bundled asset type must be precached, or the installed sim loses it offline. */

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The types scripts/pwa-config.ts always precaches; sim.config.json adds to them.
const BASE_EXTENSIONS = ["js", "css", "html", "svg", "png", "woff2"];

describe("offline precache", () => {
  it("covers every file type in src/assets", () => {
    const config = JSON.parse(readFileSync("sim.config.json", "utf8")) as { precacheExtensions: string[] };
    const covered = new Set([...BASE_EXTENSIONS, ...config.precacheExtensions]);
    const used = readdirSync("src/assets", { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name.split(".").pop() ?? "");
    expect(used.length).toBeGreaterThan(0);
    expect([...new Set(used)].filter((extension) => !covered.has(extension))).toEqual([]);
  });
});
