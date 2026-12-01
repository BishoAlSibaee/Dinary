# Game engines

Each game gets its own module here (`tarneeb41/`, `trix/`, ...). Every module
is a pure, unit-tested rules engine with no Colyseus imports. The table room
calls into it to validate moves and advance state (the server is the
authority).

`tarneeb41/` is fully wired end to end - see its RULES.md for the confirmed
rules and `../rooms/TableRoom.ts` for how it's driven (bids/plays come in as
messages, bots act via `../bots/tarneeb41Bot.ts`, state goes out as a
personalised `Tarneeb41View` per player).

`trix/` is also fully wired end to end now - see its RULES.md for the
confirmed rules (5 games per match, 20 deals total, optional partnership).
`TableRoom` drives it the same way as Tarneeb 41: protocol messages in
`shared/src/messages.ts`, a personalised `TrixView` per player, a bot
(`../bots/trixBot.ts`), and a full Flutter UI (`trix_table_screen.dart`,
`trix_panel.dart`, `trex_board.dart`, `trix_score_dialog.dart`).

`baloot/` is also fully wired end to end now - see its RULES.md for the
confirmed rules (bidding with Hokum/Sun/Ashkal/Kawesh across two rounds,
declared projects/Baloot scored independently of the card-point contract,
Kaboot, match to 152). `TableRoom` drives it the same way as the other two:
protocol messages in `shared/src/messages.ts` (`place_baloot_bid` /
`baloot_state`), a personalised `BalootView` per player, a bot
(`../bots/balootBot.ts`), and a full Flutter UI (`baloot_table_screen.dart`,
`baloot_panel.dart`, `baloot_score_dialog.dart`). Doubling
(Double/Triple/Quadruple/Gahwa) is explicitly out of scope for this engine -
see RULES.md "نطاق المرحلة الأولى" - the game is fully playable without it.

`tarneeb61/` is also fully wired end to end now - a genuinely different game
from `tarneeb41/`, not just the same engine with a higher target (see its
RULES.md "خلفية مهمة"): competitive auction bidding (7-13, strictly
increasing, pass eliminates for the deal), the auction's winner names trump
directly (no dealer-card-reveal), team-based scoring to 61 with asymmetric
made/failed/Kaboot payouts. `TableRoom` drives it the same way as the others:
protocol messages in `shared/src/messages.ts` (`place_tarneeb61_bid` /
`name_tarneeb61_trump` / `tarneeb61_state`), a personalised `Tarneeb61View`
per player, a bot (`../bots/tarneeb61Bot.ts`), and a full Flutter UI
(`tarneeb61_table_screen.dart`, `tarneeb61_panel.dart`,
`tarneeb61_score_dialog.dart`). Doubling/redoubling is explicitly out of
scope - see RULES.md - that's an Egyptian/Masrawy addition on top of the
"classic" variant built here.

Leeka and Conquian are next after that (Phase 2), each following the same
pattern: a standalone `<game>/engine.ts` with no Colyseus dependency, fully
unit-tested before it's wired into the room.
