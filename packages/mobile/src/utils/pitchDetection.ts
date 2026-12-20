import type { ClipCut, NormalizedPoint, PlateCalibration } from '@pitch-tracker/shared';

// Video Mode Phase 1 pitch detection (no ML).
//
// Timing-first: in merged mode the charting flow brackets each pitch on the
// server; in bullpen mode the operator's "Mark pitch" taps are the primary
// signal. Motion detection is the fallback that SUGGESTS cuts for review: a
// pitch is a short, sharp burst of change inside the mound-to-plate corridor.
// Static backstop netting changes little frame to frame, so it raises the
// baseline only slightly; the rolling-median baseline + MAD threshold absorbs it.

export const CLIP_PRE_MS = 2_500; // before the detected/marked moment (windup + release)
export const CLIP_POST_MS = 1_500; // after it (catch)
export const MERGE_WITHIN_MS = 3_000; // a mark and a detection this close are one pitch
export const MIN_PITCH_GAP_MS = 6_000; // two pitches are never closer than this

export interface DetectionOptions {
    baselineWindowMs?: number;
    thresholdMads?: number;
    minPeakRatio?: number;
}

function median(sorted: number[]): number {
    if (sorted.length === 0) return 0;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Peak times (ms from recording start) where corridor motion spikes well above
 * its rolling baseline. Peaks closer than MIN_PITCH_GAP_MS keep the stronger one.
 */
export function detectPitchPeaks(timesMs: number[], values: number[], opts: DetectionOptions = {}): number[] {
    const n = Math.min(timesMs.length, values.length);
    if (n < 10) return [];
    const windowMs = opts.baselineWindowMs ?? 10_000;
    const k = opts.thresholdMads ?? 6;
    const minRatio = opts.minPeakRatio ?? 2;

    // Downsample the baseline computation: one baseline per ~250 ms bucket.
    const bucketMs = 250;
    const t0 = timesMs[0];
    const buckets: number[][] = [];
    for (let i = 0; i < n; i++) {
        const b = Math.floor((timesMs[i] - t0) / bucketMs);
        (buckets[b] ??= []).push(values[i]);
    }
    const bucketMedian = buckets.map((vals) => median([...(vals ?? [])].sort((a, b) => a - b)));
    const half = Math.ceil(windowMs / bucketMs / 2);

    const baselineAt = (b: number) => {
        const slice = bucketMedian.slice(Math.max(0, b - half), b + half + 1).filter((v) => Number.isFinite(v));
        const sorted = [...slice].sort((a, c) => a - c);
        const med = median(sorted);
        const mad = median(sorted.map((v) => Math.abs(v - med)).sort((a, c) => a - c));
        return { med, mad };
    };

    const candidates: { t: number; v: number }[] = [];
    const cache = new Map<number, { med: number; mad: number }>();
    for (let i = 1; i < n - 1; i++) {
        const v = values[i];
        if (v < values[i - 1] || v < values[i + 1]) continue; // local max only
        const b = Math.floor((timesMs[i] - t0) / bucketMs);
        let base = cache.get(b);
        if (!base) {
            base = baselineAt(b);
            cache.set(b, base);
        }
        const floor = base.med + k * Math.max(base.mad, 0.5);
        if (v > floor && v > base.med * minRatio) candidates.push({ t: timesMs[i], v });
    }

    // Non-maximum suppression across MIN_PITCH_GAP_MS.
    const kept: { t: number; v: number }[] = [];
    for (const c of candidates.sort((a, b) => b.v - a.v)) {
        if (kept.every((k2) => Math.abs(k2.t - c.t) >= MIN_PITCH_GAP_MS)) kept.push(c);
    }
    return kept.map((c) => c.t).sort((a, b) => a - b);
}

export interface PitchMoment {
    atMs: number; // ms from recording start
    source: 'marked' | 'detected';
}

/** Marks win over detections within MERGE_WITHIN_MS; output sorted by time. */
export function mergeMarksAndDetections(marksMs: number[], detectedMs: number[]): PitchMoment[] {
    const moments: PitchMoment[] = marksMs.map((atMs) => ({ atMs, source: 'marked' as const }));
    for (const d of detectedMs) {
        if (!marksMs.some((m) => Math.abs(m - d) <= MERGE_WITHIN_MS)) moments.push({ atMs: d, source: 'detected' });
    }
    return moments.sort((a, b) => a.atMs - b.atMs);
}

/**
 * Converts recording-relative moments into server-time cuts, clamped to the
 * recording and never overlapping the previous cut.
 */
export function momentsToCuts(moments: PitchMoment[], recordingStartServerMs: number, recordingDurationMs: number): ClipCut[] {
    const cuts: ClipCut[] = [];
    let prevEnd = 0;
    for (const m of moments) {
        const start = Math.max(0, m.atMs - CLIP_PRE_MS, prevEnd);
        const end = Math.min(recordingDurationMs, m.atMs + CLIP_POST_MS);
        if (end - start < 1_000) continue;
        cuts.push({
            start_ms: Math.round(recordingStartServerMs + start),
            end_ms: Math.round(recordingStartServerMs + end),
            source: m.source,
        });
        prevEnd = end;
    }
    return cuts;
}

/**
 * Mound-to-plate corridor as an axis-aligned ROI (normalized), from the plate
 * corners and the tapped release point, padded so the ball's break stays inside.
 */
export function corridorRoi(cal: Pick<PlateCalibration, 'plate_corners' | 'release_point'>, pad = 0.04) {
    const pts: NormalizedPoint[] = [...cal.plate_corners, cal.release_point];
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const x0 = clamp(Math.min(...xs) - pad);
    const x1 = clamp(Math.max(...xs) + pad);
    const y0 = clamp(Math.min(...ys) - pad);
    const y1 = clamp(Math.max(...ys) + pad);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Clock offset from the start handshake: add to a local time to get server time. */
export function clockOffsetMs(localBeforeMs: number, localAfterMs: number, serverMs: number): number {
    return serverMs - (localBeforeMs + localAfterMs) / 2;
}
