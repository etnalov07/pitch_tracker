# StrikeZone compact-on-phone — drop title + legend below `md`

| Field    | Value                                                                        |
| -------- | ---------------------------------------------------------------------------- |
| Date     | 2026-10-03                                                                   |
| Type     | `style`                                                                      |
| Commit   | _pending_                                                                    |
| Versions | `packages/web` 1.38.0 → **1.39.0**                                           |
| Plan     | [mobile-web-first](../plans/2026-10-03-mobile-web-first.md) — Tier 1, step 1 |

## Context

A measured audit of the live charting screen on a phone viewport (390×664 — an iPhone 14 Pro in
Safari with its chrome visible) found the per-pitch loop does not fit one screen. The document was
**828px** tall against **664px** of usable height, putting the "Step 3: Result" buttons **134px
below the fold**. Every pitch therefore cost a scroll down to tap the result and a scroll back up for
the next one.

The plan's §2.6 found the fix already existed: `packages/mobile` ships a `compact` mode on its
StrikeZone that suppresses the title, the legend, and the instruction copy
(`StrikeZone.tsx:320, 526, 552`), landed as part of the UX-audit phone reorder. Web never got it —
its `<Title>`, `<Legend>`, and `<Instructions>` always render.

This is step 1 of that port: the cheapest, highest-value slice.

## Plan (Decisions)

**D1 — CSS media query, not a `compact` prop.** The plan (M7) called for a `compact` prop mirroring
mobile's. Implementing it that way on web was rejected: on mobile a prop is necessary because React
Native has no media queries, but on web the thing that would set that prop _is_ the viewport, and CSS
already knows the viewport. A prop would have required a `useBreakpoint` hook — the first JS-side
responsive logic in the package, which the plan explicitly defers to Tier 3. A prop with no correct
way to set it is dead API; it is not you, it is the code. **Deviation from the plan, recorded
deliberately.** If a desktop surface later needs the compact treatment at full width, the prop can be
added then with a real consumer.

**D2 — Breakpoint is `md` (768px), derived not invented.** `pages/LiveGame/styles.ts` `StrikeZoneRow`
already switches from one column to two at `md`. Below it the zone and the result controls are
stacked, so vertical space is the scarce resource; at `md` and up they sit side by side and there is
room for the chrome. Using the same breakpoint keeps the two in lockstep.

**D3 — Title and legend go; the instruction copy stays (for now).** The budget allocated −17px
(title), −38px (legend) and −14px (instructions). The first two are pure decoration on a phone — the
screen is unmistakably a strike zone, and the result buttons carry the same color coding the legend
explains. The instruction line, by contrast, carries real guidance ("Tap a zone to set called
target"), and mobile does not actually delete it — `LiveGamePhone.tsx` renders a separate
`ZoneTapHint` above the zone. Dropping it here without that replacement would be a usability
regression, so it waits for step 2, where the rhythm plan's D1 rewrites this copy anyway.

## What shipped

### packages/web

- `src/components/live/StrikeZone/styles.ts` — `Title`: added `display: 'none'` with a
  `@media (min-width: md)` override back to `block`. Added a block comment explaining the breakpoint
  derivation and the mobile precedent.
- `src/components/live/StrikeZone/styles.ts` — `Legend`: base `display` changed from `'flex'` to
  `'none'`, with a `@media (min-width: md)` override back to `flex`.
- `package.json` — version 1.38.0 → 1.39.0.

No `.tsx` changes, no prop/API change, no consumer changes. All three StrikeZone consumers
(`pages/LiveGame`, `pages/BullpenLive`, `pages/BullpenPlanEditor`) pick the behavior up for free.

### packages/shared / packages/api / packages/mobile

- None.

## Verification

Measured on the running app at 390×664, live charting screen with a pitcher selected and an at-bat
started:

| Metric                                   | Before |     After |
| ---------------------------------------- | -----: | --------: |
| Strike-zone block height                 |  472px | **388px** |
| Total document height                    |  828px | **745px** |
| "Step 3: Result" distance below the fold |  134px |  **22px** |

- **Saving: 83px** — slightly ahead of the 55px budgeted for title + legend, because each also
  carried a `theme.spacing.md` gap.
- **Breakpoint is exact:** at `innerWidth` 768 the title computes to `display: block`; at 767 it
  computes to `none`. Legend likewise (`flex` / `none`).
- **Desktop unchanged:** at 1024px, title `block` and legend `flex`, as before.
- `npx tsc --noEmit` (web) — clean. `npx eslint src/ --ext .ts,.tsx` — clean.
- Prettier run on the changed file.

No migration or env-var steps.

## Out of scope (deferred)

- The remaining ~22px to get the result row above the fold — comes from collapsing the chrome above
  the zone (toolbar → overflow menu, merged pitcher/batter/count line), which is step 3 of Tier 1.
- Dropping the `Step 2:` instruction copy (−14px) — deferred to step 2, which replaces it with a
  compact hint the way `LiveGamePhone.tsx` does.
- The `ActualEqualsTargetButton` port (step 2) and the 44px touch-target floor (step 4).
- A `compact` prop for forcing the treatment at desktop width — see D1. Note `pages/BullpenPlanEditor`
  renders its own "Click a zone to set target for pitch #N" label directly above a StrikeZone that
  then prints both "Strike Zone" and a "Step 2:" instruction; that redundancy is real but untouched
  here, since fixing it changes a desktop surface outside this step's scope.
- `100dvh` / safe-area work (Tier 2) — on iOS the real usable height is lower still.
