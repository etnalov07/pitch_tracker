export { store, useAppDispatch, useAppSelector } from './store';
export type { RootState, AppDispatch } from './store';

export {
    initializeAuth,
    loginUser,
    registerUser,
    fetchUserProfile,
    logoutUser,
    clearAuthError,
    setCredentials,
} from './auth/authSlice';

export {
    fetchAllGames,
    fetchGameById,
    createGame,
    deleteGame,
    startGame,
    endGame,
    advanceInning,
    fetchCurrentGameState,
    resumeGame,
    endAtBat,
    fetchCurrentInning,
    fetchGamePitchers,
    changePitcher,
    fetchOpponentLineup,
    createOpponentLineup,
    fetchTeamPitcherRoster,
    createAtBat,
    updateAtBat,
    logPitch,
    undoLastPitch,
    recordPlay,
    updateBaseRunners,
    fetchBaseRunners,
    recordBaserunnerEvent,
    toggleHomeAway,
    clearGamesError,
    clearSelectedGame,
    setSelectedGame,
    setCurrentAtBat,
    addPitch,
    updatePitch,
    clearPitches,
    setBaseRunners,
    clearBaseRunners,
    setCurrentOpposingPitcher,
    setCurrentGameRole,
    fetchOpposingPitchers,
    createOpposingPitcher,
    deleteOpposingPitcher,
    fetchMyTeamLineup,
    createMyTeamLineup,
    setCurrentMyBatter,
} from './games/gamesSlice';

export {
    checkNetworkStatus,
    loadPendingCount,
    loadPendingActions,
    setOnlineStatus,
    setSyncing,
    setSyncError,
    setLastSyncTime,
    incrementPendingCount,
    decrementPendingCount,
    setPendingCount,
} from './offline/offlineSlice';

export {
    fetchAllTeams,
    fetchTeamById,
    createTeam,
    updateTeam,
    deleteTeam,
    fetchTeamPlayers,
    addPlayer,
    updatePlayer,
    deletePlayer,
    setPlayerPitchTypes,
    clearTeamsError,
    clearSelectedTeam,
    setSelectedTeam,
} from './teams/teamsSlice';

export {
    createInvite,
    fetchTeamInvites,
    fetchInviteByToken,
    acceptInvite,
    searchTeams,
    createJoinRequest,
    fetchMyJoinRequests,
    fetchTeamJoinRequests,
    approveJoinRequest,
    denyJoinRequest,
    clearInvitesError,
    clearSearchResults,
} from './invites/invitesSlice';

export {
    createPitchCall,
    changePitchCall,
    markCallTransmitted,
    logCallResult,
    fetchGameCalls,
    fetchActiveCall,
    fetchCallGameSummary,
    fetchGameAnalytics,
    clearPitchCalling,
    clearPitchCallingError,
} from './pitchCalling/pitchCallingSlice';

export {
    fetchPerformanceSummary,
    fetchPitcherSummaries,
    fetchGamePitcherSummaries,
    regenerateNarrative,
    fetchBatterBreakdown,
    clearPerformanceSummary,
    clearPerformanceSummaryError,
} from './performanceSummary/performanceSummarySlice';

export {
    initializeSettings,
    setPitchCallingEnabled,
    setVelocityEnabled,
    setThemeMode,
    setRadarEnabled,
    setRadarDevice,
} from './settings/settingsSlice';
export type { ThemeMode } from './settings/settingsSlice';

export {
    fetchOpponents,
    fetchOpponentById,
    createOpponent,
    addOpponentPitcher,
    updateOpponentPitcher,
    deleteOpponentPitcher,
    addOpponentBatter,
    updateOpponentBatter,
    deleteOpponentBatter,
    clearOpponentsError,
    clearSelectedOpponent,
} from './opponents/opponentsSlice';

export {
    createBullpenSession,
    fetchBullpenSession,
    fetchBullpenSessions,
    endBullpenSession,
    logBullpenPitch,
    fetchSessionPitches,
    fetchSessionSummary,
    fetchTeamPlans,
    fetchPlan,
    fetchPitcherAssignments,
    clearCurrentSession,
    clearBullpenError,
    addBullpenPitch,
    clearCurrentPlan,
} from './bullpen/bullpenSlice';

export { loadUploadQueue, enqueueClipUploads, processUploadQueue, clearVideoError } from './video/videoSlice';
export type { UploadItem, VideoState } from './video/videoSlice';
export { videoApi } from './video/api/videoApi';
