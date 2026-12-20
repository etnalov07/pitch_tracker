import {
    CLIP_POST_MS,
    CLIP_PRE_MS,
    clockOffsetMs,
    corridorRoi,
    detectPitchPeaks,
    mergeMarksAndDetections,
    momentsToCuts,
} from '../pitchDetection';

// Synthetic 120 fps motion profile: netting jitter (noise around 3) with a
// short burst for each pitch.
function synth(durationMs: number, pitchesAtMs: number[], seed = 1) {
    let s = seed;
    const rand = () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
    };
    const times: number[] = [];
    const values: number[] = [];
    for (let t = 0; t < durationMs; t += 1000 / 120) {
        let v = 3 + rand() * 1.5;
        for (const p of pitchesAtMs) {
            const d = Math.abs(t - p);
            if (d < 250) v += 25 * (1 - d / 250);
        }
        times.push(t);
        values.push(v);
    }
    return { times, values };
}

describe('detectPitchPeaks', () => {
    it('finds every pitch in a 25-pitch synthetic bullpen with no false positives', () => {
        const pitches = Array.from({ length: 25 }, (_, i) => 5_000 + i * 20_000);
        const { times, values } = synth(520_000, pitches);
        const peaks = detectPitchPeaks(times, values);
        expect(peaks).toHaveLength(25);
        peaks.forEach((p, i) => expect(Math.abs(p - pitches[i])).toBeLessThan(50));
    });

    it('returns nothing for netting jitter alone', () => {
        const { times, values } = synth(120_000, []);
        expect(detectPitchPeaks(times, values)).toEqual([]);
    });

    it('collapses a double spike into one pitch', () => {
        const { times, values } = synth(60_000, [20_000, 21_500]);
        expect(detectPitchPeaks(times, values)).toHaveLength(1);
    });
});

describe('mergeMarksAndDetections', () => {
    it('prefers marks and keeps detections that no mark covers', () => {
        expect(mergeMarksAndDetections([10_000], [10_800, 40_000])).toEqual([
            { atMs: 10_000, source: 'marked' },
            { atMs: 40_000, source: 'detected' },
        ]);
    });
});

describe('momentsToCuts', () => {
    it('maps to server time, pads, clamps and avoids overlap', () => {
        const cuts = momentsToCuts(
            [
                { atMs: 1_000, source: 'marked' },
                { atMs: 3_000, source: 'detected' },
                { atMs: 59_500, source: 'detected' },
            ],
            1_000_000,
            60_000
        );
        expect(cuts[0]).toEqual({ start_ms: 1_000_000, end_ms: 1_000_000 + 1_000 + CLIP_POST_MS, source: 'marked' });
        expect(cuts[1].start_ms).toBe(cuts[0].end_ms); // no overlap
        expect(cuts[2]).toEqual({ start_ms: 1_000_000 + 59_500 - CLIP_PRE_MS, end_ms: 1_060_000, source: 'detected' });
    });
});

describe('corridorRoi', () => {
    it('bounds plate and release point with padding, clamped to the frame', () => {
        const roi = corridorRoi({
            plate_corners: [
                { x: 0.45, y: 0.8 },
                { x: 0.55, y: 0.8 },
                { x: 0.56, y: 0.75 },
                { x: 0.5, y: 0.72 },
                { x: 0.44, y: 0.75 },
            ],
            release_point: { x: 0.5, y: 0.3 },
        });
        expect(roi.x).toBeCloseTo(0.4);
        expect(roi.y).toBeCloseTo(0.26);
        expect(roi.x + roi.width).toBeCloseTo(0.6);
        expect(roi.y + roi.height).toBeCloseTo(0.84);
    });
});

describe('clockOffsetMs', () => {
    it('uses the midpoint of the round trip', () => {
        expect(clockOffsetMs(1_000, 1_200, 5_000)).toBe(3_900);
    });
});
