// Time-window merge between a video session and charted pitches.
//
// All times are server epoch milliseconds. The phone corrects its own clock by
// the offset measured at session start, so clip windows and pitch timestamps
// share one timeline.
//
// Merged (game) mode: the charting flow brackets each pitch. A pitch call is
// sent before the pitch (pitch_calls.created_at) and the result is logged
// after the catch (pitches.created_at). The ball is in the air somewhere in
// between, so that window is the clip — padded, capped, and never reaching
// back into the previous pitch.

export const CHART_PRE_CALL_MS = 1_000; // start this long before the call is sent
export const CHART_POST_RESULT_MS = 1_000; // keep this long after the result is logged
export const CHART_DEFAULT_LOOKBACK_MS = 10_000; // no call sent: look back this far from the result
export const CHART_MAX_WINDOW_MS = 20_000; // longer windows fall back to the lookback
export const CHART_MIN_GAP_MS = 500; // gap kept after the previous pitch's result
export const MIN_CLIP_MS = 2_000;

export interface ChartedPitchTiming {
    pitch_id: string;
    pitcher_id: string | null;
    logged_at_ms: number;
    call_sent_at_ms: number | null;
}

export interface ChartedWindow {
    pitch_id: string;
    pitcher_id: string | null;
    start_ms: number;
    end_ms: number;
}

export interface TimeSpan {
    start_ms: number;
    end_ms: number;
}

export function computeChartedWindows(pitches: ChartedPitchTiming[], recording: TimeSpan): ChartedWindow[] {
    const sorted = [...pitches].sort((a, b) => a.logged_at_ms - b.logged_at_ms);
    const windows: ChartedWindow[] = [];
    let prevLoggedAt = -Infinity;

    for (const p of sorted) {
        const floor = prevLoggedAt + CHART_MIN_GAP_MS;
        prevLoggedAt = p.logged_at_ms;

        const callStart =
            p.call_sent_at_ms != null && p.call_sent_at_ms <= p.logged_at_ms ? p.call_sent_at_ms - CHART_PRE_CALL_MS : null;
        let start = callStart ?? p.logged_at_ms - CHART_DEFAULT_LOOKBACK_MS;
        if (p.logged_at_ms - start > CHART_MAX_WINDOW_MS) {
            start = p.logged_at_ms - CHART_DEFAULT_LOOKBACK_MS;
        }
        start = Math.max(start, floor, recording.start_ms);
        const end = Math.min(p.logged_at_ms + CHART_POST_RESULT_MS, recording.end_ms);

        if (end - start < MIN_CLIP_MS) continue;
        windows.push({ pitch_id: p.pitch_id, pitcher_id: p.pitcher_id, start_ms: start, end_ms: end });
    }
    return windows;
}

// Bullpen mode: clips come from the video (detected or marked). If someone
// also charted the bullpen, a charted pitch is logged shortly after the catch,
// so the match is the earliest unclaimed pitch logged inside the clip or up to
// BULLPEN_LOG_GRACE_MS after it — but before the next clip starts.
export const BULLPEN_LOG_GRACE_MS = 15_000;

export interface LoggedPitch {
    id: string;
    logged_at_ms: number;
}

export function matchBullpenPitch(clip: TimeSpan, nextClipStartMs: number | null, unclaimed: LoggedPitch[]): string | null {
    const upper = Math.min(clip.end_ms + BULLPEN_LOG_GRACE_MS, nextClipStartMs ?? Infinity);
    const candidates = unclaimed
        .filter((p) => p.logged_at_ms >= clip.start_ms && p.logged_at_ms <= upper)
        .sort((a, b) => a.logged_at_ms - b.logged_at_ms);
    return candidates[0]?.id ?? null;
}

// Validates a client-supplied cut against the session's recording span.
export const MAX_CUT_MS = 30_000;
export const CUT_SPAN_TOLERANCE_MS = 2_000;

export function isValidCut(cut: TimeSpan, recording: TimeSpan): boolean {
    const len = cut.end_ms - cut.start_ms;
    return (
        Number.isFinite(cut.start_ms) &&
        Number.isFinite(cut.end_ms) &&
        len >= 1_000 &&
        len <= MAX_CUT_MS &&
        cut.start_ms >= recording.start_ms - CUT_SPAN_TOLERANCE_MS &&
        cut.end_ms <= recording.end_ms + CUT_SPAN_TOLERANCE_MS
    );
}
