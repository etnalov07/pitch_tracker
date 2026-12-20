import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Icon, Text, useTheme } from 'react-native-paper';
import { BullpenPitch, PitchClip } from '@pitch-tracker/shared';
import { bullpenApi } from '../../state/bullpen/api/bullpenApi';
import { videoApi } from '../../state/video/api/videoApi';
import ClipPlayerModal from './ClipPlayerModal';

interface Props {
    bullpenSessionId: string;
}

const SOURCE_LABEL: Record<PitchClip['source'], string> = {
    charted: 'charted',
    detected: 'detected',
    marked: 'marked',
};

// Pitch review for a bullpen: every recorded clip, newest first, tap to replay.
// Renders nothing when the session has no video.
export default function BullpenClipList({ bullpenSessionId }: Props) {
    const theme = useTheme();
    const [clips, setClips] = useState<PitchClip[]>([]);
    const [pitches, setPitches] = useState<BullpenPitch[]>([]);
    const [playing, setPlaying] = useState<{ id: string; title: string } | null>(null);

    useEffect(() => {
        let cancelled = false;
        Promise.all([videoApi.listClips({ bullpenSessionId }), bullpenApi.getSessionPitches(bullpenSessionId)])
            .then(([c, p]) => {
                if (cancelled) return;
                setClips(c);
                setPitches(p);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [bullpenSessionId]);

    const pitchById = useMemo(() => new Map(pitches.map((p) => [p.id, p])), [pitches]);
    const rows = useMemo(() => [...clips].sort((a, b) => b.start_ms - a.start_ms), [clips]);

    if (rows.length === 0) return null;

    return (
        <Card style={styles.card}>
            <Card.Title title="Pitch clips" subtitle={`${rows.length} recorded · newest first`} />
            <Card.Content>
                {rows.map((clip) => {
                    const pitch = clip.bullpen_pitch_id ? pitchById.get(clip.bullpen_pitch_id) : undefined;
                    const label = pitch ? `Pitch ${pitch.pitch_number}` : 'Pitch';
                    const detail = [
                        pitch && pitch.pitch_type !== 'other' ? pitch.pitch_type : null,
                        pitch?.result ? pitch.result.replace('_', ' ') : null,
                        SOURCE_LABEL[clip.source],
                    ]
                        .filter(Boolean)
                        .join(' · ');
                    return (
                        <Pressable
                            key={clip.id}
                            style={styles.row}
                            onPress={() => setPlaying({ id: clip.id, title: `${label}${detail ? ` · ${detail}` : ''}` })}
                            accessibilityRole="button"
                            accessibilityLabel={`Play ${label}`}
                        >
                            <Icon source="play-circle" size={28} color={theme.colors.primary} />
                            <View style={styles.rowText}>
                                <Text variant="bodyLarge">{label}</Text>
                                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                                    {detail}
                                </Text>
                            </View>
                        </Pressable>
                    );
                })}
            </Card.Content>
            <ClipPlayerModal clipId={playing?.id ?? null} title={playing?.title} onDismiss={() => setPlaying(null)} />
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 12 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 4 },
    rowText: { flex: 1 },
});
