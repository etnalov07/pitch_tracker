# 44px touch-target floor — result chips (partial; the rest is blocked on space)

| Field    | Value                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------- |
| Date     | 2026-10-03                                                                                                  |
| Type     | `style`                                                                                                     |
| Commit   | _pending_                                                                                                   |
| Versions | `packages/web` 1.41.0 → **1.42.0**                                                                          |
| Plan     | [mobile-web-first](../plans/2026-10-03-mobile-web-first.md) — Tier 1, step 4 (M3) — **partially delivered** |

## Context

Step 4 of the plan is M3: a 44px minimum touch target for every control on the in-game surfaces.
Every interactive control on the charting screen measured 20–23px tall, against Apple's 44pt HIG
floor and Material's 48dp — the `Ball` chip was **25×20**.

[Step 3](2026-10-03-collapse-charting-chrome-phone.md) left the screen fitting a 664px viewport
exactly, with roughly zero slack. That turned out to be the binding constraint on this step.

## Plan (Decisions)

**D1 — One shared `touchTarget` object, not per-component numbers.** M3 called for a shared
primitive so the floor can't regress one button at a time. Implemented as a spread-in style object in
`LiveGame/styles.ts`, with a comment naming the controls still waiting for it.

**D2 — Both dimensions, not just height.** A height-only floor would have left `Ball` as a 25×44
sliver, so `touchTarget` sets `minWidth` too. Verified the six result chips still fit one row at
390px (44+61+74+44+44+44 plus gaps = 326px of 374px available).

**D3 — Applied at every width, not phone-only.** The ≥768px layout is also what a tablet gets, and a
floor that stops at the phone breakpoint leaves the devices most likely to be used for charting with
20px targets. Desktop buttons get taller; nothing else changes.

**D4 — Scope cut to the result chips. The rest does not fit.** This is the significant deviation —
see below.

## The budget problem (why this is partial)

Raising a control's height adds that much to a 664px screen that had no slack. Measured costs:

| Control group           | Cost to reach 44px |
| ----------------------- | -----------------: |
| Result chips (20px)     |              +24px |
| Pitch-type buttons      |              +24px |
| Stats / Change          |    +16px (per row) |
| Undo                    |              +19px |
| Toolbar chips (21–23px) |              +21px |

Only the first fits. Two funding sources were tested on the running app and **both were rejected on
measurement**:

- **Pitcher/batter cards side by side on a phone** — frees 32px (68px → 36px), but at 390px the
  Stats and Change buttons take their share and the pitcher's name truncates to **"G.."**. A charter
  who cannot read who is pitching is a worse outcome than a short button. Reverted; `PlayersRow`
  keeps its phone breakpoint, now with a comment explaining why the 32px is not available.
- **Raising everything and accepting the overflow** — pushes the result row to y 707 against a 664px
  viewport, i.e. back below the fold. That throws away step 3 entirely.

The plan anticipated this: M3's funding was supposed to come from "merging the pitcher/batter rows
and the count bar into a single status line" (68 + 28 = 96px → one 44px line, ≈ −52px). That is a
redesign of how pitcher and batter are displayed and changed — a product decision about where the
Stats/Change affordances live — not a styling change, so it was not made unilaterally here.

## What shipped

### packages/web

- `src/pages/LiveGame/styles.ts` — new `touchTarget` style object (44px min height **and** width,
  inline-flex centering) with a comment listing the controls still awaiting it.
- `src/pages/LiveGame/styles.ts` — `ResultButton` spreads `touchTarget`.
- `src/pages/LiveGame/styles.ts` — `PlayersRow` comment documenting why the side-by-side phone
  layout was tried and reverted.
- `package.json` — 1.41.0 → 1.42.0.

### packages/shared / packages/api / packages/mobile

- None.

## Verification

Measured at 390×664 on the running app, pitcher selected and an at-bat started.

- **All six result chips are now ≥44×44**, up from 20px tall: `Ball` 44×44 (was 25×20),
  `Called Strike` 61×44, `Swinging Strike` 74×44, `Foul` / `HBP` / `In Play` 44×44.
- **Still one row** — no wrap at 390px.
- **Pitch loop still fits:** document 666px against a 664px viewport; result-row bottom at **y 642**,
  fully on screen. Pitcher name renders in full, not truncated.
- **Desktop unaffected structurally** at 1280px: result row still one line, page does not scroll.
- `npx tsc --noEmit` clean; `npx eslint src/ --ext .ts,.tsx` clean; prettier run.

### Known regression

After a pitch is logged the Undo row appears and the document grows to 700px, putting Undo's bottom
edge at **y 676 — about 12px below the fold**, where before this change it was visible at 651. The
per-pitch loop (zone, pitch types, results) stays fully on screen; Undo now needs a short scroll.
Undo is not in the per-pitch tap path, so this was accepted rather than reverting the chips, but it
is a real step backwards for that one control and goes away with the status-line redesign.

## Out of scope (deferred)

- **The rest of M3** — pitch-type buttons, Stats/Change, Undo, and the toolbar chips are all still
  20–23px. Blocked on the status-line redesign above, which frees ≈52px.
- **The toolbar chips specifically** need the overflow menu the plan originally proposed, not the
  horizontal scroll strip step 3 substituted: a scroll strip keeps the chips at chip height, whereas
  a menu would let them be 44px rows inside a popup while the bar stays one compact line.
- **Strike-zone cell width** (32px, under the floor). Widening the 3×3 box inside the 300×300 viewBox
  changes `toSvgCoords` and the stored-coordinate mapping, which collides head-on with the pending
  RHH command-grade mirroring fix. Deliberately not touched until that lands.
- `100dvh` / safe-area (Tier 2) — the 664px figure is still a Chromium model, not a real device.
