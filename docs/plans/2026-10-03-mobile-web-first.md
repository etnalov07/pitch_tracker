# Mobile-Web-First — Platform Decision & Charting Viewport Remediation

- **Date:** 2026-10-03
- **Type:** feat (architecture / `packages/web`, posture change for `packages/mobile`)
- **Status:** Draft — strategy + measured audit; Tier 1 pending approval
- **Owner:** brian.volante@bvolante.com
- **Related:**
    - [live-game-rhythm-flow](2026-08-02-live-game-rhythm-flow.md) — owns the per-pitch tap flow (Approved, Tier 1 pending). **This plan does not re-litigate it.**
    - [offline-support](2026-08-02-offline-support.md) — owns the PWA/service-worker/offline architecture (Draft).
    - [phase2-c-partial-phone-reorder](2026-05-23-phase2-c-partial-phone-reorder.md) — mobile (Expo) thumb-zone reorder; the web analog is the rhythm plan.
    - [ux-audit](2026-05-23-ux-audit.md) — earlier heuristic audit (127 findings).

---

## 1. Context

The ask: **make the browser the primary platform** for PitchChart. The motivation is to drop the
App Store / TestFlight review loop from the release path and design for one runtime instead of two.

The question that prompted this doc was narrower — _how does the app actually render on a phone
browser today?_ — so the first half of this plan is a **measured audit**, not an opinion. Everything
below was taken from the running app, not read off the source.

### Method

- `dev:api` (:5000) + `dev:web` (:3000) against the local `pitch_tracker_test` database with real
  seeded games.
- Chromium, viewport emulation at **375×812** (iPhone SE/13 mini CSS viewport) and **390×664**
  (iPhone 14 Pro _usable_ height in Safari, i.e. after the URL bar and bottom toolbar).
- Screens driven to real state: signed in, charter role joined, pitcher selected, at-bat started,
  pitch type chosen, called target tapped.
- Geometry read via `getBoundingClientRect()` on the live DOM.

> **Local-DB note:** the local database was 18 migrations behind and had to be brought to `049`
> before the app would authenticate. `scripts/setup-local-db.sh` hardcodes a `022–031` migration
> list and aborts at step 4 under `set -e`. That is a separate defect, tracked outside this plan.

---

## 2. Findings

### 2.1 What already works (the good news)

This is **not** a desktop app squeezed onto a phone. The foundation is sound:

- **Mobile-first CSS.** Every breakpoint in `pages/LiveGame/styles.ts` is `min-width`, so the phone
  layout is the base case and larger viewports are the enhancement.
- **No horizontal overflow on the charting screen.** At 375px, `document.documentElement.scrollWidth === 375`.
  Zero elements extend past the viewport edge.
- **The strike zone scales properly.** It renders as a **321×321** SVG with a `0 0 300 300` viewBox —
  the single most important control on the screen is already phone-sized.
- **Login, Dashboard, and New Game (`/games/new`) render cleanly** at phone width with no clipping.
- A PWA `manifest.json` already ships (`display: standalone`, 192/512 icons, theme color), so the
  app is **installable to a home screen** today.

### 2.2 The charting screen does not fit one viewport

This is the finding that matters, because the per-pitch loop _is_ the product.

Measured on the live charting screen at **390×664**:

| Element                                                                                                                                          | Position                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| Chrome above the strike zone (back link, 8 toolbar chips, scoreboard, pitcher row, batter row, count bar, pitch-type row, "Strike Zone" heading) | **369px consumed**                    |
| Strike zone SVG                                                                                                                                  | 369 → 690px (**26px below the fold**) |
| **"Step 3: Result" buttons**                                                                                                                     | **798px — 134px below the fold**      |
| Total document height                                                                                                                            | 857px                                 |

The resulting per-pitch loop on a phone: tap pitch type (top) → tap called zone → tap actual zone →
**scroll down** → tap result → **scroll back up**. Four taps plus a round-trip scroll, every pitch.

Note the interaction with the rhythm plan: its D1 (actual location defaults to the called target)
removes one of those taps, and its D2 (stacked phone layout) addresses the _horizontal_ split
between zone and results. **Neither reclaims the 369px of vertical chrome above the zone** — that is
this plan's addition.

### 2.3 Touch targets are roughly half the platform minimum

Every interactive control on the charting screen measured **20–23px tall**, against Apple HIG's 44pt
and Material's 48dp minimums.

| Control                                         | Measured (w×h) |
| ----------------------------------------------- | -------------- |
| Result chips — `Ball`                           | 25×20          |
| Result chips — `Called Strike`                  | 61×20          |
| Pitch-type buttons (`4-Seam` … `Changeup`)      | 88×20          |
| Toolbar chips (`⇄ Home/Away`, `📋 Scouting`, …) | 62–119 × 21    |
| `Stats` / `Change`                              | 29–41 × 20     |
| `← Back to Dashboard`                           | 367×23         |

21 of 21 interactive controls were under 44px tall. Strike-zone cells fare better but are still
tight: inner zone cells are **32×47**, chase-ring cells **34×37** / **29×42**. The width constraint
comes from the batter silhouette, which occupies roughly a third of the 321px canvas horizontally.

### 2.4 Viewport-unit and safe-area debt

- **`100vh` appears in 20+ files** (every page container uses `minHeight: '100vh'`;
  `LiveGame/styles.ts:32` uses `height: '100vh'`).
- **`env(safe-area-inset-*)` appears in zero files.**

On iOS Safari, `100vh` is the _largest_ viewport (toolbars retracted), so the bottom of every page
sits under the browser chrome until the user scrolls. Installed to the home screen in
`display: standalone` mode — the exact mode this strategy pushes users toward — there is no
URL bar to retract and the bottom of the layout sits under the home indicator permanently. This
compounds §2.2: the measured 134px shortfall is the _optimistic_ number.

### 2.5 Smaller defects found

- **Version badge occludes the result row.** `App.tsx:314-326` renders `v{version}` as
  `position: fixed; bottom: 4; right: 8; zIndex: 9999`. At 375×812 it sits at y≈794 while the result
  row spans 784–804 — it visually covers the `In Play` chip. It does carry
  `pointerEvents: 'none'`, so **taps still land**; this is an occlusion bug, not a dead control.
- **The left panel disappears with no mobile equivalent.** `LeftPanel` (`LiveGame/styles.ts:20`) is
  `display: none` until `lg` (1024px), where it becomes a 350px sticky column. Its content —
  pitcher stats, tendencies — is not relocated on a phone, it is simply absent. There is **no
  JS-side responsive logic anywhere in the package** (`matchMedia` appears only in
  `contexts/ThemeModeContext.tsx` for dark mode), so there is no mechanism today to move panel
  content into a sheet or tab at small widths.
- **Game History clips its rightmost columns.** `pages/GameHistory/styles.ts` uses a real
  `styled.table` with `overflow: hidden` (for the border radius) and six columns — Date, Matchup,
  Score, Location, Status, Actions — measuring ~530px of content with no horizontal-scroll wrapper.
  At phone width the Status and **Actions** columns clip, making row actions unreachable.
- **Responsive coverage is thin outside the live surfaces.** Only **8 files** in all of
  `packages/web/src` contain a media query: `App.css`, `LiveGame`, `BullpenLive`, `Replay`,
  `OpponentDetail`, `ScoutingReport`, `BatterBreakdownPanel`, `OpponentAttackSummary`. Everything
  else relies on flex wrapping — which mostly holds, but produces cramped results (e.g. Dashboard's
  "Recent Games" wraps a matchup onto three lines).
- **Installable, not offline.** `packages/web/src/index.tsx` never registers a service worker (the
  CRA boilerplate was stripped). See [offline-support](2026-08-02-offline-support.md).

### 2.6 The Expo app already solved this problem

The single most useful finding: **`packages/mobile` has a phone layout that `packages/web` does
not**, and it independently implements nearly every fix derived above. This work landed as UX-audit
item C ([phase2-c-partial-phone-reorder](2026-05-23-phase2-c-partial-phone-reorder.md)) and never
crossed to web.

`app/game/[id]/LiveGamePhone.tsx` is a dedicated single-column, thumb-zone-ordered phone layout —
its header comment states the ordering is deliberate (UX-LG-07): results sit below the zone because
tapping a result auto-logs, and Shake sits below results because it's used _between_ pitches, not in
the per-pitch path. Concretely, mobile has:

| Mobile has                                        | Where                                                    | Web equivalent                                                        |
| ------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------- |
| A dedicated phone layout component                | `LiveGamePhone.tsx` (vs `LiveGameTablet.tsx`)            | **None** — one layout, CSS-only                                       |
| `compact` mode that drops the "Strike Zone" title | `StrikeZone.tsx:320` — `{!compact && <Text>…}`           | **None** — `<Title>` always renders (`StrikeZone.tsx:184`)            |
| `compact` mode that drops the legend              | `StrikeZone.tsx:526-527`                                 | **None** — `<Legend>` always renders (`StrikeZone.tsx:379-400`)       |
| `compact` mode that drops the instruction copy    | `StrikeZone.tsx:552-553`                                 | **None** — `<Instructions>` always renders (`StrikeZone.tsx:402-408`) |
| `compact` variant of the pitch-type grid          | `PitchTypeGrid.tsx:59-83`                                | **None**                                                              |
| Result buttons at `minHeight: 42` with `flexWrap` | `ResultButtons` styles:181                               | 20px tall, no wrap                                                    |
| In-play button at `minHeight: 60`                 | `ResultButtons` styles:226                               | —                                                                     |
| A one-tap "actual == target" shortcut             | `ActualEqualsTargetButton` (`LiveGameRenderHelpers.tsx`) | **None** — this is the rhythm plan's D1, already shipped on mobile    |
| Safe-area handling                                | `SafeAreaView`                                           | **None** — zero `env(safe-area-inset-*)`                              |

Measured against the web numbers: mobile's three `compact` omissions (title, legend, instructions)
account for **~85px** of the vertical overrun on web, and the `ActualEqualsTarget` shortcut removes
one of the two mandatory zone taps. The web app is not missing a design — it is missing a port.

---

## 3. Decisions

**M1 — The browser is the primary platform.** New charting UX ships to `packages/web` first and is
designed for a phone viewport as the base case. `packages/mobile` (Expo) stays in the repo and keeps
building, but **stops being a release gate**: no web feature waits on Expo parity, and the
`/parity-check` obligation in `CLAUDE.md` is scoped to features that already exist on both platforms
rather than blocking new web-first work. _(Open question — see §6.)_

**M2 — The charting screen gets a vertical budget: the pitch loop must fit one viewport.** Define
the target as **664px of usable height** (iPhone 14 Pro, Safari chrome visible) and require that
_pitch type, strike zone, and result controls are all simultaneously visible and reachable_ with
zero scrolling. The 369px of chrome above the zone is the budget to attack, not the zone itself.

**M3 — 44px minimum touch target** for every control on in-game surfaces (charting, bullpen live).
Applied via shared button primitives, not per-component one-offs, so it can't regress.

**M4 — `100dvh` + safe-area insets app-wide.** Replace `100vh` with `100dvh` (with a `100vh`
fallback declaration for older engines) and add `env(safe-area-inset-*)` padding to fixed/bottom
elements. This is mechanical but touches 20+ files, so it's its own commit.

**M5 — PWA hardening is sequenced after layout, not before.** Installability already works;
offline does not, and the hard part is the server-authoritative, ID-chained write path documented in
[offline-support](2026-08-02-offline-support.md), not the service worker. Layout fixes are cheap and
immediately felt; offline is a project. Do them in that order.

**M6 — Secondary-screen responsive debt is tracked, not batch-fixed.** Game History's clipped
Actions column is a real bug and ships with Tier 1. The broader "only 8 files have media queries"
number is context, not a work item — screens get fixed as they're measured and found broken.

**M7 — Port the mobile phone layout contract to web rather than redesigning it.** Per §2.6,
`packages/mobile` already has an approved, shipped phone layout for this exact screen. Web adopts
its **contract**, not its code — RN/Paper/`react-native-svg` components cannot be shared with
Emotion/DOM. The contract is four things:

1. A **`compact` prop** on the phone-facing live components (`StrikeZone`, pitch-type grid) that
   suppresses title, legend, and instruction copy.
2. **Single-column, thumb-zone ordering**: pitch type → zone → result, results nearest the thumb,
   between-pitch controls (Shake, Undo) below the per-pitch path.
3. **42–44px minimum** result/pitch-type targets with wrapping, in-play emphasized larger.
4. An **"actual == target" one-tap shortcut** — which is the rhythm plan's D1, already proven on
   mobile.

This also sharply lowers the risk of M1: the layout is not speculative, it has been in users' hands.
Where mobile and web now diverge visually, **mobile is the reference** for the charting screen.

---

## 4. Work breakdown

### Tier 1 — Make the pitch loop fit (blocks the strategy)

#### The vertical budget (measured, 390×664)

Every block on the live charting screen, measured on the running app:

| Block                                      |   Current |                            Target |   Saving |
| ------------------------------------------ | --------: | --------------------------------: | -------: |
| Back link + toolbar chips (2 wrapped rows) |      75px |    44px (one bar + overflow menu) |  **−31** |
| Scoreboard / diamond / outs                |     100px |        44px (compact status line) |  **−56** |
| Pitcher row + Batter row                   |      68px |    — (merged into the line below) |  **−68** |
| Count bar                                  |      28px | 44px (merged status + count line) |  **+16** |
| Pitch-type row (`STEP 1:` label + buttons) |      44px |     52px (44px targets, no label) |   **+8** |
| "Strike Zone" title                        |      17px |                     0 (`compact`) |  **−17** |
| Strike zone SVG                            |     321px |             321px (**untouched**) |        0 |
| Legend                                     |     ~38px |                     0 (`compact`) |  **−38** |
| `Step 2:` instruction copy                 |      14px |                     0 (`compact`) |  **−14** |
| `Step 3: Result` label + chips             |      59px |    100px (two rows of 44px + gap) |  **+41** |
| Inter-block gaps / margins                 |     ~29px |                             ~24px |   **−5** |
| **Total**                                  | **828px** |                        **~664px** | **−164** |

The arithmetic works without shrinking the strike zone, and it _pays for_ raising every touch target
to 44px. Note the three `compact` omissions (−69px combined) are free — mobile already does exactly
this, and nobody has complained that the phone app is missing a legend.

**`packages/web` — port the mobile phone layout (M7)**

- `components/live/StrikeZone/StrikeZone.tsx`, `styles.ts` — add a **`compact` prop** mirroring
  mobile's: suppress `<Title>` (line 184), `<Legend>` (379-400), and `<Instructions>` (402-408).
  This is the highest value-per-line change in the plan.
- `pages/LiveGame/LiveGame.tsx`, `pages/LiveGame/styles.ts` — collapse the chrome above the zone per
  the budget: fold the 8-chip toolbar into an overflow menu, merge pitcher/batter/count into one
  status line, compact the scoreboard block, drop the `STEP 1/2/3` scaffolding copy at phone width.
- Add the **"actual == target" shortcut** — port `ActualEqualsTargetButton` from
  `app/game/[id]/LiveGameRenderHelpers.tsx`. This is [live-game-rhythm-flow](2026-08-02-live-game-rhythm-flow.md)
  **D1**, already shipped on mobile; build it there rather than from scratch.
- Adopt that plan's **D2** (single-column, zone above results) using `LiveGamePhone.tsx`'s ordering as
  the reference, including the deliberate placement of between-pitch controls below the per-pitch path.
- Optional, only if the budget comes up short: reclaim horizontal space inside the 321px canvas by
  shrinking `BatterSilhouette` so inner cells clear 44px wide (currently 32px). Keep the handedness
  indicator — that is what the silhouette actually communicates, and LHH/RHH mirroring must still be
  verified for both labels **and** positions (`CLAUDE.md` pitfall). Mobile keeps the silhouette in
  compact mode, so this is a deviation from the port and should be the last lever pulled.

**`packages/web` — touch targets (M3)**

- Establish a shared minimum-height token/primitive and apply it to result chips, pitch-type
  buttons, toolbar chips, and the `Stats`/`Change` affordances.
- Match mobile's numbers rather than inventing new ones: result chips `minHeight: 42` with
  `flex-wrap`, In Play at `minHeight: 60` (mobile `ResultButtons` styles:181, 226). Round to 44 for
  the web floor since there's no native platform doing the rounding for us.

**`packages/web` — the two small bugs**

- `App.tsx:314-326` — move the version badge out of the thumb zone at small widths (or hide it below
  a breakpoint). Occlusion only; taps already pass through.
- `pages/GameHistory/styles.ts` — wrap `GamesTable` in an `overflow-x: auto` container, or collapse
  to a card layout at phone width, so the Actions column is reachable.

### Tier 2 — Viewport correctness (M4)

- Replace `minHeight: '100vh'` / `height: '100vh'` with `100dvh` across `pages/*/styles.ts`
  (20+ files) plus the inline styles in `pages/Onboarding/OrgCreate.tsx` and
  `pages/Onboarding/PlayerWaiting.tsx` and the template literal in `pages/LiveGame/ViewerDashboard.tsx:317`.
- Add `env(safe-area-inset-bottom)` padding to fixed bottom-anchored elements and
  `env(safe-area-inset-top)` where a sticky header meets the notch.
- Verify in installed/standalone mode, not just in-browser — the failure modes differ.

### Tier 3 — Phone access to the hidden left panel

- Decide the pattern (bottom sheet vs. tab vs. existing `Pitcher`/`Hitter` toolbar chips already
  covering it) and give `LeftPanel` content a phone home. This likely needs the first piece of
  JS-side responsive logic in the package — a `useBreakpoint` hook — since the content must _move_,
  not just restyle.

### Tier 4 — PWA / offline

- Per [offline-support](2026-08-02-offline-support.md). Unchanged by this plan; sequenced last.

### Not in this plan

- `packages/api` — no changes. `packages/shared` — no changes. `packages/mobile` — no code changes;
  M1 changes its _posture_ only.

---

## 5. Verification

1. **Viewport budget (the acceptance test).** At 390×664 with a pitcher selected and an at-bat
   started: pitch type, strike zone, and all result chips are simultaneously visible;
   `document.documentElement.scrollHeight <= window.innerHeight`. Measure with
   `getBoundingClientRect()`, don't eyeball it.
2. **Touch targets.** Every control on the charting screen reports `height >= 44`; strike-zone inner
   cells report `width >= 44`.
3. **Command data intact.** Per the rhythm plan's verification — no second zone tap ⇒
   `target_zone` == derived actual; a second tap ⇒ distinct actual recorded. Shrinking the
   silhouette must not disturb LHH/RHH mirroring: check both labels _and_ positions for both
   handednesses (`CLAUDE.md` pitfall).
4. **Safe area.** Install to a home screen; confirm no content sits under the home indicator and the
   result row is reachable with toolbars visible.
5. **Game History.** Actions column reachable at 375px.
6. **No regression at desktop width.** The `lg` three-column layout is unchanged.
7. `/check` (web TS + ESLint). Prettier on changed files. Bump `packages/web`. Change doc in
   `docs/changes/` on ship.

---

## 6. Open questions

- **What happens to `packages/mobile`?** M1 says "not a release gate" but stops short of
  deprecation. Options: (a) keep at parity for existing native users, (b) freeze it and let the web
  app serve phones, (c) retire it. This affects whether Tier 1's UX gets a parity obligation, and it
  is a product call, not an engineering one. Note the tension with M7: mobile is simultaneously
  being **demoted as a platform** and **promoted as the design reference** for the charting screen.
  That is coherent (port the design, stop shipping the runtime), but it means mobile should not be
  deleted until the port lands and is verified.
- **Does the radar story survive the pivot?** The Stalker BLE service lives in `packages/mobile`
  (`src/utils/stalkerRadar/*`). A browser-first charter reaches velocity through the
  [velocity-sender](2026-06-01-velocity-sender.md) second-device path or post-game import, per the
  rhythm plan's D3. If mobile is frozen (option b/c above), the velocity-sender app is the _reason_
  mobile still exists — that should be an explicit decision.
- **Is 664px the right budget?** Smaller Androids and iPhone SE in Safari land lower. 664 is the
  common-case target; a stretch goal of ~600px would cover nearly everything.

---

## 7. Out of scope (deferred)

- Offline charting architecture — owned by [offline-support](2026-08-02-offline-support.md).
- The per-pitch tap-count redesign — owned by [live-game-rhythm-flow](2026-08-02-live-game-rhythm-flow.md).
- Web Bluetooth radar directly in the browser.
- Any `packages/mobile` code change.
- A broad responsive sweep of the ~30 pages with no media queries; screens are fixed as measured.
- Landscape-orientation charting (not evaluated here).
