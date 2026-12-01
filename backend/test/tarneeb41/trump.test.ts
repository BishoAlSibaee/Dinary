import { describe, expect, it } from "vitest";
import { trumpFor } from "../../src/games/tarneeb41/trump";

describe("trumpFor", () => {
  it("swaps hearts and diamonds", () => {
    expect(trumpFor("hearts")).toBe("diamonds");
    expect(trumpFor("diamonds")).toBe("hearts");
  });

  it("swaps spades and clubs", () => {
    expect(trumpFor("spades")).toBe("clubs");
    expect(trumpFor("clubs")).toBe("spades");
  });
});
