import {
    CHART_DEFAULT_LOOKBACK_MS,
    CHART_POST_RESULT_MS,
    CHART_PRE_CALL_MS,
    computeChartedWindows,
    isValidCut,
    matchBullpenPitch,
} from '../videoMerge';

const REC = { start_ms: 1_000_000, end_ms: 2_000_000 };

describe('computeChartedWindows', () => {
    it('brackets a pitch from call sent to result logged, padded', () => {
        const [w] = computeChartedWindows(
            [{ pitch_id: 'p1', pitcher_id: 'a', call_sent_at_ms: 1_100_000, logged_at_ms: 1_108_000 }],
            REC
        );
        expect(w).toEqual({
            pitch_id: 'p1',
            pitcher_id: 'a',
            start_ms: 1_100_000 - CHART_PRE_CALL_MS,
            end_ms: 1_108_000 + CHART_POST_RESULT_MS,
        });
    });

    it('falls back to a fixed lookback when no call was sent', () => {
        const [w] = computeChartedWindows(
            [{ pitch_id: 'p1', pitcher_id: null, call_sent_at_ms: null, logged_at_ms: 1_500_000 }],
            REC
        );
        expect(w.start_ms).toBe(1_500_000 - CHART_DEFAULT_LOOKBACK_MS);
    });

    it('falls back to the lookback when the call was sent long before the result', () => {
        const [w] = computeChartedWindows(
            [{ pitch_id: 'p1', pitcher_id: null, call_sent_at_ms: 1_400_000, logged_at_ms: 1_500_000 }],
            REC
        );
        expect(w.start_ms).toBe(1_500_000 - CHART_DEFAULT_LOOKBACK_MS);
    });

    it('never reaches back past the previous pitch result', () => {
        const windows = computeChartedWindows(
            [
                { pitch_id: 'p2', pitcher_id: null, call_sent_at_ms: null, logged_at_ms: 1_204_000 },
                { pitch_id: 'p1', pitcher_id: null, call_sent_at_ms: null, logged_at_ms: 1_200_000 },
            ],
            REC
        );
        expect(windows.map((w) => w.pitch_id)).toEqual(['p1', 'p2']);
        expect(windows[1].start_ms).toBe(1_200_500);
    });

    it('clamps to the recording and drops pitches outside it', () => {
        const windows = computeChartedWindows(
            [
                { pitch_id: 'before', pitcher_id: null, call_sent_at_ms: null, logged_at_ms: 900_000 },
                { pitch_id: 'edge', pitcher_id: null, call_sent_at_ms: null, logged_at_ms: 1_005_000 },
                { pitch_id: 'after', pitcher_id: null, call_sent_at_ms: null, logged_at_ms: 2_100_000 },
            ],
            REC
        );
        expect(windows.map((w) => w.pitch_id)).toEqual(['edge']);
        expect(windows[0].start_ms).toBe(REC.start_ms);
    });

    it('ignores a call timestamp after the result (bad data)', () => {
        const [w] = computeChartedWindows(
            [{ pitch_id: 'p1', pitcher_id: null, call_sent_at_ms: 1_600_000, logged_at_ms: 1_500_000 }],
            REC
        );
        expect(w.start_ms).toBe(1_500_000 - CHART_DEFAULT_LOOKBACK_MS);
    });
});

describe('matchBullpenPitch', () => {
    const clip = { start_ms: 1_000, end_ms: 5_000 };

    it('picks the earliest pitch logged during or shortly after the clip', () => {
        const id = matchBullpenPitch(clip, null, [
            { id: 'late', logged_at_ms: 9_000 },
            { id: 'early', logged_at_ms: 6_000 },
        ]);
        expect(id).toBe('early');
    });

    it('does not match a pitch logged after the next clip starts', () => {
        expect(matchBullpenPitch(clip, 7_000, [{ id: 'next', logged_at_ms: 8_000 }])).toBeNull();
    });

    it('does not match a pitch logged before the clip', () => {
        expect(matchBullpenPitch(clip, null, [{ id: 'old', logged_at_ms: 500 }])).toBeNull();
    });
});

describe('isValidCut', () => {
    it('accepts a normal cut and rejects bad ones', () => {
        expect(isValidCut({ start_ms: 1_100_000, end_ms: 1_104_000 }, REC)).toBe(true);
        expect(isValidCut({ start_ms: 1_100_000, end_ms: 1_100_500 }, REC)).toBe(false); // too short
        expect(isValidCut({ start_ms: 1_100_000, end_ms: 1_200_000 }, REC)).toBe(false); // too long
        expect(isValidCut({ start_ms: 500_000, end_ms: 504_000 }, REC)).toBe(false); // outside
    });
});
