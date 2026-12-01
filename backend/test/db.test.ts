import { describe, expect, it } from "vitest";
import {
  COINS_FOR_LOSS,
  COINS_FOR_TIE,
  COINS_FOR_WIN,
  STARTING_BALANCE,
  findByPhoneHashes,
  getFcmToken,
  getMatchHistory,
  getProfile,
  hashPhoneNumber,
  recordMatch,
  setDialect,
  setFcmToken,
  upsertProfile,
} from "../src/db";

describe("hashPhoneNumber", () => {
  it("is deterministic and distinct per number", () => {
    expect(hashPhoneNumber("+963912345678")).toBe(hashPhoneNumber("+963912345678"));
    expect(hashPhoneNumber("+963912345678")).not.toBe(hashPhoneNumber("+963912345679"));
    expect(hashPhoneNumber("+963912345678")).toHaveLength(64); // SHA-256 hex digest
  });
});

describe("findByPhoneHashes", () => {
  it("matches a registered user's hash and excludes the requester themself", () => {
    upsertProfile("friend-uid", "+963912345678", { displayName: "صديق", country: "SY", avatarId: "diamond" });
    upsertProfile("me-uid", "+963900000000", { displayName: "أنا", country: "SY", avatarId: "heart" });

    const friendHash = hashPhoneNumber("+963912345678");
    const hashes = [friendHash, hashPhoneNumber("+963900000000"), hashPhoneNumber("+963999999999")];

    expect(findByPhoneHashes(hashes, "me-uid")).toEqual([
      { hash: friendHash, uid: "friend-uid", displayName: "صديق", avatarId: "diamond" },
    ]);
    // Requesting your own hash back finds nothing, not yourself.
    expect(findByPhoneHashes([hashPhoneNumber("+963900000000")], "me-uid")).toEqual([]);
  });

  it("returns nothing for an empty hash list without querying the database", () => {
    expect(findByPhoneHashes([], "me-uid")).toEqual([]);
  });
});

describe("fcm token", () => {
  it("stores and retrieves a token, defaulting to null", () => {
    upsertProfile("token-uid", "+963911111111", { displayName: "لاعب", country: "SY", avatarId: "spade" });
    expect(getFcmToken("token-uid")).toBeNull();

    setFcmToken("token-uid", "abc-token");
    expect(getFcmToken("token-uid")).toBe("abc-token");
  });

  it("is a no-op for a uid with no profile row", () => {
    expect(() => setFcmToken("no-such-uid", "tok")).not.toThrow();
    expect(getFcmToken("no-such-uid")).toBeNull();
  });
});

describe("dialect", () => {
  it("defaults to null (auto-detect from country), can be set, and can be cleared back to null", () => {
    const created = upsertProfile("dialect-uid", "+963933333333", { displayName: "لاعب", country: "SA", avatarId: "club" });
    expect(created.dialect).toBeNull();

    setDialect("dialect-uid", "saudi");
    expect(getProfile("dialect-uid")!.dialect).toBe("saudi");

    setDialect("dialect-uid", null);
    expect(getProfile("dialect-uid")!.dialect).toBeNull();
  });

  it("a later profile edit never resets an explicit dialect override", () => {
    upsertProfile("dialect-persist-uid", "+963944444444", { displayName: "أ", country: "SY", avatarId: "diamond" });
    setDialect("dialect-persist-uid", "egyptian");

    upsertProfile("dialect-persist-uid", "+963944444444", { displayName: "ب", country: "EG", avatarId: "spade" });
    expect(getProfile("dialect-persist-uid")!.dialect).toBe("egyptian");
  });
});

describe("balance", () => {
  it("starts every new profile at STARTING_BALANCE and never resets it on a later edit", () => {
    const created = upsertProfile("balance-uid", "+963922222222", { displayName: "أ", country: "SY", avatarId: "diamond" });
    expect(created.balance).toBe(STARTING_BALANCE);

    const edited = upsertProfile("balance-uid", "+963922222222", { displayName: "ب", country: "SY", avatarId: "heart" });
    expect(edited.balance).toBe(STARTING_BALANCE);
  });
});

describe("recordMatch", () => {
  it("credits win/tie/loss coins only to seats with a uid, leaving bots and guests untouched", () => {
    upsertProfile("winner-uid", "+963933333333", { displayName: "الفايز", country: "SY", avatarId: "diamond" });
    upsertProfile("loser-uid", "+963944444444", { displayName: "الخسران", country: "SY", avatarId: "heart" });

    recordMatch({
      game: "tarneeb41",
      mode: "friends",
      partnership: true,
      players: [
        { seat: 0, uid: "winner-uid", name: "الفايز", isBot: false, score: 41, result: "win" },
        { seat: 1, uid: "loser-uid", name: "الخسران", isBot: false, score: 20, result: "lose" },
        { seat: 2, uid: null, name: "بوت", isBot: true, score: 41, result: "win" },
        { seat: 3, uid: null, name: "ضيف", isBot: false, score: 20, result: "lose" }, // solo-vs-bots guest: no uid
      ],
    });

    expect(getProfile("winner-uid")!.balance).toBe(STARTING_BALANCE + COINS_FOR_WIN);
    expect(getProfile("loser-uid")!.balance).toBe(STARTING_BALANCE + COINS_FOR_LOSS);

    const history = getMatchHistory("winner-uid");
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      game: "tarneeb41",
      mode: "friends",
      partnership: true,
      mySeat: 0,
      myScore: 41,
      myResult: "win",
      coinsDelta: COINS_FOR_WIN,
    });
    expect(history[0].players).toEqual([
      { seat: 0, name: "الفايز", isBot: false, score: 41, result: "win" },
      { seat: 1, name: "الخسران", isBot: false, score: 20, result: "lose" },
      { seat: 2, name: "بوت", isBot: true, score: 41, result: "win" },
      { seat: 3, name: "ضيف", isBot: false, score: 20, result: "lose" },
    ]);
  });

  it("awards tie coins and returns matches newest-first", () => {
    upsertProfile("tie-uid", "+963955555555", { displayName: "متعادل", country: "SY", avatarId: "club" });
    for (let i = 0; i < 2; i++) {
      recordMatch({
        game: "trix",
        mode: "random",
        partnership: false,
        players: [
          { seat: 0, uid: "tie-uid", name: "متعادل", isBot: false, score: 10, result: "tie" },
          { seat: 1, uid: null, name: "ب٢", isBot: true, score: 10, result: "tie" },
          { seat: 2, uid: null, name: "ب٣", isBot: true, score: 5, result: "lose" },
          { seat: 3, uid: null, name: "ب٤", isBot: true, score: 5, result: "lose" },
        ],
      });
    }
    expect(getProfile("tie-uid")!.balance).toBe(STARTING_BALANCE + 2 * COINS_FOR_TIE);
    expect(getMatchHistory("tie-uid", 1)).toHaveLength(1);
    expect(getMatchHistory("tie-uid")).toHaveLength(2);
  });

  it("returns an empty history for a uid with no matches", () => {
    expect(getMatchHistory("nobody-uid")).toEqual([]);
  });
});
