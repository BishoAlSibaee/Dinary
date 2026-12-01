# Dialect packs

One JSON file per dialect (`<dialectId>.json`), matching the `DialectPack`
type in `shared/src/dialects.ts`. Packs are pure data, so adding a dialect
means adding a file here. No code changes are needed.

- Keys are always stable English ids (`hearts`, `event.player_joined`, ...).
  Arabic text appears **only** as values.
- `{placeholders}` in values are filled from `GameEvent.params`.
- After editing, run `npm run sync:dialects` from the repo root to copy the
  packs into the Flutter app (`frontend/assets/dialects/`).

## Open items (need native-speaker review)

- `syrian.suits.clubs` is currently "سنك". The Levant also uses صليب and شيري,
  and the Syria / Jordan / Lebanon split is not confirmed yet.
- Most `syrian` strings are placeholder phrasing written by the developer.
  Only `event.play_king_of_hearts` ("سفقو الختيار!") comes from the product spec -
  and it's a Trix-only event (confirmed 2026-09-23), not fired by Tarneeb 41.
- `jordanian`/`lebanese`/`saudi`/`egyptian` (added 2026-10-04) are, like the
  Syrian pack, developer-written with web-research assistance - not reviewed
  by a native speaker of each dialect yet. Everyday phrasing especially
  deserves a pass; the highest-risk items (suit names, Baloot bid terms) were
  researched and confirmed with the product owner, see below.
- Suit names per dialect, as confirmed 2026-10-04 (multiple sources
  cross-checked for Egyptian; single/conflicting sources for the others, see
  decisions taken with the product owner):
  - `saudi` (one unified Gulf/Saudi pack, not split by country): هاص/سبيت/ديمن/شيريا
    for hearts/spades/diamonds/clubs - balootx.com and Arabic Wikipedia's بلوت
    article both note the Gulf itself hasn't converged on one naming (e.g. some
    say شوكت instead of ديمن) - treat as best-available, not definitive.
  - `egyptian`: كوبة/بستوني/ديناري/سباتي - the best-evidenced of the four
    (3+ independent sources, including Trix's own "مملكة الديناري" round name).
  - `jordanian`/`lebanese`: same suit names as `syrian` (كبّة/بستوني/ديناري/سنك)
    by product decision - a single Jordanian source found during research
    actually claimed سباتي=clubs there (matching Egypt, contradicting the
    "Levant" assumption below), but was not corroborated by a second source,
    so it was not adopted; no independently-confirmed Lebanese-specific source
    was found at all, so it mirrors Syrian pending real native-speaker input.
- Never use "سباتي" as a key for Jordanian/Lebanese/Syrian/Gulf: confirmed
  clubs in Egypt, but not reliably confirmed as the Levant/Gulf term for
  either spades or clubs - the single Jordanian source found actually paired
  it with clubs, not spades, muddying the "spades in parts of the Levant"
  claim this note used to make. Treat it as unsettled outside Egypt, not
  resolved in either direction.
- Baloot's third bid call: the dialect **key** stays `ashkal` (a stable English
  id, like `hokum`/`sun`/`kawesh` are already simplified transliterations),
  but the Arabic **display text** was corrected from "أشكال" (plural - just
  means "the suits" generically) to "أشكل" (the actual bid-call term) across
  every pack including Syrian, per research + product-owner confirmation
  2026-10-04. Don't let a future edit drift this back to the plural.
- Gulf Tarneeb/Hokum naming landmine (flagged by research, no code change
  made): in Gulf dialects, the entire Tarneeb-family game is often itself
  called "حكم" generically (Arabic Wikipedia's طرنيب article: "تسمى «حكم» في
  دول الخليج العربي"). Since Dinari ships both Tarneeb and Baloot - and
  Baloot's own "حكم" bid call is a different, specific thing - avoid ever
  introducing a Gulf-pack string that calls Tarneeb itself "حكم"; the game
  selector already safely uses "طرنيب ٤١"/"طرنيب ٦١" instead, which doesn't
  collide, but keep this in mind for any future Gulf-pack wording about Tarneeb.
