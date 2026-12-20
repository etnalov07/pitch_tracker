import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import { Button, Chip, Text } from 'react-native-paper';
import { Camera } from 'react-native-vision-camera';
import { NormalizedPoint } from '@pitch-tracker/shared';
import { lockFocusAndExposure } from '../../../modules/video-clip-tools';
import { ContentRect, PlateOverlay, containRect } from '../../../src/components/video';
import { useLandscapeLock } from '../../../src/hooks/useLandscapeLock';
import { useToast } from '../../../src/hooks/useToast';
import { useVideoCamera } from '../../../src/hooks/useVideoCamera';
import { videoApi } from '../../../src/state/video/api/videoApi';
import { colors } from '../../../src/styles/theme';

const STEPS = ['Front-left corner', 'Front-right corner', 'Right shoulder', 'Back tip', 'Left shoulder', "Pitcher's release point"];

// Zone height defaults by batter size (inches above the ground); coach-adjustable later.
const ZONE_PRESETS = [
    { label: 'Youth', bottom: 16, top: 36 },
    { label: 'High school', bottom: 19, top: 42 },
    { label: 'Adult', bottom: 20, top: 45 },
];

const { navy, amber, chalk, chalkDim, border } = colors.scoreboard;

export default function CalibrateScreen() {
    useLandscapeLock();
    const router = useRouter();
    const toast = useToast();
    const { id } = useLocalSearchParams<{ id: string }>();
    const cam = useVideoCamera();
    const cameraRef = useRef<Camera>(null);
    const [layout, setLayout] = useState({ width: 0, height: 0 });
    const [points, setPoints] = useState<NormalizedPoint[]>([]);
    const [zone, setZone] = useState(ZONE_PRESETS[1]);
    const [saving, setSaving] = useState(false);
    const [locked, setLocked] = useState(false);

    useEffect(() => {
        if (!cam.hasPermission) cam.requestPermission();
    }, [cam]);

    const content: ContentRect = containRect(layout.width, layout.height, cam.frameAspect);
    const corners = points.slice(0, 5);
    const release = points[5] ?? null;
    const done = points.length === 6;

    const onLayout = (e: LayoutChangeEvent) => setLayout(e.nativeEvent.layout);

    const onTap = async (e: GestureResponderEvent) => {
        if (done) return;
        const { locationX, locationY } = e.nativeEvent;
        const x = (locationX - content.x) / content.width;
        const y = (locationY - content.y) / content.height;
        if (x < 0 || x > 1 || y < 0 || y > 1) return;
        const next = [...points, { x, y }];
        setPoints(next);
        if (next.length === 5 && cam.device) {
            // Focus on the plate, then lock focus + exposure so the camera
            // stops hunting on the backstop netting.
            const cx = next.reduce((s, p) => s + p.x, 0) / 5;
            const cy = next.reduce((s, p) => s + p.y, 0) / 5;
            try {
                await cameraRef.current?.focus({ x: content.x + cx * content.width, y: content.y + cy * content.height });
                setTimeout(async () => setLocked(await lockFocusAndExposure(cam.device!.id)), 800);
            } catch {
                // Focus is best effort; calibration still saves.
            }
        }
    };

    const save = async () => {
        if (!id || !done) return;
        setSaving(true);
        try {
            await videoApi.saveCalibration(id, {
                plate_corners: corners,
                release_point: release!,
                zone_top_in: zone.top,
                zone_bottom_in: zone.bottom,
                frame_width: cam.frameWidth,
                frame_height: cam.frameHeight,
            });
            router.replace(`/video/${id}/record` as any);
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Could not save calibration', type: 'error' });
        } finally {
            setSaving(false);
        }
    };

    if (!cam.hasPermission || !cam.device) {
        return (
            <View style={[styles.root, styles.center]}>
                <Text style={{ color: chalk }}>
                    {!cam.hasPermission ? 'Camera permission is required.' : 'No back camera found.'}
                </Text>
                {!cam.hasPermission && (
                    <Button mode="contained" onPress={cam.requestPermission} style={{ marginTop: 12 }}>
                        Allow camera
                    </Button>
                )}
            </View>
        );
    }

    return (
        <View style={styles.root}>
            <Pressable style={styles.preview} onLayout={onLayout} onPress={onTap}>
                <Camera
                    ref={cameraRef}
                    style={StyleSheet.absoluteFill}
                    device={cam.device}
                    format={cam.format}
                    fps={cam.fps || undefined}
                    isActive
                    video
                    resizeMode="contain"
                    videoStabilizationMode="off"
                />
                <PlateOverlay content={content} corners={corners} releasePoint={release} showCorridor />
            </Pressable>

            <View style={styles.panel}>
                <Text style={styles.title}>Plate calibration</Text>
                <Text style={styles.step}>{done ? 'All points set' : `Tap: ${STEPS[points.length]} (${points.length + 1}/6)`}</Text>
                <View style={styles.chips}>
                    <Chip compact style={styles.chip} textStyle={{ color: cam.fpsOk ? chalk : colors.red[300] }}>
                        {cam.fps} fps{cam.fpsOk ? '' : ' — needs 120+'}
                    </Chip>
                    <Chip compact style={styles.chip} textStyle={{ color: locked ? amber : chalkDim }}>
                        {locked ? 'Focus locked' : 'Focus auto'}
                    </Chip>
                </View>
                <Text style={styles.label}>Zone height</Text>
                <View style={styles.chips}>
                    {ZONE_PRESETS.map((z) => (
                        <Chip
                            key={z.label}
                            selected={zone.label === z.label}
                            onPress={() => setZone(z)}
                            style={[styles.chip, zone.label === z.label && { borderColor: amber }]}
                            textStyle={{ color: chalk }}
                        >
                            {z.label}
                        </Chip>
                    ))}
                </View>
                <View style={styles.actions}>
                    <Button
                        mode="outlined"
                        textColor={chalk}
                        onPress={() => setPoints(points.slice(0, -1))}
                        disabled={points.length === 0}
                        contentStyle={styles.buttonContent}
                    >
                        Undo
                    </Button>
                    <Button
                        mode="contained"
                        buttonColor={amber}
                        textColor={navy}
                        onPress={save}
                        disabled={!done || saving || !cam.fpsOk}
                        loading={saving}
                        contentStyle={styles.buttonContent}
                    >
                        Plate locked — next
                    </Button>
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, flexDirection: 'row', backgroundColor: navy },
    center: { alignItems: 'center', justifyContent: 'center' },
    preview: { flex: 1, backgroundColor: '#000' },
    panel: { width: 260, padding: 16, gap: 10, borderLeftWidth: 1, borderLeftColor: border },
    title: { color: chalk, fontSize: 18, fontWeight: '700' },
    step: { color: amber, fontSize: 15, fontWeight: '600' },
    label: { color: chalkDim, fontSize: 12, marginTop: 4 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { backgroundColor: colors.scoreboard.navyLight, borderWidth: 1, borderColor: border },
    actions: { marginTop: 'auto', gap: 8 },
    buttonContent: { minHeight: 44 },
});
