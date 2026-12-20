# PitchGun — Standalone iPhone Video Velocity App

- **Date saved:** 2026-10-04
- **Status:** Draft — forward design, no code written
- **Type:** New standalone iOS app (not a `packages/mobile` feature)
- **Upstream:** [video-analysis-camera-setup](video-analysis-camera-setup.md) (camera angles, fps table, lessons from the failed behind-plate tracking)
- **Downstream integration:** [2026-06-01-velocity-sender](2026-06-01-velocity-sender.md) (the `velocity_call` wire format this app will speak)

---

## Context

Coaches want a velocity number without buying a radar gun. Three prior attempts are on the record:

1. **Audio glove-pop model** (`packages/pitch-analyzer`, shipped and in use). Estimates velocity from a weighted z-score of four audio features against a 122-pitch calibration database. Ranks pitches well; absolute accuracy is anchored to **assumed** baselines (FB 79 / CU 65 / CH 72 mph) with zero radar readings behind them.
2. **Stalker Pro 3s BLE** (parked). Direct-BLE velocity confirmed on hardware, spin format decoded, but it requires owning a $500+ gun.
3. **Velocity Sender** (backend shipped `9a3023c`). A second human with a gun taps a number into a web page; it broadcasts to the charter over `velocity_call`. The human is the sensor.

This plan replaces the human-with-a-gun in #3 with **a phone on a tripod**. It is a _new_ measurement, not a refinement of the audio model — the audio model stays as an independent cross-check.

### What does NOT exist yet (do not assume otherwise)

`packages/pitch-analyzer/src/video.ts` sounds like ball tracking. It is not. It computes **zone motion energy** over three fixed image regions and feeds a k-NN _pitch type_ classifier. It never locates the ball, never builds a track, and contributes nothing to velocity. There is no trajectory code in this repo.

### The constraint that killed the last attempt

From the 2026-03-06 doc, behind-the-plate footage is unusable for tracking: the ball moves along the camera's Z-axis (near-zero pixel displacement), it is 5–10 px, and backstop netting fills the frame with false motion. **Side angle is not a preference, it is the requirement.** This spec assumes it and builds the setup flow around enforcing it.

---

## Decisions locked for this round

| Question     | Decision                                                       |
| ------------ | -------------------------------------------------------------- |
| Surface      | **Standalone iPhone app.** Not a screen in `packages/mobile`.  |
| Timing       | **Real-time, on device**, number visible ~1 s after the pitch. |
| Ground truth | **Geometry only.** No radar gun available for calibration.     |
| Backend      | **Reuse `velocity_call`.** No new API surface in v1.           |

---

## Plan (Decisions)

### D1 — Native Swift, not React Native

The hot path needs three things React Native is bad at: selecting a 240 fps `AVCaptureDevice.Format`, running a per-frame GPU kernel on `CMSampleBuffer`s without a bridge hop, and trusting hardware presentation timestamps. A `react-native-vision-camera` frame processor can be made to work, but this repo already carries a list of Expo modules that crash on iOS 26.2 beta (`expo-haptics`, `expo-secure-store`, `expo-sqlite`, `expo-network`) and runs with the New Architecture disabled for the same reason. Betting a 240 Hz pipeline on that stack is a festivus grievance waiting to happen.

**Decision:** Swift + SwiftUI + AVFoundation + Metal. The app owns only capture, tracking, and a 6-char pairing code. Everything else (teams, games, pitchers, charting) stays in PitchChart and is reached over HTTP.

**Repo placement:** `packages/radar-ios/` — an Xcode project inside the monorepo, excluded from the root `tsc`/ESLint sweeps and from `/check`. It is not an npm workspace.

### D2 — Measure along a calibrated 1-D projective axis, not with a naive px/ft constant

The pitch travels (very nearly) in a vertical plane containing the rubber→plate line. The image of a 3-D line is a line, and the map from arc-length `s` along that 3-D line to image coordinate `u` along its image is a **1-D projective transformation**:

```
u(s) = (a·s + b) / (c·s + 1)
```

Three correspondences determine it. A plain linear `px/ft` constant is wrong at the ends: with the camera 60 ft off the midpoint, depth runs 60 ft at mid to 67.2 ft at the endpoints — a **12 % scale swing end-to-end**, which is ~10 mph. This is the single most important modelling decision in the spec.

**Calibration inputs (setup wizard, once per camera placement):**

- Tap 1: front edge of the **pitching rubber** → `s = 0 ft`
- Tap 2: front edge of **home plate** → `s = 60.5 ft`
- **Perpendicular camera distance `D`** and camera height `h`:
    - **Preferred:** one ARKit session during setup. LiDAR (Pro models) or plane detection gives `D` and `h` directly. ARKit runs _only_ in the wizard — it cannot coexist with a 240 fps capture session, so the app tears it down before arming.
    - **Fallback:** manual entry (paced off, or "I'm standing on the 1B line ≈ 45 ft").

With `D`, `h` and two tapped endpoints the full 3-D geometry is determined and `u(s)` is solved in closed form — no third tap needed. `D` is therefore the dominant error term, which drives D4.

**Lateral path offset.** The ball is not released from the rubber's center line. A RHP releases ~1.5–2.5 ft toward the 3B side; the true path plane is offset from the calibrated plane, changing depth by up to ~2 ft (~3 %). v1 applies a handedness-based constant offset (user picks LHP/RHP per pitcher) and models the path as a plane parallel to the calibrated one. This is an approximation and it is the largest residual bias in the error budget.

### D3 — Two independent velocity estimators, cross-checked

**(A) Track regression — primary.** Collect `(t_i, s_i)` for every frame the ball is detected, `t_i` from the `CMSampleBuffer` presentation timestamp (hardware clock, never nominal fps). Fit

```
s(t) = s₀ + v₀·t − ½·a·t²
```

A baseball loses roughly 8–10 % of its speed over the flight (≈ 27 ft/s² for a fastball), so the quadratic term is real and must be fit, not averaged away. **Report `v₀` extrapolated to the release point** — that is what a radar gun reports and what coaches expect. Also surface plate-crossing speed and the fitted drag as secondary numbers.

**(B) Motion-blur streak length — cross-check.** At a locked 1/1000 s shutter an 85 mph ball smears into a ~2.7 px streak at 1080p; at the 1/240 s ceiling it is ~11 px. Streak length ÷ exposure time is an independent velocity reading from a _single frame_, with completely different failure modes from (A). Used as a sanity gate: if (A) and (B) disagree by more than ~8 %, flag the pitch low-confidence rather than publishing a number.

**Never average A and B.** They are a disagreement detector, not an ensemble.

### D4 — Validate the scale factor with gravity, since there is no radar

Geometry-only calibration has no external truth — but there is a free one lying around: **`g` = 32.174 ft/s²**.

Drop a ball through the pitch plane in front of the camera and run the exact same pipeline. The recovered acceleration must come back at 32.174 ft/s². Any scale error `k` in `u(s)` shows up directly as a measured `k·g`. This validates the whole chain — scale, timestamps, tracker, regression — end to end, with a baseball and no equipment.

**This is the spec's answer to "no radar."** It ships as a built-in **Calibration Check** screen: "Drop a ball past the camera" → "Measured 31.8 ft/s² (−1.2 %) · scale good."

A second, weaker cross-check: run the same game's audio through `packages/pitch-analyzer` and compare the **Spearman rank correlation** of the two velocity series. The audio model is trustworthy for ordering even though its absolute baselines are assumed; strong rank agreement with bad absolute agreement means the video scale is off by a constant, which is diagnostic.

### D5 — Publish over the existing `velocity_call` pipe

The Velocity Sender backend already shipped exactly the socket this app needs, and it does not care whether a human or a camera produced the number:

- `POST /bt-api/velocity-calls/games/:gameId/codes` — charter mints a 6-char code (auth-gated)
- `GET  /bt-api/velocity-calls/codes/:code` — the app verifies the code is alive
- `POST /bt-api/velocity-calls/send` — `{ code, velocity, sender_label }` → `pg_notify` → charter's form

PitchGun pairs by entering (or scanning) the code, then posts each measurement with `sender_label: "PitchGun"`. **Zero backend changes in v1.** It also means the mobile-side `velocity_call` handler from the Velocity Sender plan (still unbuilt) is now a shared dependency of both features — build it once.

Note the trade-off that plan already flagged and the Chairman accepted: the 6-char code is the only credential on `/send`, and rate limiting was explicitly deferred. Unchanged here.

---

## Capture configuration

| Setting               | Value                                                  | Why                                                                                                                                                             |
| --------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format                | **1920×1080 @ 240 fps**                                | 4K caps at 120 fps. At 240 fps a fastball yields ~100 detections across the flight; 1080p still gives a ~5 px ball at 60 ft. Frame count beats resolution here. |
| Shutter               | **Locked 1/1000 s** (1/2000 in bright sun)             | Shortens the streak to ~3 px so the centroid is meaningful. Requires daylight; the app refuses to arm below a measured light threshold.                         |
| Focus / Exposure / WB | **All locked** before arming                           | AE hunting or AF breathing destroys background subtraction. Non-negotiable.                                                                                     |
| Lens                  | **1× main**                                            | Telephoto gains pixels but cannot cover the ~70 ft of required field of view.                                                                                   |
| Mount                 | **Tripod or fence clamp, required**                    | Background subtraction assumes a static camera. The app detects handheld motion and refuses to arm.                                                             |
| Position              | Perpendicular to the pitch line, 40–60 ft, slightly up | Straight from the 2026-03-06 camera plan.                                                                                                                       |

**Thermals.** 240 fps capture plus a Metal kernel for a two-hour game will throttle. The app watches `ProcessInfo.thermalState` and steps down to 120 fps at `.serious`, surfacing a visible "reduced precision" banner rather than silently degrading the numbers.

---

## Detection pipeline (per frame, ~4 ms budget at 240 fps)

Runs as a Metal compute kernel on the GPU; only the blob list crosses to the CPU.

1. **ROI mask** — a corridor around the projected 3-D pitch line, dilated ~4 ft vertically to allow for drop and for high/low pitches. Everything outside is discarded before any other work. This is what kills the fielders, the dugout, and the crowd.
2. **Background subtraction** — running median over a rolling reference, valid only because the camera is locked down.
3. **Threshold + connected components** — on the GPU, reduced to a compact candidate list.
4. **Candidate filtering** — expected blob area from the geometry at that `s`, streak orientation aligned with the pitch direction, brightness consistent with a white ball.
5. **Association** — constant-velocity Kalman filter, nearest-neighbour gating. The ball is the one candidate moving monotonically in one direction at a plausible image-space speed.
6. **Trigger / accept** — a track is a pitch only if it starts in the release region, ends in the plate region, spans ≥ 25 detections, and implies 40–105 mph. Everything else is thrown away silently.

Apple's `Vision` trackers are not used: a 5 px streak is below what `VNTrackObjectRequest` is built for.

---

## Error budget (honest)

| Source                                             | Magnitude at 85 mph      |
| -------------------------------------------------- | ------------------------ |
| Camera distance `D` off by 2 ft at 60 ft           | **~2.8 mph** — dominant  |
| Lateral release offset (handedness model residual) | ~1.5 mph                 |
| Calibration tap precision (±5 px on ~1300 px)      | ~0.3 mph                 |
| Centroid noise, averaged over ~60+ detections      | < 0.5 mph                |
| Timestamp jitter (hardware PTS)                    | negligible               |
| Non-perpendicular camera (yaw not modelled in v1)  | up to 2 mph if > 10° off |

**Realistic claim: ±2–3 mph with a careful setup.** The 2026-03-06 doc's "±1–2 mph at 240 fps" is optimistic for geometry-only measurement; that figure is reachable with a radar cross-check, not without one. The app should display an uncertainty band, never a bare number — and it should say _why_ it is wide (e.g. "distance entered manually").

---

## Phasing — do not skip Phase 0

### Phase 0 — Prove the math on recorded frames (no app)

Add a `track-ball` command to `packages/pitch-analyzer` that takes a side-angle clip, the two calibration points, and `D`, and prints a velocity. Validate with the gravity drop test on a phone-recorded clip.

**Blocker:** there is no side-angle footage in this repo. `videos/` holds one spreadsheet. The first task is to go shoot a session per the 2026-03-06 camera plan — 240 fps, tripod, down the line — plus one ball-drop clip. **Do not open Xcode until a desktop script recovers 32.174 ft/s² from the drop clip.**

### Phase 1 — Capture + calibration app

Tripod-locked 240 fps session, ARKit setup wizard, the two taps, the Calibration Check (drop test) screen, clip recording. No velocity yet. Goal: confirm the ball is actually visible and separable in live frames on real fields.

### Phase 2 — Offline detection in-app

Run the Phase 0 pipeline over a just-recorded clip in a few seconds and show the number. Decouples "is the tracker right" from "is it fast enough."

### Phase 3 — Real-time

Port the pipeline into the Metal frame processor on the live capture path. Big-number readout ~1 s after the pop. This is the first point at which the app replaces a radar gun.

### Phase 4 — PitchChart integration

Pairing-code entry + QR scan, `POST /bt-api/velocity-calls/send` per measurement, session history. Requires the `velocity_call` charter-side handler from the Velocity Sender plan, which is still unbuilt.

---

## Open questions

1. **Yaw correction.** v1 assumes the camera is perpendicular. Worth adding a third calibration tap (a point of known position off the pitch line, e.g. 1B) to solve for yaw, or is "aim it straight" good enough? Lean: ship v1 without, measure how often users are > 10° off.
2. **Does the drop test survive a real field?** It assumes the ball falls in the pitch plane. Needs a repeatable physical protocol (drop from the fence line? a marked spot?) or the validation is self-deceiving.
3. **Device floor.** LiDAR-based `D` is Pro-only. Is manual distance entry an acceptable experience on non-Pro phones, given it is the dominant error term?
4. **Who owns the pitcher identity?** PitchGun posts a bare velocity to a code. Pitcher, count, and pitch type all come from the charter's side. Is that enough, or does the app need its own session model?
5. **Monetization / distribution.** Separate App Store listing, or a second target under the PitchChart account?

---

## Out of scope (deferred — do not re-litigate)

- **Spin rate.** 240 fps gives ~6.5 frames per rotation at 2200 RPM — theoretically enough, practically not with a 5 px ball. Revisit only with a telephoto rig.
- **Movement / break profile.** Needs the same tracking plus a second axis; a natural Phase 5 once the tracker is trusted.
- **Android.** iPhone-only. The capture-format and Metal work does not port.
- **Replacing the audio model.** `packages/pitch-analyzer` stays as an independent estimator and cross-check, not a migration target.
- **Behind-the-plate tracking.** Settled in the negative on 2026-03-06. It's not you, it's the Z-axis.
- **Merging this into `packages/mobile`.** Explicitly rejected in D1.
- **Rate limiting `/bt-api/velocity-calls/send`.** Already deferred by the Velocity Sender plan; this app does not change that calculus.
