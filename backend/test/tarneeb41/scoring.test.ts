import { describe, expect, it } from "vitest";
import type { SeatIndex } from "@dinari/shared";
import { checkWin, handScoreDelta } from "../../src/games/tarneeb41/scoring";

describe("handScoreDelta", () => {
  it("awards the bid value when the player meets or beats their bid", () => {
    expect(handScoreDelta(5, 5)).toBe(5);
    expect(handScoreDelta(5, 8)).toBe(5); // overtricks don't add extra
  });

  it("subtracts the bid value when the player falls short", () => {
    expect(handScoreDelta(5, 4)).toBe(-5);
    expect(handScoreDelta(5, 0)).toBe(-5);
  });

  it("doubles the stakes for bids of 7 or more, both ways", () => {
    expect(handScoreDelta(8, 8)).toBe(16);
    expect(handScoreDelta(8, 3)).toBe(-16);
  });
});

describe("checkWin", () => {
  const scores = (v: Partial<Record<SeatIndex, number>>): Record<SeatIndex, number> => ({
    0: 0,
    1: 0,
    2: 0,
    3: 0,
    ...v,
  });

  it("declares no winner while both teams are below the threshold", () => {
    const r = checkWin(scores({ 0: 30, 2: 10 }), 41);
    expect(r).toEqual({ winner: null, nextThreshold: 41 });
  });

  it("requires the partner to be strictly positive, not just non-negative", () => {
    expect(checkWin(scores({ 0: 45, 2: 0 }), 41).winner).toBeNull();
    expect(checkWin(scores({ 0: 45, 2: -3 }), 41).winner).toBeNull();
    expect(checkWin(scores({ 0: 45, 2: 1 }), 41).winner).toBe(0);
  });

  it("lets either partner be the one who reached the threshold", () => {
    expect(checkWin(scores({ 1: 5, 3: 41 }), 41).winner).toBe(1);
  });

  it("declares team 1 (seats 1+3) the winner when it alone qualifies", () => {
    expect(checkWin(scores({ 1: 41, 3: 5 }), 41).winner).toBe(1);
  });

  it("raises the threshold by 10 on a simultaneous double-qualification (no winner yet)", () => {
    const r = checkWin(scores({ 0: 41, 2: 5, 1: 44, 3: 2 }), 41);
    expect(r).toEqual({ winner: null, nextThreshold: 51 });
  });

  it("keeps raising the threshold on repeated ties", () => {
    const r = checkWin(scores({ 0: 55, 2: 5, 1: 60, 3: 2 }), 51);
    expect(r.nextThreshold).toBe(61);
  });
});
