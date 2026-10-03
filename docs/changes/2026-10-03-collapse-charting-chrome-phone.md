# Collapse the chrome above the strike zone — the pitch loop fits one phone screen

| Field    | Value                                                                        |
| -------- | ---------------------------------------------------------------------------- |
| Date     | 2026-10-03                                                                   |
| Type     | `style`                                                                      |
| Commit   | _pending_                                                                    |
| Versions | `packages/web` 1.40.0 → **1.41.0**                                           |
| Plan     | [mobile-web-first](../plans/2026-10-03-mobile-web-first.md) — Tier 1, step 3 |

## Context

Steps [1](2026-10-03-strikezone-compact-phone.md) and [2](2026-10-03-one-tap-hit-his-spot.md) took the
charting screen from 828px to 745px and cut the per-pitch taps from three to two. Against a 664px
usable viewport (iPhone 14 Pro in Safari with its chrome showing) the page still overflowed by
**81px**, so the result buttons stayed below the fold and every pitch still cost a scroll.

This step closes that gap. The target from the plan's M2: pitch type, strike zone and result controls
all simultaneously visible with zero scrolling.

## Plan (Decisions)

**D1 — Take it out of the chrome, never out of the zone.** The strike zone is the one control that
must not shrink; at 32px wide the inner cells are already under the 44px touch minimum. Every pixel
in this change comes from the blocks above and around it.

**D2 — Measure first, then cut.** Each block was measured on the running app rather than estimated,
which redirected the work: the top bar turned out to be worth −52px (not the −31px budgeted) because
collapsing the back button let the action chips share its row, while the scoreboard was worth only
−20px (not −56px) because its height is mostly the base-runner diamond. The plan's budget had the
two roughly reversed.

**D3 — Drop step scaffolding, keep real labels.** "STEP 1: SELECT PITCH TYPE" and "Step 3: Result"
are numbering for a flow the layout already makes obvious, so both hide on phones. The velocity
`<Label>` keeps its own — that one labels an actual text input, and hiding it would be an
accessibility regression. This is why the result label got its own `ResultLabel` component instead of
restyling the shared `Label`.

**D4 — Scroll the toolbar chips sideways rather than hiding them.** The plan suggested an overflow
menu. A horizontal scroll strip costs no vertical space, removes no action, and needs no menu state
or new component. The back button keeps its arrow at all widths and drops only the wording.

## What shipped

### packages/web

- `src/pages/LiveGame/styles.ts` — `TopBar` is now a single row at every width (was a column below
  `sm`); added `BackLabel` (wording hidden below `md`); `BackButton` gets `flexShrink: 0`.
- `src/pages/LiveGame/styles.ts` — `TopBarRight` scrolls horizontally on phones
  (`flexWrap: nowrap`, `overflowX: auto`, hidden scrollbar, non-shrinking children) and returns to
  wrapping at `sm`.
- `src/pages/LiveGame/styles.ts` — new `OutsAndBasesRow`, replacing an inline-styled `div`, which
  tightens the gap/margin and scales the base-runner diamond from 50px to 34px on phones.
- `src/pages/LiveGame/styles.ts` — `PitchTypeSelectorTitle` hidden below `md`.
- `src/pages/LiveGame/styles.ts` — new `ResultLabel` (extends `Label`), hidden below `md`.
- `src/pages/LiveGame/LiveGame.tsx` — back button renders `←<BackLabel> Back to Dashboard</BackLabel>`
  with a `title` for the collapsed state; the outs/diamond inline `div` became `OutsAndBasesRow`; the
  result `<Label>` became `<ResultLabel>`; imports updated.
- `package.json` — 1.40.0 → 1.41.0.

### packages/shared / packages/api / packages/mobile

- None.

## Verification

Measured on the running app at 390×664 with a pitcher selected and an at-bat started.

| Block                       |    Before |     After |
| --------------------------- | --------: | --------: |
| Back link + toolbar chips   |      75px |  **23px** |
| Scoreboard / diamond / outs |     100px |  **80px** |
| Pitcher + batter rows       |      68px |      68px |
| Count                       |      28px |      28px |
| Pitch-type block            |      44px |  **28px** |
| Strike zone block           |     388px |     388px |
| **Document height**         | **745px** | **664px** |

- **Fresh at-bat: 664px against a 664px viewport — exact fit, `scrollHeight === innerHeight`, no
  scrolling.** All six result buttons sit at y 613–633, fully on screen.
- **After a pitch is logged** the Undo row appears and the document goes to 675px — 11px of trailing
  container padding. No control is cut off: Undo's own bottom edge is at 651, inside the viewport.
  Everything in the pitch loop remains reachable without scrolling.
- **Two-tap logging still works** end-to-end after the restructure: pitch type → one zone tap →
  `Called Strike` advanced the count 0-0 → 0-1.
- **Desktop unchanged** at 1280px: back-button wording, "Step 1: Select Pitch Type", "Step 3: Result"
  and the "Strike Zone" title all still render; top bar still a row.
- `npx tsc --noEmit` (web) clean; `npx eslint src/ --ext .ts,.tsx` clean; prettier run on changed
  files.

No migration or env-var steps.

## Out of scope (deferred)

- **The 44px touch-target floor (step 4).** Controls are still 20–28px tall. The budget now has
  roughly 30px of slack on a fresh at-bat, which is not enough to fund raising every control — the
  next candidates are the pitcher/batter rows (68px, still two stacked cards) and the count bar
  (28px), both of which the plan flagged for merging into a single status line.
- The 11px post-pitch overflow — cosmetic padding; worth folding into step 4's layout pass rather
  than chasing alone.
- `100dvh` / safe-area insets (Tier 2). On a real iOS device the usable height is lower than the
  664px modelled here, so the fit is not yet proven on hardware.
- Landscape orientation, untested throughout.
