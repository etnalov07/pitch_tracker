import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { NormalizedPoint } from '@pitch-tracker/shared';
import { colors } from '../../styles/theme';
import { corridorRoi } from '../../utils/pitchDetection';

export interface ContentRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface Props {
    content: ContentRect; // where the camera frame sits inside the view (letterboxed)
    corners: NormalizedPoint[];
    releasePoint?: NormalizedPoint | null;
    showCorridor?: boolean;
}

const AMBER = colors.scoreboard.amber;
const CHALK = colors.scoreboard.chalk;

// Draws the calibrated plate (and, once complete, the mound-to-plate corridor
// used for motion detection) over the camera preview.
export default function PlateOverlay({ content, corners, releasePoint, showCorridor }: Props) {
    const px = (p: NormalizedPoint) => ({ x: content.x + p.x * content.width, y: content.y + p.y * content.height });
    const pts = corners.map(px);
    const complete = corners.length === 5;
    const release = releasePoint ? px(releasePoint) : null;
    const roi =
        showCorridor && complete && releasePoint ? corridorRoi({ plate_corners: corners, release_point: releasePoint }) : null;

    return (
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
            {roi && (
                <Rect
                    x={content.x + roi.x * content.width}
                    y={content.y + roi.y * content.height}
                    width={roi.width * content.width}
                    height={roi.height * content.height}
                    stroke={CHALK}
                    strokeDasharray="6 6"
                    strokeWidth={1}
                    fill="none"
                />
            )}
            {complete ? (
                <Polygon
                    points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                    stroke={AMBER}
                    strokeWidth={2}
                    fill={AMBER}
                    fillOpacity={0.2}
                />
            ) : (
                pts
                    .slice(1)
                    .map((p, i) => <Line key={i} x1={pts[i].x} y1={pts[i].y} x2={p.x} y2={p.y} stroke={AMBER} strokeWidth={2} />)
            )}
            {pts.map((p, i) => (
                <React.Fragment key={`c${i}`}>
                    <Circle cx={p.x} cy={p.y} r={7} stroke={AMBER} strokeWidth={2} fill={colors.scoreboard.navy} />
                    <SvgText x={p.x + 10} y={p.y - 10} fill={CHALK} fontSize={12} fontWeight="bold">
                        {i + 1}
                    </SvgText>
                </React.Fragment>
            ))}
            {release && (
                <>
                    <Circle cx={release.x} cy={release.y} r={9} stroke={CHALK} strokeWidth={2} fill="none" />
                    <SvgText x={release.x + 12} y={release.y + 4} fill={CHALK} fontSize={12} fontWeight="bold">
                        Release
                    </SvgText>
                </>
            )}
        </Svg>
    );
}

// Where a frame of aspect `frameAspect` (w/h) lands inside a view with
// resizeMode="contain". Taps are normalized against this rect.
export function containRect(viewW: number, viewH: number, frameAspect: number): ContentRect {
    if (viewW <= 0 || viewH <= 0 || !frameAspect) return { x: 0, y: 0, width: viewW, height: viewH };
    const viewAspect = viewW / viewH;
    if (viewAspect > frameAspect) {
        const width = viewH * frameAspect;
        return { x: (viewW - width) / 2, y: 0, width, height: viewH };
    }
    const height = viewW / frameAspect;
    return { x: 0, y: (viewH - height) / 2, width: viewW, height };
}
