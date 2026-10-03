# Fix command grade for right-handed batters — screen space vs batter-relative space

| Field    | Value                                |
| -------- | ------------------------------------ |
| Date     | 2026-10-03                           |
| Type     | `fix`                                |
| Commit   | `8b5ae09`, `956e011` (migration 050) |
| Versions | `packages/api` 1.28.0 → **1.29.0**   |

## Context

Found while verifying the handedness behaviour of the one-tap
["hit his spot"](2026-10-03-one-tap-hit-his-spot.md) flow: zone-based command grading was
systematically wrong for right-handed batters, and had been since the feature shipped.

Two coordinate spaces had drifted apart:

- **`pitches.location_x` is SCREEN space.** The charting UI derives it from where the finger landed
  on the SVG, and that SVG mirrors its columns for a right-handed hitter — the batter silhouette sits
  on the right, so "inside" is drawn on the right.
- **`PitchCallZone` keys are BATTER-RELATIVE.** `'0-0'` is up-and-**in** (`ZONE_LABELS` renders it
  `UI`), `'W-in'` sits at x = −0.15 and `'W-out'` at x = 1.15 — inside is low x, whatever the
  handedness.

`aggregateAccuracy` compared them directly:

```ts
const actualZone = getNearestPitchCallZone(lx, ly); // screen space
const score = scoreAccuracy(targetZone, actualZone); // vs batter-relative target
```

For a RHH who hit his spot exactly on up-and-in, the stored location is `(0.833, 0.167)`, which
resolves to `'0-2'` (up-and-away). `scoreAccuracy('0-0', '0-2')` is the column-anchored
two-columns-off case: **0.25 instead of 1.0**.

This also hit **bullpen** sessions unconditionally. `BullpenLive` passes no `batterSide`, so the zone
defaults to its right-handed layout and stores mirrored x, while `handleLogPitch` derives
`target_x` straight from `PITCH_CALL_ZONE_COORDS` — unmirrored. Every bullpen pitch was graded
against a mirrored target.

## Plan (Decisions)

**D1 — Convert on read, do not rewrite the column.** The alternative was storing `location_x`
batter-relative at write time, which would have required a backfill of all 380 rows, a migration, and
changes to every renderer that draws pitch markers (those draw screen coordinates on a screen, and
are correct today). Converting inside the grader fixes history and new data at once, with no
migration and no renderer churn.

**D2 — Use the convention the codebase already had.** `analytics.service.ts` (twice) already does
exactly this when deriving tendency zones:

```ts
// For RHH, stored x is mirrored around 0.5 for display; restore canonical x
const canonicalX = batterHand === 'R' ? 1 - lx : lx;
```

The new `toBatterRelativeX` is that same rule, named and shared. The grader was the outlier, not the
analytics path.

**D3 — Leave the heat-map paths alone.** `getZoneForPitch` / `HEAT_ZONES` ids are **spatial**
(`TL`, `MR` — top-left, middle-right), not batter-relative, so feeding them screen-space x is
correct. `resolveBatterRelativeZone` mirrors on the opposite handedness (LHH) on purpose, to
normalise the attack heatmap "as if every hitter were RHH". Both were verified correct and untouched;
the zoneAccuracy header now explains why the two conventions differ, so the next reader doesn't
"fix" one into the other.

**D4 — Default to right-handed when handedness is unknown.** That is what the charting UI defaults to
(`batterSide === 'L' ? 'L' : 'R'`) and therefore how the pitch was stored. It also makes the bullpen
call sites correct without passing anything — they genuinely have no batter.

**D5 — Switch hitters follow the client's rule.** `effectiveBatterSide('S', throws)` bats them
opposite the pitcher and falls through to `'L'` when the pitcher's hand is unknown, matching
`StrikeZone.tsx`. There are no switch hitters in the data today, so this is correctness-by-
construction rather than something measured.

## What shipped

### packages/api

- `src/utils/zoneAccuracy.ts` — new `effectiveBatterSide(bats, pitcherThrows)` and
  `toBatterRelativeX(screenX, side)`, plus a block comment documenting the two coordinate spaces and
  why the heat-zone helpers mirror the other way.
- `src/services/performanceSummary.service.ts` — `aggregateAccuracy` row type gains optional `bats`
  and `pitcher_throws`; the actual zone is now resolved as
  `getNearestPitchCallZone(toBatterRelativeX(lx, side), ly)`.
- `src/services/performanceSummary.service.ts` — the per-game accuracy query joins
  `opponent_lineup` / `players` to supply `bats`, and `players` again for the pitcher's `throws`.
- `src/services/pitcherReport.service.ts` — the same join added to both accuracy queries (per-game
  and across-window).
- `src/services/__tests__/aggregateAccuracy.test.ts` — new, 11 tests.
- `src/migrations/050_invalidate_command_grade_handedness_summaries.sql` — new; invalidates the
  cached summaries that carry the old mirrored grades (follow-up commit, same release — see below).
- `package.json` — 1.28.0 → 1.29.0.

The bullpen call site in `performanceSummary.service.ts` was deliberately left as-is: it passes no
`bats`, which now defaults to right-handed and is exactly right for how those pitches were stored.

### packages/shared / packages/web / packages/mobile

- None. No client grades pitches, so the helper stays api-local rather than adding unused surface to
  `shared` (and `shared` is never version-bumped).

## Verification

**Unit** — 11 new tests covering `effectiveBatterSide`, `toBatterRelativeX` (including that it is
self-inverse), and `aggregateAccuracy`: a pitch that hit `0-0` / `1-1` / `2-2` grades 100% for
**both** handednesses; a RHH pitch that actually missed to the opposite side does not; a batter-less
(bullpen) pitch grades as right-handed; per-pitch-type aggregation still works.

**Against real data** — all 283 gradeable pitches in the local database, before vs after:

| Population | Before | After   |
| ---------- | ------ | ------- |
| RHH (184)  | 48%    | **76%** |
| LHH (99)   | 94%    | 94%     |
| All (283)  | 64%    | **82%** |

**LHH is byte-identical before and after** — the fix touches only the population that was broken,
which is the strongest evidence it is surgical rather than a global rescale. The old 48% vs 94%
split between handednesses was itself the artifact.

**Regression** — full api suite: 46 suites, 641 tests, all passing. `npx tsc --noEmit` clean.
Prettier run on changed files.

**No `pitches` rewrite and no backfill:** not one stored coordinate changes, and every historical row
grades correctly from this deploy onward. The only migration is the cache invalidation below, which
deletes derived rows so they are recomputed — it touches no source data.

## Follow-up: migration 050 — invalidating the stale cache

Bundled into this doc rather than given its own, per the change-doc convention. Ships in the same
release (`packages/api` 1.29.0 — no further bump).

The fix corrects grading at read time, but `performance_summaries` caches the _computed_ numbers:
`target_accuracy_percentage`, the per-type accuracy inside `pitch_type_breakdown`, and the metrics /
highlights / concerns / AI narrative derived from them. Rows written before this deploy still carry
the mirrored grades. `050_invalidate_command_grade_handedness_summaries.sql` deletes them, forcing
lazy recomputation on next fetch — the same mechanism as `036`, `037` and `039`.

**Scope — deliberately narrower than its predecessors.** Those three ran
`DELETE FROM public.performance_summaries` with no filter, which was right at the time because only
`'game'` and `'bullpen'` existed. The table now holds five source types, and only three of them go
through `aggregateAccuracy`:

| `source_type`    | Calls `aggregateAccuracy`?                                                             | Action        |
| ---------------- | -------------------------------------------------------------------------------------- | ------------- |
| `game`           | yes (`performanceSummary.service.ts`)                                                  | deleted       |
| `bullpen`        | yes (and was wrong unconditionally)                                                    | deleted       |
| `pitcher_report` | yes (`pitcherReport.service.ts`, added in `045` — postdates the earlier invalidations) | deleted       |
| `scouting`       | no                                                                                     | **preserved** |
| `team_offense`   | no                                                                                     | **preserved** |

`scouting` and `team_offense` rows carry Claude-generated narrative that costs real time and tokens
to rebuild, and nothing in them is derived from command grade, so nuking the whole table would have
been pure waste.

**Verified** by seeding one row per source type into the local database and applying the migration:
`DELETE 3`, with the `scouting` and `team_offense` rows and their narratives left intact. Re-running
is a harmless no-op. The seeded rows were removed afterwards.

**Applying it:** there is no migration runner in `packages/api`; migrations are applied with `psql`,
e.g.

```bash
psql -U bvolante -h localhost -d pitch_tracker_test -f packages/api/src/migrations/050_invalidate_command_grade_handedness_summaries.sql
```

Note `scripts/setup-local-db.sh` hardcodes a `022`–`031` list and will not pick this up — that is
tracked separately.

## Out of scope (deferred)

- ~~Invalidating already-stored summaries~~ — **done**, see the follow-up section below.
- **`packages/mobile`'s `ActualEqualsTargetButton`**, which sets the actual location from raw
  `PITCH_CALL_ZONE_COORDS` (batter-relative) while the rest of mobile stores screen space — the same
  class of bug, on the write side. Mobile is untouched per the mobile-web-first plan's M1.
- **The unused `pitches.zone` column** (0 of 380 rows populated). Storing the tapped zone key at write
  time would make grading exact rather than reconstructed, but it only helps new data and is not
  needed now that the conversion is correct.
- Widening the strike-zone cells for touch targets, which would change `toSvgCoords` and this same
  coordinate mapping — deliberately sequenced after this fix.
