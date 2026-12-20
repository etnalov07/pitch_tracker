import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Card, Chip, Divider, Text, useTheme } from 'react-native-paper';
import { Player, VideoConsent, VideoConsentRelationship } from '@pitch-tracker/shared';
import { ConsentForm } from '../../../src/components/video';
import { useConfirm } from '../../../src/hooks/useConfirm';
import { useToast } from '../../../src/hooks/useToast';
import { fetchTeamPlayers, useAppDispatch, useAppSelector } from '../../../src/state';
import { videoApi } from '../../../src/state/video/api/videoApi';
import { semantic } from '../../../src/styles/theme';

const RETENTION_OPTIONS: { label: string; days: number | null }[] = [
    { label: 'Keep', days: null },
    { label: '30 days', days: 30 },
    { label: '90 days', days: 90 },
    { label: '1 season (180 d)', days: 180 },
    { label: '1 year', days: 365 },
];

const RELATIONSHIP_LABEL: Record<VideoConsentRelationship, string> = {
    parent: 'parent',
    guardian: 'guardian',
    self_adult: 'player (18+)',
};

// Team-level Video Mode privacy: raw-clip retention, consent per player,
// revoke, and "delete this player's video".
export default function VideoPrivacyScreen() {
    const theme = useTheme();
    const toast = useToast();
    const confirm = useConfirm();
    const dispatch = useAppDispatch();
    const { id: teamId } = useLocalSearchParams<{ id: string }>();
    const players = useAppSelector((s) => s.teams.players) || [];

    const [loading, setLoading] = useState(true);
    const [retention, setRetention] = useState<number | null>(null);
    const [consents, setConsents] = useState<VideoConsent[]>([]);
    const [consentFor, setConsentFor] = useState<Player | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        if (!teamId) return;
        setLoading(true);
        try {
            const [settings, list] = await Promise.all([
                videoApi.getSettings(teamId),
                videoApi.getTeamConsents(teamId),
                dispatch(fetchTeamPlayers(teamId)),
            ]);
            setRetention(settings.retention_days);
            setConsents(list);
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Failed to load', type: 'error' });
        } finally {
            setLoading(false);
        }
    }, [teamId, dispatch, toast]);

    useEffect(() => {
        load();
    }, [load]);

    const consentByPlayer = useMemo(() => new Map(consents.map((c) => [c.player_id, c])), [consents]);

    const setRetentionDays = async (days: number | null) => {
        if (!teamId) return;
        try {
            const s = await videoApi.updateSettings(teamId, days);
            setRetention(s.retention_days);
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Could not save', type: 'error' });
        }
    };

    const saveConsent = async (data: { relationship: VideoConsentRelationship; guardian_name: string }) => {
        if (!consentFor) return;
        setBusy(true);
        try {
            const c = await videoApi.recordConsent({ player_id: consentFor.id, ...data, attested: true });
            setConsents((prev) => [...prev.filter((x) => x.player_id !== c.player_id), c]);
            setConsentFor(null);
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Could not save consent', type: 'error' });
        } finally {
            setBusy(false);
        }
    };

    const revoke = async (p: Player) => {
        const ok = await confirm({
            title: `Revoke video consent for ${p.first_name}?`,
            message: 'No new clips of this player will be saved. Existing clips stay until you delete them.',
            confirmLabel: 'Revoke',
            destructive: true,
        });
        if (!ok) return;
        await videoApi.revokeConsent(p.id);
        setConsents((prev) => prev.filter((c) => c.player_id !== p.id));
    };

    const deleteClips = async (p: Player) => {
        const ok = await confirm({
            title: `Delete all video of ${p.first_name} ${p.last_name}?`,
            message: 'Every clip of this player is permanently deleted from storage. This cannot be undone.',
            confirmLabel: 'Delete video',
            destructive: true,
        });
        if (!ok) return;
        try {
            const { deleted } = await videoApi.deletePlayerClips(p.id);
            toast.show({ message: `Deleted ${deleted} clip(s)`, type: 'success' });
        } catch (e) {
            toast.show({ message: e instanceof Error ? e.message : 'Delete failed', type: 'error' });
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
                    submitting={busy}
                    onSubmit={saveConsent}
                    onCancel={() => setConsentFor(null)}
                />
            </ScrollView>
        );
    }

    return (
        <ScrollView contentContainerStyle={styles.content}>
            <Card style={styles.card}>
                <Card.Title title="Keep raw clips for" subtitle="Older clips are deleted automatically. Pitch data is kept." />
                <Card.Content style={styles.chips}>
                    {RETENTION_OPTIONS.map((o) => (
                        <Chip
                            key={o.label}
                            selected={retention === o.days}
                            onPress={() => setRetentionDays(o.days)}
                            style={styles.chip}
                        >
                            {o.label}
                        </Chip>
                    ))}
                </Card.Content>
            </Card>

            <Card style={styles.card}>
                <Card.Title title="Consent by player" subtitle="Clips are private to this team" />
                <Card.Content>
                    {players.map((p, i) => {
                        const c = consentByPlayer.get(p.id);
                        return (
                            <View key={p.id}>
                                {i > 0 && <Divider />}
                                <View style={styles.row}>
                                    <View style={styles.rowText}>
                                        <Text variant="bodyLarge">
                                            {p.first_name} {p.last_name}
                                        </Text>
                                        <Text
                                            variant="bodySmall"
                                            style={{ color: c ? semantic.successText : theme.colors.onSurfaceVariant }}
                                        >
                                            {c
                                                ? `Consent from ${c.guardian_name} (${RELATIONSHIP_LABEL[c.relationship]})`
                                                : 'No consent'}
                                        </Text>
                                    </View>
                                    {c ? (
                                        <Button compact onPress={() => revoke(p)} contentStyle={styles.buttonContent}>
                                            Revoke
                                        </Button>
                                    ) : (
                                        <Button
                                            compact
                                            mode="outlined"
                                            onPress={() => setConsentFor(p)}
                                            contentStyle={styles.buttonContent}
                                        >
                                            Add
                                        </Button>
                                    )}
                                    <Button
                                        compact
                                        textColor={semantic.errorText}
                                        onPress={() => deleteClips(p)}
                                        contentStyle={styles.buttonContent}
                                    >
                                        Delete video
                                    </Button>
                                </View>
                            </View>
                        );
                    })}
                </Card.Content>
            </Card>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    content: { padding: 16, gap: 16 },
    card: { borderRadius: 12 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { minHeight: 44, justifyContent: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8 },
    rowText: { flex: 1 },
    buttonContent: { minHeight: 44 },
});
