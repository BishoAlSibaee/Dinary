import { describe, expect, it } from "vitest";
import type { Card } from "@dinari/shared";
import { compareProjects, detectBestProject, hasBaloot, PROJECT_POINTS } from "../../src/games/baloot/projects";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

describe("detectBestProject", () => {
  it("finds a sira (3-run) and prices it per contract", () => {
    const hand = [c("hearts", 7), c("hearts", 8), c("hearts", 9), c("clubs", 14), c("spades", 10)];
    expect(detectBestProject(hand, "hokum")).toMatchObject({ type: "sira", points: PROJECT_POINTS.hokum.sira, isQuad: false, topRank: 9 });
    expect(detectBestProject(hand, "sun")).toMatchObject({ type: "sira", points: PROJECT_POINTS.sun.sira });
  });

  it("finds a fifty (4-run) and a hundred (5-run)", () => {
    const fifty = [c("hearts", 7), c("hearts", 8), c("hearts", 9), c("hearts", 10)];
    expect(detectBestProject(fifty, "hokum")).toMatchObject({ type: "fifty", points: PROJECT_POINTS.hokum.fifty });

    const hundred = [c("hearts", 10), c("hearts", 11), c("hearts", 12), c("hearts", 13), c("hearts", 14)];
    expect(detectBestProject(hundred, "hokum")).toMatchObject({ type: "hundred", points: PROJECT_POINTS.hokum.hundred, isQuad: false });
  });

  it("a run longer than 5 still scores as a single hundred, using its top 5 cards", () => {
    const sixRun = [c("hearts", 9), c("hearts", 10), c("hearts", 11), c("hearts", 12), c("hearts", 13), c("hearts", 14)];
    const project = detectBestProject(sixRun, "hokum")!;
    expect(project.type).toBe("hundred");
    expect(project.cards).toHaveLength(5);
    expect(project.topRank).toBe(14);
  });

  it("four-of-a-kind (J/Q/K/10) is a hundred via the quad path", () => {
    const hand = [c("hearts", 11), c("spades", 11), c("diamonds", 11), c("clubs", 11)];
    expect(detectBestProject(hand, "hokum")).toMatchObject({ type: "hundred", isQuad: true, topRank: 11 });
  });

  it("four Aces is a fourHundred, Sun only", () => {
    const hand = [c("hearts", 14), c("spades", 14), c("diamonds", 14), c("clubs", 14)];
    expect(detectBestProject(hand, "sun")).toMatchObject({ type: "fourHundred", points: PROJECT_POINTS.sun.fourHundred, isQuad: true });
    expect(detectBestProject(hand, "hokum")).toBeNull(); // fourHundred isn't available in Hokum
  });

  it("picks the single best project when a hand has more than one candidate", () => {
    // A weak sira plus a strong hundred - must pick the hundred.
    const hand = [c("clubs", 7), c("clubs", 8), c("clubs", 9), c("hearts", 10), c("hearts", 11), c("hearts", 12), c("hearts", 13), c("hearts", 14)];
    expect(detectBestProject(hand, "hokum")).toMatchObject({ type: "hundred" });
  });

  it("returns null when there is no project at all", () => {
    const hand = [c("hearts", 7), c("spades", 9), c("clubs", 13), c("diamonds", 10)];
    expect(detectBestProject(hand, "hokum")).toBeNull();
  });
});

describe("compareProjects", () => {
  it("higher point value wins outright", () => {
    const sira = detectBestProject([c("hearts", 7), c("hearts", 8), c("hearts", 9)], "hokum")!;
    const fifty = detectBestProject([c("clubs", 7), c("clubs", 8), c("clubs", 9), c("clubs", 10)], "hokum")!;
    expect(compareProjects(fifty, sira)).toBeGreaterThan(0);
  });

  it("at equal value, a four-of-a-kind beats a 5-card sequence", () => {
    const sequence = detectBestProject([c("hearts", 10), c("hearts", 11), c("hearts", 12), c("hearts", 13), c("hearts", 14)], "hokum")!;
    const quad = detectBestProject([c("hearts", 13), c("spades", 13), c("diamonds", 13), c("clubs", 13)], "hokum")!;
    expect(compareProjects(quad, sequence)).toBeGreaterThan(0);
  });

  it("at equal type, the higher top card (sequence rank) wins", () => {
    const low = detectBestProject([c("hearts", 7), c("hearts", 8), c("hearts", 9)], "hokum")!;
    const high = detectBestProject([c("clubs", 12), c("clubs", 13), c("clubs", 14)], "hokum")!;
    expect(compareProjects(high, low)).toBeGreaterThan(0);
  });

  it("returns exactly 0 for a true tie (caller must break it by seat priority)", () => {
    const a = detectBestProject([c("hearts", 7), c("hearts", 8), c("hearts", 9)], "hokum")!;
    const b = detectBestProject([c("clubs", 7), c("clubs", 8), c("clubs", 9)], "hokum")!;
    expect(compareProjects(a, b)).toBe(0);
  });
});

describe("hasBaloot", () => {
  it("true only in Hokum, holding both King and Queen of the trump suit", () => {
    const hand = [c("spades", 13), c("spades", 12), c("hearts", 7)];
    expect(hasBaloot(hand, "hokum", "spades")).toBe(true);
    expect(hasBaloot(hand, "hokum", "hearts")).toBe(false); // King+Queen are of spades, not the trump suit here
    expect(hasBaloot(hand, "sun", null)).toBe(false); // no trump exists in Sun
  });

  it("false with only the King or only the Queen", () => {
    expect(hasBaloot([c("spades", 13)], "hokum", "spades")).toBe(false);
    expect(hasBaloot([c("spades", 12)], "hokum", "spades")).toBe(false);
  });
});
