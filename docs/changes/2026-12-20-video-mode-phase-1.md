# Video Mode — Phase 1 (record, cut, upload, merge, replay, consent)

- **Date:** 2026-12-20
- **Type:** feat
- **Commit:** `02cd068`
- **Versions:** api 1.29.0 → 1.30.0 (→ 1.31.0 in the deploy follow-up) · web 1.42.0 → 1.43.0 · mobile 2.58.0 → 2.59.0 (app.json 1.106.0 → 1.107.0) · shared not bumped (pinned at 1.0.0)
- **Upstream plan:** "PitchChart Video Mode — implementation plan" (Claude Doc), Phase 1

## Context

Coaches wanted to watch each pitch again, not just see its dot on the zone. Phase 1 of Video Mode gives a dedicated phone behind the plate that records a session. The app cuts one short clip per pitch, uploads the clips on Wi-Fi, attaches each clip to its charted pitch record and replays it in the review screens. Recording minors needs a parent's consent first, so a consent gate and a retention setting ship with it.

## Plan (Decisions)

- **Camera angle: behind the plate, timing first.** The approved 2026-03-06 tracking study found that the backstop netting defeats ball tracking from behind the plate. So Phase 1 does not try to track the ball. Clips are cut by _time_:
    - **Merged mode** (a game being charted on another device): each clip is the charting window, from call sent to result logged, mapped onto the recording with a clock-sync handshake.
    - **Bullpen mode:** "Mark pitch" taps during recording, plus motion detection in the pitch corridor as a fallback that only _suggests_ cuts. The user reviews the suggestions before cutting.
- **Capture stack: `react-native-vision-camera` v4.7.3.** v5 needs Nitro and therefore the New Architecture, which stays off because of the iOS 26.2 beta crash. Frame processors are off. Trimming, the motion profile, the focus/exposure lock and the Wi-Fi check live in a small local Expo module (`modules/video-clip-tools`).
- **Merge targets: bullpen and game tables.** `pitch_clips` has nullable FKs to `pitches` (merged) and `bullpen_pitches` (bullpen), each unique. No columns were added to the pitch tables.
- **Storage: Cloudflare R2**, behind a `ClipStorage` interface with an R2 driver (S3 SDK, presigned PUT/GET) and a local-disk driver for dev. The phone uploads straight to the bucket, so the API never proxies video bytes. The local driver refuses to run in production.
- **Postgres stays where it is.** The Supabase move was weighed and rejected; only blobs go to R2.
- **Deviations from the plan doc:**
    - Table names are plural (`video_sessions`, `pitch_clips`) to match the schema convention.
    - Clip statuses gained `pending` and `purged`.
    - Consent and settings got their own tables (`video_consents`, `video_settings`).
    - Audio is off: no microphone permission, so no bench talk is captured.

## What shipped

### shared

- `src/index.ts`:
    - Added a "Video Mode Types (Phase 1)" section: `VideoSessionMode`/`Status`, `PitchClipStatus`/`Source`, `PlateCalibration`, `VideoSession`, `PitchClip`, `ClipCut`, the create/stop/cuts/upload/complete/playback request and response types, `VideoConsent`(+`Relationship`), `VideoSettings` and `VideoErrorCode`.
    - Added `pitch_id?` to `BatterAtBatPitch` so the breakdown can look up clips.

### api

- **Migration `051_video_mode.sql`** creates four tables:
    - `video_consents`: one active consent per player.
    - `video_settings`: per-team `retention_days`.
    - `video_sessions`: mode checks; bullpen requires `bullpen_session_id`, merged requires `game_id`; recording ms as BIGINT; `calibration` JSONB.
    - `pitch_clips`: unique partial indexes on `pitch_id` and `bullpen_pitch_id`.

    It also grants to `bvolante_pitch_tracker`.

- **Storage** (`services/videoStorage/{index,r2Driver,localDriver}.ts`):
    - The `ClipStorage` interface and the R2 driver.
    - The local driver signs URLs with an HMAC and guards against path traversal.
    - Keys look like `teams/{team}/sessions/{session}/{clip}.mp4`.
- **`config/env.ts`** has a `video` block for the driver, the R2 credentials and bucket, the local dir and the URL TTLs.
- **`utils/videoMerge.ts`** is pure merge logic:
    - `computeChartedWindows` builds each window from call sent (or logged −10s) to logged +1s, floored at the previous pitch, clamped to the recording, and drops windows under 2s.
    - `matchBullpenPitch` and `isValidCut` handle bullpen matching and cut validation.
- **`services/video.service.ts`** is the core service:
    - **Access and consent:** team access must be owner or member (org-view is rejected); consent CRUD with attestation; retention settings.
    - **Sessions:** create with `server_time_ms` for clock sync, calibration, stop and cancel.
    - **Cuts:** merged cuts are computed server-side from the charted pitches (consented pitchers only); bullpen cuts are validated and deduped. Both return presigned upload targets.
    - **Uploads:** `completeUpload` HEAD-checks the object, attaches the clip to a charted bullpen pitch or creates one, and completes the session when no clips are pending.
    - **Clips and cleanup:** list, playback URL, delete, delete a player's video, and the retention purge.
- **API wiring:**
    - `controllers/video.controller.ts` handles the endpoints.
    - `routes/video.routes.ts` is mounted at `/bt-api/video` in `app.ts`. The dev-only `local-blob` route sits before auth.
    - `server.ts` runs `purgeExpiredClips` hourly (unref'd).
- **`performanceSummary.service.ts`:** both batter-breakdown queries now return `pitch_id`.
- **Dependencies:** added `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`.
- **Tests:**
    - `utils/__tests__/videoMerge.test.ts` (10 tests).
    - `__tests__/video.routes.test.ts` (12 tests): 401, the consent 403, org-view 403, fps validation, the merged cut filter, `SESSION_NOT_STOPPED`, `UPLOAD_MISSING`, bullpen pitch creation, charted attach and playback.

### mobile

- **Dependencies and config:** `react-native-vision-camera` ^4.7.3, `expo-file-system`, `expo-keep-awake`. The vision-camera plugin is configured with the mic, frame processors and location off, and Android gets the `CAMERA` permission.
- **`modules/video-clip-tools`**, a local Expo module:
    - **iOS (Swift):** passthrough trim with AVAssetExportSession; a luma motion profile over a region of interest using AVAssetReader; a focus/exposure/white-balance lock; a Wi-Fi check using NWPathMonitor.
    - **Android (Kotlin):** trim with MediaExtractor/MediaMuxer and the Wi-Fi check only.
- **`src/utils/pitchDetection.ts`:**
    - `detectPitchPeaks` uses a rolling median + MAD with non-maximum suppression.
    - Also: `mergeMarksAndDetections`, `momentsToCuts`, `corridorRoi`, `clockOffsetMs`.
    - Tested by `src/utils/__tests__/pitchDetection.test.ts` (7 tests, including 25/25 synthetic pitches with no false positives).
- **State (`src/state/video/`):**
    - `api/videoApi.ts` wraps the endpoints.
    - `clipFiles.ts` stores recordings and clock offsets.
    - `videoSlice.ts` is a persisted upload queue: Wi-Fi gate, URL refresh, `uploadAsync` PUT, complete, delete local, 5 attempts.
    - Registered in `store.ts` and `state/index.ts`. `_layout.tsx` resumes the queue on launch and registers the video screens.
- **Hooks:** `useLandscapeLock` and `useVideoCamera` (240 fps preferred, `fpsOk` ≥120).
- **Components (`src/components/video/`):**
    - `ConsentForm` and `PlateOverlay`.
    - `ClipPlayerModal`: an RN `Modal` so it stacks over the batter-breakdown modal; Replay and ¼ speed.
    - `BullpenClipList`.
- **Screens:**
    - `app/video/new.tsx`: setup and consent gate.
    - `[id]/calibrate.tsx`: 5 plate corners + release point, then the focus/exposure lock and a zone preset.
    - `[id]/record.tsx`: landscape, keep-awake, Mark pitch, stops when the app is backgrounded.
    - `[id]/process.tsx`: merged cuts from the server, or bullpen motion + marks review; then trim and queue.
    - `app/team/[id]/video-privacy.tsx`: retention setting, consent per player, revoke, delete video.
- **Entry points:**
    - Video icon in the bullpen live header.
    - "Record Video (this phone)" button on game detail for scheduled and in-progress games.
    - "Video privacy" button on team detail (hidden when read-only).
- **Replay:**
    - Pitch chips in `BatterBreakdownSheet`/`BatterRow`/`PitchChip` get a ▶ and are tappable.
    - "Play clip" on the game replay screen.
    - Clip list on the bullpen summary.

### web (review only; recording is mobile-only)

- `services/videoService.ts`: `listClips`, `getPlayback` and `clipsByPitchId`.
- `components/common/ClipPlayerModal/`: an HTML5 video modal with Replay and ¼ speed (`playbackRate`).
- `components/performanceSummary/BatterBreakdownPanel`: loads the game's clips through a context; cards with a clip become a ▶ button (`ClipCardButton` style).
- `pages/Replay/Replay.tsx`: "▶ Play clip" for the current pitch (`ClipButton` style).
- `components/pitcher/BullpenClipList/`: clip list inside `BullpenLogDetail`; exported from the pitcher barrel.

## Verification

### Setup

1. Run migration `051_video_mode.sql` (local and prod).
2. Choose a storage driver:
    - **Dev:** leave `VIDEO_STORAGE_DRIVER` unset (local disk under `packages/api/video-store/`, which is gitignored).
    - **Prod:** set `VIDEO_STORAGE_DRIVER=r2`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`.
3. Create the R2 bucket with a scoped API token (object read/write on that bucket only).
4. For web playback, add a bucket CORS rule allowing `GET` from the web origin.
5. **Mobile needs a new dev build** (`npx expo prebuild` + native build), because vision-camera and the local module are native code. Expo Go will not work, and the setup screen shows a banner when the module is missing.

### Automated (passing)

- api: `npx tsc --noEmit` ✔ · jest 48 suites / 663 tests ✔
- web: `npx tsc --noEmit` ✔ · ESLint ✔
- mobile: `npx tsc --noEmit` ✔ · jest 6 suites / 44 tests ✔

### On device (not yet run; these close the acceptance checklist)

1. **Bullpen:**
    1. Bullpen live → video icon → record consent → calibrate (tap 5 corners + release point; chip shows "Focus locked").
    2. Record 20+ pitches, tapping Mark on about half.
    3. Stop and check that review suggests a cut for ≥95% of pitches (the **95% criterion**).
    4. Cut, then check that uploads wait until Wi-Fi.
    5. Open the bullpen summary and play clips.
2. **Merged:**
    1. Chart a game on device A. On device B, open game detail → Record Video.
    2. Record an inning, stop, then Save clips.
    3. Check the clips attach to the right pitches in the batter breakdown (mobile + web) and on the Replay page.
3. **fps:** confirm the REC chip reads ≥120 fps on the target phone.
4. **Consent:**
    1. Starting without consent must be blocked.
    2. Revoke, then confirm new recording is blocked.
    3. Delete video, then confirm the clips are gone from R2.
    4. Set retention to 30 days and confirm the hourly purge marks old clips `purged`.

## Follow-up: prod crash on deploy (api 1.30.0 → 1.31.0)

**What happened.** The first deploy of `a5160dd` crashed the production API at startup: `Cannot find module '@aws-sdk/client-s3'`. The deploy workflow's SSH step runs `npm ci --omit=dev` on the server, but a plain SSH shell on the cPanel host has no `node` or `npm` on PATH, so the install failed with "npm: command not found". The script didn't stop on errors, so the run still reported success. The October deploy logs show the same silent failure; earlier releases only survived because none of them added a package. To restore production, run **Run NPM Install** for the app in cPanel, then restart it.

**What shipped:**

- **api** `services/videoStorage/index.ts`: the R2 driver (and the AWS SDK) is now loaded on first use instead of at startup. A missing SDK now fails only video storage calls; the rest of the API boots.
- **ci** `.github/workflows/deploy-api.yml` (SSH step):
    - Activates the app's cPanel virtualenv (`~/nodevenv/<app>/<version>/bin/activate`) before installing.
    - Fails the deploy if `npm` is still not found or the install fails.
    - Uses `npm install --omit=dev` instead of `npm ci`, because `node_modules` is a symlink into the virtualenv and `npm ci` deletes `node_modules` first.
    - Touches `tmp/restart.txt` after the install so the app restarts with the new packages.

**Verify:** the next API deploy's "Setup application" step should log "Activating cPanel Node env" and the npm install output, then show the API up.

## Out of scope (deferred)

- Ball tracking, pitch location from video, velocity from video (Phase 2+ in the plan).
- **Android:** no motion detection and no focus/exposure lock (`lockFocusAndExposure` returns false). Bullpen on Android relies on Mark taps.
- **Batter consent:** consent is checked for the **pitcher** only. Merged mode still films batters, including opponents, which is an open privacy question before wider rollout.
- **Uploads** resume only when the app is opened or "Upload now" is tapped; there is no OS background task.
- **Clips with no charted pitch:** video creates a bullpen pitch (`pitch_type 'other'`, no result), and those count toward bullpen pitch totals and strike %.
- **Partial trim failure:** if some trims fail, their clips stay `pending` and the source recording is kept on the phone. There is no retry UI yet.
- **Web:** no consent or privacy UI (mobile only) and no recording.
- Audio capture.
