import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DIALECTS, GAME_EVENTS, SUITS, type DialectPack } from "@dinari/shared";

const dir = join(__dirname, "..", "..", "shared", "dialects");
const packs = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => ({ file: f, pack: JSON.parse(readFileSync(join(dir, f), "utf8")) as DialectPack }));

describe("dialect packs", () => {
  it("ships the Syrian pack in phase 1", () => {
    expect(packs.map((p) => p.pack.id)).toContain("syrian");
  });

  for (const { file, pack } of packs) {
    describe(file, () => {
      it("has a known id matching its file name", () => {
        expect(DIALECTS).toContain(pack.id);
        expect(file).toBe(`${pack.id}.json`);
      });

      it("names every suit using the fixed English keys", () => {
        expect(Object.keys(pack.suits).sort()).toEqual([...SUITS].sort());
        for (const s of SUITS) expect(pack.suits[s].trim()).not.toBe("");
      });

      it("has text for every game event", () => {
        for (const key of GAME_EVENTS) expect(pack.events[key]?.trim(), key).toBeTruthy();
      });
    });
  }
});
