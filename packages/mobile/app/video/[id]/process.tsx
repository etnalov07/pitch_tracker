import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Card, Checkbox, ProgressBar, Text, useTheme } from 'react-native-paper';
import { ClipUploadTarget, VideoSession } from '@pitch-tracker/shared';
import { motionProfile, trimClip } from '../../../modules/video-clip-tools';
import { useToast } from '../../../src/hooks/useToast';
import { enqueueClipUploads, processUploadQueue, useAppDispatch, useAppSelector } from '../../../src/state';
import { videoApi } from '../../../src/state/video/api/videoApi';
import { PendingRecording, clipFileUri, discardRecording, ensureVideoDir, loadRecording } from '../../../src/state/video/clipFiles';
import { semantic } from '../../../src/styles/theme';
import {
    corridorRoi,
    detectPitchPeaks,
    mergeMarksAndDetections,
    momentsToCuts,
    PitchMoment,
} from '../../../src/utils/pitchDetection';

type Phase = 'loading' | 'scanning' | 'review' | 'cutting' | 'queued' | 'error';

const fmt = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// After Stop: find the pitches, cut one clip per pitch on the phone, delete
// the full recording, and queue the clips for Wi-Fi upload.
export default function ProcessScreen() {
    const router = useRouter();
    const theme = useTheme();
    const toast = useToast();
    const dispatch = useAppDispatch();
    const { id } = useLocalSearchParams<{ id: string }>();
    const uploads = useAppSelector((s) => s.video.uploads).filter((u) => u.sessionId === id);
    const { waitingForWifi, processing } = useAppSelector((s) => s.video);

    const [phase, setPhase] = useState<Phase>('loading');
    const [session, setSession] = useState<VideoSession | null>(null);
    const [recording, setRecording] = useState<PendingRecording | null>(null);
    const [moments, setMoments] = useState<PitchMoment[]>([]);
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [progress, setProgress] = useState({ done: 0, total: 0, failed: 0 });
    const [message, setMessage] = useState<string | null>(null);

    const cutAndQueue = useCallback(
        async (rec: PendingRecording, targets: ClipUploadTarget[]) => {
            setPhase('cutting');
            setProgress({ done: 0, total: targets.length, failed: 0 });
            await ensureVideoDir();
            const ready: { target: ClipUploadTarget; localUri: string; durationMs?: number }[] = [];
            let failed = 0;
            for (const t of targets) {
                try {
                    const startLocal = t.clip.start_ms - rec.recordingStartServerMs;
                    const endLocal = t.clip.end_ms - rec.recordingStartServerMs;
                    const out = await trimClip(rec.uri, startLocal, endLocal, clipFileUri(t.clip.id));
                    ready.push({ target: t, localUri: out.uri, durationMs: out.durationMs });
                } catch {
                    failed += 1;
                }
                setProgress({ done: ready.length + failed, total: targets.length, failed });
            }
            await dispatch(enqueueClipUploads(ready));
            if (failed === 0) await discardRecording(rec.sessionId);
            setPhase('queued');
            dispatch(processUploadQueue());
        },
        [dispatch]
    );

    useEffect(() => {
        if (!id) return;
        (async () => {
            try {
                const [s, rec] = await Promise.all([videoApi.getSession(id), loadRecording(id)]);
                setSession(s);
                setRecording(rec);
                if (!rec) {
                    setPhase(s.status === 'complete' ? 'queued' : 'error');
                    if (s.status !== 'complete') setMessage('The recording for this session is not on this phone.');
                    return;
                }
                if (s.mode === 'merged') {
                    const targets = await videoApi.createCuts(id);
                    if (targets.length === 0) {
                        setMessage('No charted pitches by consented pitchers fell inside this recording.');
                    }
                    await cutAndQueue(rec, targets);
                    return;
                }
                // Bullpen: marks first, motion detection as the fallback.
                let detected: number[] = [];
                if (s.calibration) {
                    setPhase('scanning');
                    try {
                        const profile = await motionProfile(rec.uri, corridorRoi(s.calibration));
                        if (profile) detected = detectPitchPeaks(profile.timesMs, profile.values);
                    } catch {
                        // Detection is a suggestion; marks still work.
                    }
                }
                const merged = mergeMarksAndDetections(rec.marksMs, detected);
                setMoments(merged);
                setSelected(new Set(merged.map((_, i) => i)));
                setPhase('review');
            } catch (e) {
                setMessage(e instanceof Error ? e.message : 'Processing failed');
                setPhase('error');
            }
        })();
    }, [id, cutAndQueue]);

    const saveSelected = async () => {
        if (!id || !recording) return;
        const chosen = moments.filter((_, i) => selected.has(i));
        const cuts = momentsToCuts(chosen, recording.recordingStartServerMs, recording.durationMs);
        if (cuts.length === 0) {
            toast.show({ message: 'Select at least one pitch', type: 'info' });
            return;
        }
        try {
            const targets = await videoApi.createCuts(id, cuts);
            await cutAndQueue(recording, targets);
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Could not save clips', type: 'error' });
        }
    };

    const toggle = (i: number) => {
        const next = new Set(selected);
        if (next.has(i)) next.delete(i);
        else next.add(i);
        setSelected(next);
    };

    const markedCount = useMemo(() => moments.filter((m) => m.source === 'marked').length, [moments]);
    const failedUploads = uploads.filter((u) => u.status === 'failed');

    return (
        <ScrollView contentContainerStyle={styles.content}>
            {phase === 'loading' && <ActivityIndicator />}

            {phase === 'scanning' && (
                <Card style={styles.card}>
                    <Card.Content style={styles.gap}>
                        <Text variant="titleMedium">Finding pitches…</Text>
                        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                            Scanning the mound-to-plate corridor for motion. Keep the app open.
                        </Text>
                        <ProgressBar indeterminate />
                    </Card.Content>
                </Card>
            )}

            {phase === 'review' && (
                <>
                    <Text variant="titleLarge" style={styles.heading}>
                        {moments.length} pitches found
                    </Text>
                    <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                        {markedCount} marked, {moments.length - markedCount} detected. Untick any that are not pitches.
                        {!session?.calibration && ' (No calibration, so only marks were used.)'}
                    </Text>
                    <Card style={styles.card}>
                        {moments.map((m, i) => (
                            <Checkbox.Item
                                key={`${m.atMs}-${i}`}
                                status={selected.has(i) ? 'checked' : 'unchecked'}
                                onPress={() => toggle(i)}
                                label={`Pitch ${i + 1} · ${fmt(m.atMs)} · ${m.source === 'marked' ? 'marked' : 'detected'}`}
                                style={styles.item}
                            />
                        ))}
                        {moments.length === 0 && (
                            <Card.Content>
                                <Text>No pitches were marked or detected.</Text>
                            </Card.Content>
                        )}
                    </Card>
                    <Button
                        mode="contained"
                        onPress={saveSelected}
                        disabled={selected.size === 0}
                        contentStyle={styles.buttonContent}
                    >
                        Save {selected.size} clip{selected.size === 1 ? '' : 's'}
                    </Button>
                </>
            )}

            {phase === 'cutting' && (
                <Card style={styles.card}>
                    <Card.Content style={styles.gap}>
                        <Text variant="titleMedium">
                            Cutting clips {progress.done}/{progress.total}
                        </Text>
                        <ProgressBar progress={progress.total ? progress.done / progress.total : 0} />
                    </Card.Content>
                </Card>
            )}

            {phase === 'queued' && (
                <Card style={styles.card}>
                    <Card.Content style={styles.gap}>
                        <Text variant="titleMedium">
                            {uploads.length === 0 ? 'All clips uploaded' : `${uploads.length} clip(s) waiting to upload`}
                        </Text>
                        {message && <Text variant="bodySmall">{message}</Text>}
                        {progress.failed > 0 && (
                            <Text style={{ color: semantic.errorText }}>
                                {progress.failed} clip(s) could not be cut. The full recording was kept on this phone.
                            </Text>
                        )}
                        {uploads.length > 0 && waitingForWifi && (
                            <View
                                style={[
                                    styles.banner,
                                    { backgroundColor: semantic.warningBg, borderColor: semantic.warningBorder },
                                ]}
                            >
                                <Text style={{ color: semantic.warningText }}>
                                    Waiting for Wi-Fi. Clips upload only on Wi-Fi; they stay on this phone until then.
                                </Text>
                            </View>
                        )}
                        {failedUploads.length > 0 && (
                            <Text style={{ color: semantic.errorText }}>
                                {failedUploads.length} upload(s) failed: {failedUploads[0].error}
                            </Text>
                        )}
                        {uploads.length > 0 && (
                            <Button
                                mode="outlined"
                                onPress={() => dispatch(processUploadQueue())}
                                loading={processing}
                                disabled={processing}
                                contentStyle={styles.buttonContent}
                            >
                                Upload now
                            </Button>
                        )}
                        <Button mode="contained" onPress={() => router.back()} contentStyle={styles.buttonContent}>
                            Done
                        </Button>
                    </Card.Content>
                </Card>
            )}

            {phase === 'error' && (
                <Card style={styles.card}>
                    <Card.Content style={styles.gap}>
                        <Text style={{ color: semantic.errorText }}>{message}</Text>
                        <Button mode="outlined" onPress={() => router.back()} contentStyle={styles.buttonContent}>
                            Back
                        </Button>
                    </Card.Content>
                </Card>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    content: { padding: 16, gap: 16 },
    heading: { fontWeight: '700' },
    card: { borderRadius: 12 },
    gap: { gap: 12 },
    item: { minHeight: 44 },
    banner: { borderWidth: 1, borderRadius: 8, padding: 12 },
    buttonContent: { minHeight: 44 },
});
