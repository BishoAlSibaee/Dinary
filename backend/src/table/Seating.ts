import {
  SEAT_COUNT,
  type BotDifficulty,
  type SeatIndex,
  type SeatView,
} from "@dinari/shared";

interface HumanOccupant {
  kind: "human";
  sessionId: string;
  name: string;
  connected: boolean;
  /** Verified Firebase uid, or null for a solo-vs-bots guest (that mode never signs in). */
  uid: string | null;
}

interface BotOccupant {
  kind: "bot";
  name: string;
  difficulty: BotDifficulty;
}

type Occupant = HumanOccupant | BotOccupant | null;

/**
 * Pure seat bookkeeping for a 4-seat card table.
 * Has no Colyseus dependency so it can be unit tested in isolation.
 */
export class Seating {
  private readonly seats: Occupant[] = Array.from({ length: SEAT_COUNT }, () => null);

  constructor(private readonly partnership: boolean) {}

  /** Seats a human in the first free seat. Returns null if the table is full. */
  seatHuman(sessionId: string, name: string, uid: string | null = null): SeatIndex | null {
    const existing = this.seatOf(sessionId);
    if (existing !== null) return existing;

    const free = this.seats.findIndex((s) => s === null);
    if (free === -1) return null;
    this.seats[free] = { kind: "human", sessionId, name, connected: true, uid };
    return free as SeatIndex;
  }

  /** Fills every empty seat with a bot. Returns the seats that were filled. */
  fillWithBots(difficulty: BotDifficulty, names: readonly string[]): SeatIndex[] {
    const filled: SeatIndex[] = [];
    this.seats.forEach((s, i) => {
      if (s === null) {
        this.seats[i] = { kind: "bot", name: names[filled.length % names.length], difficulty };
        filled.push(i as SeatIndex);
      }
    });
    return filled;
  }

  /** Frees the seat held by `sessionId`. Returns the freed seat, or null. */
  removeHuman(sessionId: string): SeatIndex | null {
    const seat = this.seatOf(sessionId);
    if (seat !== null) this.seats[seat] = null;
    return seat;
  }

  setConnected(sessionId: string, connected: boolean): void {
    const seat = this.seatOf(sessionId);
    if (seat === null) return;
    const occ = this.seats[seat];
    if (occ?.kind === "human") occ.connected = connected;
  }

  seatOf(sessionId: string): SeatIndex | null {
    const i = this.seats.findIndex((s) => s?.kind === "human" && s.sessionId === sessionId);
    return i === -1 ? null : (i as SeatIndex);
  }

  nameAt(seat: SeatIndex): string | null {
    return this.seats[seat]?.name ?? null;
  }

  /** The seat's verified uid, or null (bot, or a solo-vs-bots guest with no account). */
  uidAt(seat: SeatIndex): string | null {
    const occ = this.seats[seat];
    return occ?.kind === "human" ? occ.uid : null;
  }

  isBot(seat: SeatIndex): boolean {
    return this.seats[seat]?.kind === "bot";
  }

  isFull(): boolean {
    return this.seats.every((s) => s !== null);
  }

  humanCount(): number {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  /** Partners sit opposite each other: seats 0+2 are team 0, seats 1+3 team 1. */
  teamOf(seat: SeatIndex): 0 | 1 | null {
    return this.partnership ? ((seat % 2) as 0 | 1) : null;
  }

  views(): SeatView[] {
    return this.seats.map((occ, i) => {
      const seat = i as SeatIndex;
      return {
        seat,
        occupied: occ !== null,
        isBot: occ?.kind === "bot",
        name: occ?.name ?? "",
        connected: occ === null ? false : occ.kind === "bot" ? true : occ.connected,
        team: this.teamOf(seat),
      };
    });
  }
}
