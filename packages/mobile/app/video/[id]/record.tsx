import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import { Button, Chip, Text } from 'react-native-paper';
import { Camera, VideoFile } from 'react-native-vision-camera';
import { VideoSession } from '@pitch-tracker/shared';
import { lockFocusAndExposure, unlockFocusAndExposure } from '../../../modules/video-clip-tools';
import { PlateOverlay, containRect } from '../../../src/components/video';
import { useConfirm } from '../../../src/hooks/useConfirm';
import { useLandscapeLock } from '../../../src/hooks/useLandscapeLock';
import { useToast } from '../../../src/hooks/useToast';
import { useVideoCamera } from '../../../src/hooks/useVideoCamera';
import { videoApi } from '../../../src/state/video/api/videoApi';
import { keepRecording, loadClockOffset } from '../../../src/state/video/clipFiles';
import { colors } from '../../../src/styles/theme';

const { navy, navyLight, amber, chalk, chalkDim, border } = colors.scoreboard;

const formatElapsed = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Records the whole session continuously. Clips are cut after Stop, on the
// process screen. "Mark pitch" taps are kept as the primary bullpen signal.
export default function RecordScreen() {
    useLandscapeLock();
    useKeepAwake();
    const router = useRouter();
    const toast = useToast();
    const confirm = useConfirm();
    const { id } = useLocalSearchParams<{ id: string }>();
    const cam = useVideoCamera();
    const cameraRef = useRef<Camera>(null);

    const [session, setSession] = useState<VideoSession | null>(null);
    const [layout, setLayout] = useState({ width: 0, height: 0 });
    const [recording, setRecording] = useState(false);
    const [stopping, setStopping] = useState(false);
    const [locked, setLocked] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const startedLocalRef = useRef(0);
    const marksRef = useRef<number[]>([]);
    const [markCount, setMarkCount] = useState(0);

    useEffect(() => {
        if (id)
            videoApi
                .getSession(id)
                .then(setSession)
                .catch(() => undefined);
    }, [id]);

    useEffect(() => {
        if (!recording) return;
        const t = setInterval(() => setElapsed(Date.now() - startedLocalRef.current), 500);
        return () => clearInterval(t);
    }, [recording]);

    const relock = useCallback(async () => {
        if (cam.device) setLocked(await lockFocusAndExposure(cam.device.id));
    }, [cam.device]);

    const onFinished = useCallback(
        async (video: VideoFile) => {
            if (!id) return;
            try {
                const endedLocal = Date.now();
                const durationMs = video.duration * 1000;
                // The finish callback fires right after the last frame, so
                // end − duration is a better first-frame time than the start call.
                const startLocal = endedLocal - durationMs;
                const offset = await loadClockOffset(id);
                const marksMs = marksRef.current.map((t) => t - startLocal).filter((m) => m >= 0 && m <= durationMs);
                await keepRecording(id, video.path, {
                    durationMs,
                    recordingStartServerMs: Math.round(startLocal + offset),
                    marksMs,
                });
                await videoApi.stopSession(id, {
                    recording_started_at_ms: Math.round(startLocal + offset),
                    recording_ended_at_ms: Math.round(endedLocal + offset),
                    fps: cam.fps,
                });
                if (cam.device) await unlockFocusAndExposure(cam.device.id);
                router.replace(`/video/${id}/process` as any);
            } catch (e) {
                toast.show({ message: e instanceof Error ? e.message : 'Could not save the recording', type: 'error' });
                setStopping(false);
            }
        },
        [id, cam.fps, cam.device, router, toast]
    );

    const startRecording = async () => {
        if (!cameraRef.current) return;
        await relock();
        marksRef.current = [];
        setMarkCount(0);
        startedLocalRef.current = Date.now();
        setElapsed(0);
        cameraRef.current.startRecording({
            fileType: 'mp4',
            videoCodec: 'h264', // plays everywhere, including web replay
            onRecordingFinished: onFinished,
            onRecordingError: (err) => {
                setRecording(false);
                setStopping(false);
                toast.show({ message: `Recording failed: ${err.message}`, type: 'error' });
            },
        });
        setRecording(true);
    };

    const stopRecording = useCallback(async () => {
        if (!cameraRef.current || !recording) return;
        setStopping(true);
        setRecording(false);
        await cameraRef.current.stopRecording();
    }, [recording]);

    // Backgrounding kills the capture session; stop cleanly so nothing is lost.
    useEffect(() => {
        const sub = AppState.addEventListener('change', (s) => {
            if (s !== 'active') stopRecording();
        });
        return () => sub.remove();
    }, [stopRecording]);

    const markPitch = () => {
        marksRef.current.push(Date.now());
        setMarkCount(marksRef.current.length);
    };

    const cancel = async () => {
        if (!id) return;
        const ok = await confirm({
            title: 'Cancel this video session?',
            message: 'Nothing has been recorded yet.',
            destructive: true,
        });
        if (!ok) return;
        await videoApi.cancelSession(id).catch(() => undefined);
        router.back();
    };

    const onLayout = (e: LayoutChangeEvent) => setLayout(e.nativeEvent.layout);
    const content = containRect(layout.width, layout.height, cam.frameAspect);
    const cal = session?.calibration;

    if (!cam.hasPermission || !cam.device) {
        return (
            <View style={[styles.root, styles.center]}>
                <Text style={{ color: chalk }}>Camera unavailable.</Text>
            </View>
        );
    }

    return (
        <View style={styles.root}>
            <View style={styles.preview} onLayout={onLayout}>
                <Camera
                    ref={cameraRef}
                    style={StyleSheet.absoluteFill}
                    device={cam.device}
                    format={cam.format}
                    fps={cam.fps || undefined}
                    isActive
                    video
                    audio={false}
                    resizeMode="contain"
                    videoStabilizationMode="off"
                    onInitialized={relock}
                />
                {cal && <PlateOverlay content={content} corners={cal.plate_corners} releasePoint={cal.release_point} />}
                <View style={styles.chipRow}>
                    <Chip compact style={styles.chip} textStyle={{ color: recording ? colors.red[300] : chalk }}>
                        {recording ? `● REC ${formatElapsed(elapsed)}` : 'Ready'} · {cam.fps} fps
                    </Chip>
                    <Chip compact style={styles.chip} textStyle={{ color: chalk }}>
                        {session?.mode === 'merged' ? 'Merged with charting' : 'Bullpen'}
                    </Chip>
                    <Chip compact style={styles.chip} textStyle={{ color: cal ? amber : chalkDim }}>
                        {cal ? 'Plate locked' : 'Not calibrated'}
                    </Chip>
                    <Chip compact style={styles.chip} textStyle={{ color: locked ? amber : chalkDim }}>
                        {locked ? 'Focus locked' : 'Focus auto'}
                    </Chip>
                </View>
            </View>

            <View style={styles.panel}>
                {recording ? (
                    <>
                        <Pressable style={styles.markButton} onPress={markPitch} accessibilityLabel="Mark pitch">
                            <Text style={styles.markText}>Mark pitch</Text>
                            <Text style={styles.markCount}>{markCount}</Text>
                        </Pressable>
                        <Button
                            mode="contained"
                            buttonColor={colors.red[600]}
                            onPress={stopRecording}
                            contentStyle={styles.buttonContent}
                            icon="stop"
                        >
                            Stop session
                        </Button>
                    </>
                ) : (
                    <>
                        <Text style={styles.hint}>
                            {session?.mode === 'merged'
                                ? 'Clips are cut from the charted pitch times after you stop.'
                                : 'Tap “Mark pitch” at each catch, or leave it and motion detection will suggest clips.'}
                        </Text>
                        <Button
                            mode="contained"
                            buttonColor={amber}
                            textColor={navy}
                            icon="record-rec"
                            onPress={startRecording}
                            disabled={stopping || !cam.fpsOk}
                            loading={stopping}
                            contentStyle={styles.buttonContent}
                        >
                            {stopping ? 'Saving…' : 'Start recording'}
                        </Button>
                        {!stopping && (
                            <Button mode="text" textColor={chalkDim} onPress={cancel} contentStyle={styles.buttonContent}>
                                Cancel session
                            </Button>
                        )}
                    </>
                )}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, flexDirection: 'row', backgroundColor: navy },
    center: { alignItems: 'center', justifyContent: 'center' },
    preview: { flex: 1, backgroundColor: '#000' },
    chipRow: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { backgroundColor: navyLight, borderWidth: 1, borderColor: border },
    panel: { width: 220, padding: 16, gap: 12, justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: border },
    hint: { color: chalkDim, fontSize: 13 },
    markButton: {
        flex: 1,
        minHeight: 120,
        borderRadius: 16,
        backgroundColor: amber,
        alignItems: 'center',
        justifyContent: 'center',
    },
    markText: { color: navy, fontSize: 22, fontWeight: '800' },
    markCount: { color: navy, fontSize: 40, fontWeight: '800' },
    buttonContent: { minHeight: 48 },
});
