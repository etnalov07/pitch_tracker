# One-tap "hit his spot" — actual location defaults to the called target

| Field    | Value                                                                                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Date     | 2026-10-03                                                                                                                                                                             |
| Type     | `feat`                                                                                                                                                                                 |
| Commit   | `1c9b0d9`                                                                                                                                                                              |
| Versions | `packages/web` 1.39.0 → **1.40.0**                                                                                                                                                     |
| Plans    | [mobile-web-first](../plans/2026-10-03-mobile-web-first.md) — Tier 1, step 2; implements [live-game-rhythm-flow](../plans/2026-08-02-live-game-rhythm-flow.md) **D1** + **D4** for web |

## Context

Charting a pitch on the web app cost **three taps**: pitch type (sticky), tap the zone for the
called target, tap the zone again for the actual location, then tap a result. The second zone tap was
mandatory — `handleLogPitch` hard-guarded on `!pitchLocation` — even though the common case is that
the pitcher hit his spot and the two taps were identical.

This is step 2 of the mobile-web-first Tier 1 work, following
[step 1](2026-10-03-strikezone-compact-phone.md) which reclaimed 83px of vertical space.

## Plan (Decisions)

**D1 — Implemented the rhythm plan's implicit default, not mobile's explicit button.** The
mobile-web-first plan (M7) said to port `ActualEqualsTargetButton` from `packages/mobile`. On
inspection that button is a _weaker_ design: it still costs a tap (zone → button → result = 3), and
`packages/mobile`'s `handleLogPitch` still hard-requires `pitchLocation`. The rhythm plan's D1 —
derive the actual location from the called target automatically — costs **2 taps** and was already
the approved direction. Built D1; did not port the button. **Deviation from M7, deliberate.**

**D2 — Derivation lives inside `StrikeZone`, seeded on the target tap.** Rather than relaxing the
guard in `useLiveGameActions` and doing coordinate math there, the first (target) tap now also calls
`onLocationSelect` with the zone center. This keeps every handedness decision inside the one
component that owns `effectiveSide`, and `handleLogPitch` needed **no change at all** — the existing
`!pitchLocation` guard simply passes. A second tap still overwrites with the real location.

**D3 — Reuse `getZoneCoords`, never raw `PITCH_CALL_ZONE_COORDS`.** The seeded value is produced by
exactly the same call the stage-2 center fallback uses, so a defaulted location sits in the same
coordinate space as a hand-tapped one and grades identically. Raw `PITCH_CALL_ZONE_COORDS` would be
batter-relative and land on the wrong side of the plate for a right-handed hitter — which is the bug
`packages/mobile`'s `ActualEqualsTargetButton` actually has (it uses the raw coords). Another reason
not to port it.

**D4 — Shipped behind a setting, default on.** `assumeHitTarget` joins `showVelocity` /
`pitchCallEnabled` in `useSettings`, exposed in the live-game ⚙ Settings panel. Off restores the
classic two-tap-mandatory flow exactly. Named for what it does rather than the plan's working name
`rhythmMode`, which would overclaim — D2/D3 of that plan (stacked layout, velocity) are not in this
change.

**D5 — The instruction copy carries the semantic change.** Since a result tap now commits a
"hit his spot" claim, the charter has to be told. With the setting on and a target set, the zone
reads `✓ Logging as "hit his spot" — tap a result, or tap where it actually went`. This is why
[step 1](2026-10-03-strikezone-compact-phone.md) deliberately kept `Instructions` visible on phone.

## What shipped

### packages/web

- `src/hooks/useSettings.ts` — added `assumeHitTarget: boolean` to `AppSettings` and
  `DEFAULT_SETTINGS` (default `true`), with a doc comment on the field.
- `src/components/live/StrikeZone/StrikeZone.tsx` — new optional prop `actualDefaultsToTarget`
  (default `false`, so other consumers are untouched); in `handleZoneClick`'s target branch, seeds
  the actual location via `getZoneCoords(zone, effectiveSide)` when enabled; rewrote the
  `Instructions` ternary to add the "hit his spot" state.
- `src/pages/LiveGame/LiveGame.tsx` — destructured `assumeHitTarget` from settings, passed
  `actualDefaultsToTarget` to `StrikeZone`, added the "Assume pitch hit the target" row to the
  Chart Settings panel.
- `src/components/live/HeatZoneOverlay/HeatZoneOverlay.tsx` — added `pointerEvents="none"` to the
  overlay root `<g>`. **Bug found while testing** (see below).
- `package.json` — 1.39.0 → 1.40.0.

No changes to `useLiveGameActions.ts` — the logging path and payload are untouched, so `target_zone`
is still sent and command grading is unchanged.

### packages/shared / packages/api / packages/mobile

- None.

## Bug found and fixed in passing: heat-zone overlay ate taps

`HeatZoneOverlay` renders its rects and percentage labels **on top of** StrikeZone's tappable zone
cells inside the same SVG, with no `pointer-events` set. Taps landing on a heat-zone percentage label
hit the overlay and did nothing — a dead spot in the middle of the per-pitch tap path, worst exactly
over the zones with the most data. Reproduced directly: `document.elementFromPoint()` at the center
of the `UI` cell returned the overlay's `100%` `<text>`, and a click there left the zone in
"tap a zone to set called target" state. After the fix the same point resolves to the cell `rect` and
the tap registers. Fixed here rather than deferred because it falsifies this change's whole premise —
a dead tap means the charter taps again.

## Verification

Driven on the running app at 390×664 against the local database.

- **Two taps, not three.** Pitch type → one zone tap → `Called Strike`: count advanced 0-0 → 0-1 and
  the zone reset to target mode. No second zone tap.
- **Handedness is correct** — the thing `CLAUDE.md` warns about. Same called zone `UI` (`0-0`),
  logged once per handedness:

    | Batter | Stored `target_zone` | Stored `location_x, location_y` |
    | ------ | -------------------- | ------------------------------- |
    | LHH    | `0-0`                | `0.167, 0.167` (unmirrored)     |
    | RHH    | `0-0`                | `0.833, 0.167` (mirrored)       |

    The RHH value mirrors, matching the on-screen crosshair and matching what a hand-tapped center on
    that same cell produces. Labels and positions both verified to flip (`IN` moved from screen x≈125
    to x≈251).

- **Overlay fix:** `elementFromPoint` at a heat-zone label returns `rect` after the change (was
  `text`), and the tap registers.
- **Opt-out works:** other `StrikeZone` consumers (`BullpenLive`, `BullpenPlanEditor`) don't pass the
  prop, so they keep the classic two-tap flow.
- `npx tsc --noEmit` (web) clean; `npx eslint src/ --ext .ts,.tsx` clean; prettier run on all changed
  files.

No migration or env-var steps. Test artifacts: two pitches logged into the local "Kingwood park" test
game; the test batter's `bats` was temporarily flipped to `R` for the handedness check and restored
to `L`.

## Discovered, NOT fixed: command grade is mirrored for RHH batters

The handedness verification above surfaced a **pre-existing** data-correctness bug, independent of
this change.

`target_zone` is a batter-relative semantic key (`'0-0'` = up-and-**in**), but `location_x` is stored
in **screen space**. `performanceSummary.service.ts` (~2043-2056) grades command as
`scoreAccuracy(target_zone, getNearestPitchCallZone(location_x, location_y))` with no handedness
anywhere, and `zoneAccuracy.ts` uses unmirrored coords. For a RHH who hits his spot exactly, the
actual zone resolves to `'0-2'` against a target of `'0-0'` → **0.25 instead of 1.0**.

Confirmed empirically on existing rows — stored `location_x` vs the target zone's x and its mirror:

| bats | pitches | x matches target | x matches mirror |
| ---- | ------- | ---------------- | ---------------- |
| L    | 12      | 10               | 0                |
| R    | 39      | 5                | **29**           |

This predates this change and applies equally to hand-tapped pitches — but this change makes it
glaring, because the charter now explicitly asserts "hit his spot" and will see a 25% grade. Filed
separately; it touches the server grader, every `location_x` consumer, and a backfill decision.

## Out of scope (deferred)

- The RHH command-grade mirroring bug above — filed as its own task.
- The remaining ~22px to bring the result row above the fold (step 3: collapse the chrome above the
  zone) and the 44px touch-target floor (step 4).
- Rhythm plan **D2** (single-column stacked phone layout) and **D3** (velocity out of the pitch loop).
- The `Step 2:` / `Step 3:` label numbering, now slightly off when the setting is on — cosmetic, and
  the labels are restructured by D2 anyway.
- `packages/mobile`'s `ActualEqualsTargetButton` using raw `PITCH_CALL_ZONE_COORDS` (same mirroring
  class of bug) — mobile is untouched per the plan's M1.
