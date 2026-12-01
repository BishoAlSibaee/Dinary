import { describe, expect, it } from "vitest";
import { Seating } from "../src/table/Seating";

describe("Seating", () => {
  it("seats humans in order and refuses a fifth", () => {
    const s = new Seating(true);
    expect(["a", "b", "c", "d"].map((id) => s.seatHuman(id, id))).toEqual([0, 1, 2, 3]);
    expect(s.isFull()).toBe(true);
    expect(s.seatHuman("e", "e")).toBeNull();
  });

  it("returns the same seat when a session is seated twice", () => {
    const s = new Seating(false);
    expect(s.seatHuman("a", "A")).toBe(0);
    expect(s.seatHuman("a", "A")).toBe(0);
    expect(s.humanCount()).toBe(1);
  });

  it("fills empty seats with bots", () => {
    const s = new Seating(true);
    s.seatHuman("me", "Me");
    expect(s.fillWithBots("easy", ["b1", "b2", "b3"])).toEqual([1, 2, 3]);
    const views = s.views();
    expect(views.map((v) => v.isBot)).toEqual([false, true, true, true]);
    expect(views.map((v) => v.name)).toEqual(["Me", "b1", "b2", "b3"]);
    expect(s.isFull()).toBe(true);
  });

  it("assigns opposite seats to the same team only in partnership mode", () => {
    const teams = new Seating(true).views().map((v) => v.team);
    expect(teams).toEqual([0, 1, 0, 1]);
    expect(new Seating(false).views().every((v) => v.team === null)).toBe(true);
  });

  it("frees a seat when a human leaves and reuses it", () => {
    const s = new Seating(true);
    s.seatHuman("a", "A");
    s.seatHuman("b", "B");
    expect(s.removeHuman("a")).toBe(0);
    expect(s.seatHuman("c", "C")).toBe(0);
  });

  it("tracks connection status", () => {
    const s = new Seating(true);
    s.seatHuman("a", "A");
    s.setConnected("a", false);
    expect(s.views()[0].connected).toBe(false);
    s.setConnected("a", true);
    expect(s.views()[0].connected).toBe(true);
  });
});
