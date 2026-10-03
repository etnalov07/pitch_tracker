import { aggregateAccuracy } from '../performanceSummary.service';
import { effectiveBatterSide, toBatterRelativeX } from '../../utils/zoneAccuracy';

/**
 * `pitches.location_x` is stored in SCREEN space (the charting SVG mirrors its
 * columns for a right-handed hitter), while `target_zone` is BATTER-RELATIVE
 * ('0-0' is up-and-in). Grading one against the other without converting scored
 * every RHH pitch that hit its spot as a mirrored miss.
 *
 * These cases pin the conversion down from both ends: a pitch that hit its spot
 * must grade 1.0 for either handedness, and a pitch that actually missed to the
 * opposite side must not.
 */

const base = {
    pitch_type: '4-seam',
    target_location_x: null,
    target_location_y: null,
};

/** What the UI stores when the pitch lands exactly on the called zone. */
function storedScreenX(keyX: number, side: 'R' | 'L'): number {
    return toBatterRelativeX(keyX, side); // self-inverse
}

describe('effectiveBatterSide', () => {
    it('treats anything that is not L or S as right-handed', () => {
        expect(effectiveBatterSide('R')).toBe('R');
        expect(effectiveBatterSide(null)).toBe('R');
        expect(effectiveBatterSide(undefined)).toBe('R');
        expect(effectiveBatterSide('')).toBe('R');
    });

    it('honours left-handed hitters', () => {
        expect(effectiveBatterSide('L')).toBe('L');
    });

    it('bats a switch hitter opposite the pitcher, defaulting to L when unknown', () => {
        expect(effectiveBatterSide('S', 'L')).toBe('R');
        expect(effectiveBatterSide('S', 'R')).toBe('L');
        expect(effectiveBatterSide('S')).toBe('L');
    });
});

describe('toBatterRelativeX', () => {
    it('mirrors for RHH and leaves LHH alone', () => {
        expect(toBatterRelativeX(0.833, 'R')).toBeCloseTo(0.167, 5);
        expect(toBatterRelativeX(0.167, 'L')).toBeCloseTo(0.167, 5);
    });

    it('is self-inverse', () => {
        expect(toBatterRelativeX(toBatterRelativeX(0.25, 'R'), 'R')).toBeCloseTo(0.25, 5);
    });
});

describe('aggregateAccuracy handedness', () => {
    // Up-and-in (0-0) sits at key x 0.167; down-and-away (2-2) at key x 0.833.
    it.each([
        ['0-0', 0.167, 0.167],
        ['2-2', 0.833, 0.833],
        ['1-1', 0.5, 0.5],
    ])('grades a pitch that hit %s as perfect for both handednesses', (zone, keyX, keyY) => {
        for (const side of ['R', 'L'] as const) {
            const result = aggregateAccuracy([
                {
                    ...base,
                    target_zone: zone as any,
                    location_x: storedScreenX(keyX, side),
                    location_y: keyY,
                    bats: side,
                },
            ]);
            expect(result.overall).toBe(100);
        }
    });

    it('does not credit a RHH pitch that actually missed to the other side', () => {
        // Called up-and-in; the stored screen x here is what up-and-AWAY looks
        // like for a RHH, so this must not grade as perfect.
        const result = aggregateAccuracy([
            {
                ...base,
                target_zone: '0-0' as any,
                location_x: storedScreenX(0.833, 'R'),
                location_y: 0.167,
                bats: 'R',
            },
        ]);
        expect(result.overall).not.toBe(100);
    });

    it('grades a batter-less pitch (bullpen) as right-handed, which is how it was stored', () => {
        const result = aggregateAccuracy([
            {
                ...base,
                target_zone: '0-0' as any,
                location_x: storedScreenX(0.167, 'R'),
                location_y: 0.167,
                bats: null,
            },
        ]);
        expect(result.overall).toBe(100);
    });

    it('keeps per-pitch-type aggregation intact', () => {
        const result = aggregateAccuracy([
            { ...base, pitch_type: '4-seam', target_zone: '1-1' as any, location_x: 0.5, location_y: 0.5, bats: 'R' },
            {
                ...base,
                pitch_type: 'curveball',
                target_zone: '0-0' as any,
                location_x: storedScreenX(0.167, 'R'),
                location_y: 0.167,
                bats: 'R',
            },
        ]);
        expect(result.byPitchType.get('4-seam')).toBe(100);
        expect(result.byPitchType.get('curveball')).toBe(100);
    });
});
