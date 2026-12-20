import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Card, Chip, Text, useTheme } from 'react-native-paper';
import { BullpenSessionWithDetails, Player, VideoConsent, VideoConsentRelationship, VideoSessionMode } from '@pitch-tracker/shared';
import { isAvailable as nativeToolsAvailable } from '../../modules/video-clip-tools';
import { ConsentForm } from '../../src/components/video';
import { useToast } from '../../src/hooks/useToast';
import { fetchTeamPlayers, useAppDispatch, useAppSelector } from '../../src/state';
import { bullpenApi } from '../../src/state/bullpen/api/bullpenApi';
import { videoApi } from '../../src/state/video/api/videoApi';
import { saveClockOffset } from '../../src/state/video/clipFiles';
import { semantic } from '../../src/styles/theme';
import { clockOffsetMs } from '../../src/utils/pitchDetection';

// Video Mode entry. Opened on the dedicated recording phone from an in-progress
// bullpen (mode=bullpen) or a game (mode=merged). Enforces the consent gate
// before a session can be created, then hands off to plate calibration.
export default function NewVideoSessionScreen() {
    const router = useRouter();
    const theme = useTheme();
    const toast = useToast();
    const dispatch = useAppDispatch();
    const params = useLocalSearchParams<{ mode: VideoSessionMode; teamId: string; bullpenSessionId?: string; gameId?: string }>();
    const mode: VideoSessionMode = params.mode === 'merged' ? 'merged' : 'bullpen';
    const teamId = params.teamId;

    const players = useAppSelector((state) => state.teams.players) || [];
    const [bullpen, setBullpen] = useState<BullpenSessionWithDetails | null>(null);
    const [consents, setConsents] = useState<VideoConsent[]>([]);
    const [loading, setLoading] = useState(true);
    const [consentFor, setConsentFor] = useState<Player | null>(null);
    const [savingConsent, setSavingConsent] = useState(false);
    const [starting, setStarting] = useState(false);

    const load = useCallback(async () => {
        if (!teamId) return;
        setLoading(true);
        try {
            const [c] = await Promise.all([
                videoApi.getTeamConsents(teamId),
                dispatch(fetchTeamPlayers(teamId)),
                mode === 'bullpen' && params.bullpenSessionId
                    ? bullpenApi.getSession(params.bullpenSessionId).then(setBullpen)
                    : Promise.resolve(),
            ]);
            setConsents(c);
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Failed to load', type: 'error' });
        } finally {
            setLoading(false);
        }
    }, [teamId, mode, params.bullpenSessionId, dispatch, toast]);

    useEffect(() => {
        load();
    }, [load]);

    const consented = useMemo(() => new Set(consents.map((c) => c.player_id)), [consents]);
    const pitchers = useMemo(() => players.filter((p) => p.primary_position === 'P' || p.secondary_position === 'P'), [players]);
    const bullpenPitcher = bullpen ? players.find((p) => p.id === bullpen.pitcher_id) : undefined;
    const pitcherReady = mode === 'merged' || (bullpen && consented.has(bullpen.pitcher_id));

    const saveConsent = async (data: { relationship: VideoConsentRelationship; guardian_name: string }) => {
        if (!consentFor) return;
        setSavingConsent(true);
        try {
            const consent = await videoApi.recordConsent({ player_id: consentFor.id, ...data, attested: true });
            setConsents((prev) => [...prev.filter((c) => c.player_id !== consent.player_id), consent]);
            setConsentFor(null);
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Could not save consent', type: 'error' });
        } finally {
            setSavingConsent(false);
        }
    };

    const start = async () => {
        if (!teamId) return;
        setStarting(true);
        try {
            const before = Date.now();
            const { session, server_time_ms } = await videoApi.createSession({
                team_id: teamId,
                mode,
                bullpen_session_id: mode === 'bullpen' ? params.bullpenSessionId : undefined,
                game_id: mode === 'merged' ? params.gameId : undefined,
                device: `${Platform.OS} ${Platform.Version}`,
                fps: 120, // provisional; the record screen reports the format it actually got
            });
            await saveClockOffset(session.id, clockOffsetMs(before, Date.now(), server_time_ms));
            router.replace(`/video/${session.id}/calibrate` as any);
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Could not start the session', type: 'error' });
        } finally {
            setStarting(false);
        }
    };

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator />
            </View>
        );
    }

    if (consentFor) {
        return (
            <ScrollView contentContainerStyle={styles.content}>
                <ConsentForm
                    playerName={`${consentFor.first_name} ${consentFor.last_name}`}
                    submitting={savingConsent}
                    onSubmit={saveConsent}
                    onCancel={() => setConsentFor(null)}
                />
            </ScrollView>
        );
    }

    const consentRow = (p: Player) => (
        <View key={p.id} style={styles.row}>
            <Text variant="bodyLarge" style={styles.rowName}>
                {p.jersey_number ? `#${p.jersey_number} ` : ''}
                {p.first_name} {p.last_name}
            </Text>
            {consented.has(p.id) ? (
                <Chip icon="check" style={{ backgroundColor: semantic.successBg }} textStyle={{ color: semantic.successText }}>
                    Consent on file
                </Chip>
            ) : (
                <Button mode="outlined" compact onPress={() => setConsentFor(p)} contentStyle={styles.buttonContent}>
                    Add consent
                </Button>
            )}
        </View>
    );

    return (
        <ScrollView contentContainerStyle={styles.content}>
            <Text variant="headlineSmall" style={styles.heading}>
                {mode === 'bullpen' ? 'Record this bullpen' : 'Record this game'}
            </Text>
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                Mount this phone landscape, 8+ ft up on the backstop, behind the plate. It records the whole session and cuts one
                clip per pitch afterward.{' '}
                {mode === 'merged'
                    ? 'Clips line up with the pitches charted on the other phone.'
                    : 'Tap “Mark pitch” or let motion detection find each pitch.'}
            </Text>

            {!nativeToolsAvailable() && (
                <View style={[styles.banner, { backgroundColor: semantic.errorBg, borderColor: semantic.errorBorder }]}>
                    <Text style={{ color: semantic.errorText }}>
                        Video Mode needs a development or store build with the camera module. It is not available in Expo Go.
                    </Text>
                </View>
            )}

            <Card style={styles.card}>
                <Card.Title title="Parent / guardian consent" subtitle="Required before any clip of a player is saved" />
                <Card.Content style={styles.cardBody}>
                    {mode === 'bullpen' ? (
                        bullpenPitcher ? (
                            consentRow(bullpenPitcher)
                        ) : (
                            <Text>Bullpen pitcher not found.</Text>
                        )
                    ) : pitchers.length === 0 ? (
                        <Text>No pitchers on this roster.</Text>
                    ) : (
                        <>
                            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                                Pitches thrown by anyone without consent (including the opposing pitcher) are never cut or uploaded.
                            </Text>
                            {pitchers.map(consentRow)}
                        </>
                    )}
                </Card.Content>
            </Card>

            <Button
                mode="contained"
                icon="video"
                onPress={start}
                disabled={!pitcherReady || starting || !nativeToolsAvailable()}
                loading={starting}
                contentStyle={styles.startContent}
            >
                Continue to plate calibration
            </Button>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    content: { padding: 16, gap: 16 },
    heading: { fontWeight: '700' },
    banner: { borderWidth: 1, borderRadius: 8, padding: 12 },
    card: { borderRadius: 12 },
    cardBody: { gap: 12 },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 8 },
    rowName: { flex: 1 },
    buttonContent: { minHeight: 44 },
    startContent: { minHeight: 52 },
});
