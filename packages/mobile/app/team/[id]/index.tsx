import React, { useEffect, useCallback, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, Alert } from 'react-native';
import { Text, Card, FAB, Portal, Divider, Button, useTheme } from 'react-native-paper';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import * as Haptics from '../../../src/utils/haptics';
import { useAppSelector, useAppDispatch, fetchTeamById, fetchTeamPlayers, deletePlayer } from '../../../src/state';
import { useDeviceType } from '../../../src/hooks/useDeviceType';
import { LoadingScreen, EmptyState, TwoColumnLayout } from '../../../src/components/common';
import { AddPlayerModal, PlayerListItem } from '../../../src/components/team';
import { PlayerWithPitchTypes } from '@pitch-tracker/shared';

export default function TeamDetailScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const router = useRouter();
    const theme = useTheme();
    const dispatch = useAppDispatch();
    const { isTablet } = useDeviceType();

    const {
        selectedTeam,
        selectedTeamAccessLevel,
        players: rawPlayers,
        loading,
        playersLoading,
    } = useAppSelector((state) => state.teams);
    const players = rawPlayers || [];
    // Org member viewing a team they aren't on — read-only mode.
    const readOnly = selectedTeamAccessLevel === 'org_view';
    const [modalVisible, setModalVisible] = useState(false);
    const [editingPlayer, setEditingPlayer] = useState<PlayerWithPitchTypes | null>(null);

    const loadData = useCallback(() => {
        if (id) {
            dispatch(fetchTeamById(id));
            dispatch(fetchTeamPlayers(id));
        }
    }, [id, dispatch]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleEditPlayer = (player: PlayerWithPitchTypes) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setEditingPlayer(player);
        setModalVisible(true);
    };

    const handleDeletePlayer = (player: PlayerWithPitchTypes) => {
        Alert.alert('Remove Player', `Are you sure you want to remove ${player.first_name} ${player.last_name} from the roster?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Remove',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await dispatch(deletePlayer(player.id)).unwrap();
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    } catch {
                        Alert.alert('Error', 'Failed to remove player');
                    }
                },
            },
        ]);
    };

    const handleModalDismiss = () => {
        setModalVisible(false);
        setEditingPlayer(null);
        loadData();
    };

    const pitchers = players.filter((p) => p.primary_position === 'P' || p.secondary_position === 'P');
    const fieldPlayers = players.filter((p) => p.primary_position !== 'P' && p.secondary_position !== 'P');

    if (loading && !selectedTeam) {
        return <LoadingScreen message="Loading team..." />;
    }

    const renderRosterTable = (title: string, playerList: PlayerWithPitchTypes[]) => {
        if (playerList.length === 0) return null;

        return (
            <View style={styles.section}>
                <Text variant="titleMedium" style={[styles.sectionTitle, { color: theme.colors.onBackground }]}>
                    {title} ({playerList.length})
                </Text>
                <Card style={styles.rosterCard}>
                    <View style={[styles.rosterHeader, { backgroundColor: theme.colors.surfaceVariant }]}>
                        <Text style={[styles.rosterHeaderText, styles.rosterJersey, { color: theme.colors.onSurfaceVariant }]}>
                            #
                        </Text>
                        <Text style={[styles.rosterHeaderText, styles.rosterNameCol, { color: theme.colors.onSurfaceVariant }]}>
                            Name
                        </Text>
                        <Text
                            style={[
                                styles.rosterHeaderText,
                                { minWidth: 52, textAlign: 'center', color: theme.colors.onSurfaceVariant },
                            ]}
                        >
                            Pos
                        </Text>
                        <View style={{ width: 68 }} />
                    </View>
                    <Divider />
                    {playerList.map((player, idx) => (
                        <React.Fragment key={player.id}>
                            <PlayerListItem
                                player={player}
                                onEdit={handleEditPlayer}
                                onDelete={handleDeletePlayer}
                                readOnly={readOnly}
                            />
                            {idx < playerList.length - 1 && <Divider />}
                        </React.Fragment>
                    ))}
                </Card>
            </View>
        );
    };

    const teamInfoCardEl = (
        <Card style={styles.teamInfoCard}>
            <Card.Content>
                <Text variant="headlineSmall">{selectedTeam?.name}</Text>
                {(selectedTeam?.team_type || selectedTeam?.season || selectedTeam?.year) && (
                    <Text variant="bodyMedium" style={[styles.teamSeason, { color: theme.colors.onSurfaceVariant }]}>
                        {[
                            selectedTeam?.team_type === 'high_school'
                                ? 'High School'
                                : selectedTeam?.team_type === 'travel'
                                  ? 'Travel'
                                  : selectedTeam?.team_type === 'club'
                                    ? 'Club'
                                    : selectedTeam?.team_type === 'college'
                                      ? 'College'
                                      : '',
                            selectedTeam?.season && selectedTeam?.year
                                ? `${selectedTeam.season} ${selectedTeam.year}`
                                : selectedTeam?.season || (selectedTeam?.year ? `${selectedTeam.year}` : ''),
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                    </Text>
                )}
                <View style={styles.teamStats}>
                    <View style={styles.stat}>
                        <Text variant="titleLarge" style={{ color: theme.colors.primary }}>
                            {players.length}
                        </Text>
                        <Text variant="bodySmall">Players</Text>
                    </View>
                    <View style={styles.stat}>
                        <Text variant="titleLarge" style={{ color: theme.colors.primary }}>
                            {pitchers.length}
                        </Text>
                        <Text variant="bodySmall">Pitchers</Text>
                    </View>
                    <View style={styles.stat}>
                        <Text variant="titleLarge" style={{ color: theme.colors.primary }}>
                            {fieldPlayers.length}
                        </Text>
                        <Text variant="bodySmall">Position</Text>
                    </View>
                </View>
            </Card.Content>
        </Card>
    );

    const actionButtonsEl = (
        <>
            <Button
                mode="contained"
                icon="baseball-bat"
                onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    router.push(`/bullpen/new?teamId=${id}` as any);
                }}
                style={styles.bullpenButton}
                contentStyle={styles.bullpenButtonContent}
            >
                Start Bullpen Session
            </Button>

            <Button
                mode="outlined"
                icon="clipboard-text"
                onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    router.push(`/team/${id}/scouting` as any);
                }}
                style={styles.bullpenButton}
                contentStyle={styles.bullpenButtonContent}
            >
                Scouting Reports
            </Button>

            <Button
                mode="outlined"
                icon="account-group"
                onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    router.push(`/team/${id}/opponents` as any);
                }}
                style={styles.bullpenButton}
                contentStyle={styles.bullpenButtonContent}
            >
                Opponent Teams
            </Button>

            {!readOnly && (
                <Button
                    mode="outlined"
                    icon="video-account"
                    onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        router.push(`/team/${id}/video-privacy` as any);
                    }}
                    style={styles.bullpenButton}
                    contentStyle={styles.bullpenButtonContent}
                >
                    Video privacy
                </Button>
            )}

            {readOnly && (
                <Card style={[styles.bullpenButton, { backgroundColor: theme.colors.surfaceVariant, padding: 12 }]}>
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}>
                        View-only — you can browse this team because it&apos;s in your organization, but you can&apos;t make
                        changes.
                    </Text>
                </Card>
            )}
        </>
    );

    const rosterTablesEl = (
        <>
            {renderRosterTable('Pitchers', pitchers)}
            {renderRosterTable('Position Players', fieldPlayers)}

            {players.length === 0 && !playersLoading && !readOnly && (
                <EmptyState
                    icon="account-plus-outline"
                    title="No Players Yet"
                    message="Add players to your roster"
                    actionLabel="Add Player"
                    onAction={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                        setModalVisible(true);
                    }}
                />
            )}
        </>
    );

    const refreshControl = <RefreshControl refreshing={loading || playersLoading} onRefresh={loadData} />;

    return (
        <>
            <Stack.Screen
                options={{
                    title: selectedTeam?.name || 'Team',
                    headerBackTitle: 'Teams',
                }}
            />
            <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
                {/* iPad (landscape-locked): team info + actions in a left rail, roster
                    on the right (web-parity). Phone keeps the single stacked scroll. */}
                {isTablet ? (
                    <TwoColumnLayout
                        sidebar={
                            <ScrollView contentContainerStyle={styles.scrollContent}>
                                {teamInfoCardEl}
                                {actionButtonsEl}
                            </ScrollView>
                        }
                    >
                        <ScrollView contentContainerStyle={styles.scrollContent} refreshControl={refreshControl}>
                            {rosterTablesEl}
                        </ScrollView>
                    </TwoColumnLayout>
                ) : (
                    <ScrollView contentContainerStyle={styles.scrollContent} refreshControl={refreshControl}>
                        {teamInfoCardEl}
                        {actionButtonsEl}
                        {rosterTablesEl}
                    </ScrollView>
                )}

                {!readOnly && (
                    <FAB
                        icon="account-plus"
                        style={[styles.fab, { backgroundColor: theme.colors.primary }]}
                        color={theme.colors.onPrimary}
                        onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                            setEditingPlayer(null);
                            setModalVisible(true);
                        }}
                        label={isTablet ? 'Add Player' : undefined}
                    />
                )}

                <Portal>
                    <AddPlayerModal
                        visible={modalVisible}
                        onDismiss={handleModalDismiss}
                        teamId={id!}
                        isTablet={isTablet}
                        editingPlayer={editingPlayer}
                    />
                </Portal>
            </View>
        </>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    scrollContent: {
        padding: 16,
        paddingBottom: 80,
    },
    teamInfoCard: {
        marginBottom: 16,
    },
    teamSeason: {
        marginTop: 4,
    },
    teamStats: {
        flexDirection: 'row',
        marginTop: 16,
        gap: 32,
    },
    stat: {
        alignItems: 'center',
    },
    section: {
        marginBottom: 20,
    },
    sectionTitle: {
        marginBottom: 8,
    },
    rosterCard: {
        overflow: 'hidden',
    },
    rosterHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 8,
        paddingHorizontal: 12,
    },
    rosterHeaderText: {
        fontSize: 12,
        fontWeight: '600',
        textTransform: 'uppercase',
    },
    rosterJersey: {
        width: 40,
    },
    rosterNameCol: {
        flex: 1,
    },
    bullpenButton: {
        marginBottom: 16,
    },
    bullpenButtonContent: {
        paddingVertical: 6,
    },
    fab: {
        position: 'absolute',
        right: 16,
        bottom: 16,
    },
});
