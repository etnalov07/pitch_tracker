import { ResizeMode, Video } from 'expo-av';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { colors } from '../../styles/theme';
import { videoApi } from '../../state/video/api/videoApi';

interface Props {
    clipId: string | null;
    title?: string;
    onDismiss: () => void;
}

// Replays one pitch clip: native scrubber, replay, and quarter-speed toggle.
// The playback URL is signed and short-lived, so it is fetched on open.
export default function ClipPlayerModal({ clipId, title, onDismiss }: Props) {
    const videoRef = useRef<Video>(null);
    const [url, setUrl] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [slow, setSlow] = useState(false);

    useEffect(() => {
        setUrl(null);
        setError(null);
        setSlow(false);
        if (!clipId) return;
        let cancelled = false;
        videoApi
            .getPlayback(clipId)
            .then((p) => !cancelled && setUrl(p.url))
            .catch((e: Error) => !cancelled && setError(e.message));
        return () => {
            cancelled = true;
        };
    }, [clipId]);

    const replay = async () => {
        await videoRef.current?.setPositionAsync(0);
        await videoRef.current?.playAsync();
    };

    const toggleSlow = async () => {
        const next = !slow;
        setSlow(next);
        await videoRef.current?.setRateAsync(next ? 0.25 : 1, false);
    };

    return (
        // React Native Modal (not a Paper Portal) so it stacks over sheets that
        // are themselves RN Modals, like the batter breakdown.
        <Modal visible={!!clipId} transparent animationType="fade" onRequestClose={onDismiss}>
            <Pressable style={styles.backdrop} onPress={onDismiss}>
                <Pressable style={styles.modal} onPress={() => undefined}>
                    {title && (
                        <Text variant="titleMedium" style={styles.title}>
                            {title}
                        </Text>
                    )}
                    <View style={styles.videoBox}>
                        {error ? (
                            <Text style={styles.error}>{error}</Text>
                        ) : url ? (
                            <Video
                                ref={videoRef}
                                source={{ uri: url }}
                                style={styles.video}
                                resizeMode={ResizeMode.CONTAIN}
                                useNativeControls
                                shouldPlay
                                isLooping={false}
                            />
                        ) : (
                            <ActivityIndicator color={colors.scoreboard.amber} />
                        )}
                    </View>
                    <View style={styles.actions}>
                        <Button mode="outlined" icon="replay" onPress={replay} disabled={!url} contentStyle={styles.buttonContent}>
                            Replay
                        </Button>
                        <Button
                            mode={slow ? 'contained' : 'outlined'}
                            icon="speedometer-slow"
                            onPress={toggleSlow}
                            disabled={!url}
                            contentStyle={styles.buttonContent}
                        >
                            ¼ speed
                        </Button>
                        <Button mode="text" onPress={onDismiss} contentStyle={styles.buttonContent}>
                            Close
                        </Button>
                    </View>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center' },
    modal: {
        backgroundColor: colors.scoreboard.navy,
        margin: 16,
        borderRadius: 12,
        padding: 12,
        gap: 12,
    },
    title: { color: colors.scoreboard.chalk, fontWeight: '600' },
    videoBox: {
        aspectRatio: 16 / 9,
        backgroundColor: '#000',
        borderRadius: 8,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    video: { width: '100%', height: '100%' },
    error: { color: colors.red[300], padding: 16, textAlign: 'center' },
    actions: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
    buttonContent: { minHeight: 44 },
});
