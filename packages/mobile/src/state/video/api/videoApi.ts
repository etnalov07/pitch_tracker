import api from '../../../services/api';
import {
    ClipCut,
    ClipPlaybackResponse,
    ClipUploadTarget,
    CreateVideoConsentRequest,
    CreateVideoSessionRequest,
    CreateVideoSessionResponse,
    PitchClip,
    PlateCalibration,
    StopVideoSessionRequest,
    VideoConsent,
    VideoSession,
    VideoSettings,
} from '@pitch-tracker/shared';

export const videoApi = {
    // Consent + retention
    getTeamConsents: async (teamId: string): Promise<VideoConsent[]> => {
        const response = await api.get<{ consents: VideoConsent[] }>(`/video/consents/team/${teamId}`);
        return response.data.consents;
    },

    recordConsent: async (data: CreateVideoConsentRequest): Promise<VideoConsent> => {
        const response = await api.post<{ consent: VideoConsent }>('/video/consents', data);
        return response.data.consent;
    },

    revokeConsent: async (playerId: string): Promise<void> => {
        await api.delete(`/video/consents/player/${playerId}`);
    },

    getSettings: async (teamId: string): Promise<VideoSettings> => {
        const response = await api.get<{ settings: VideoSettings }>(`/video/settings/team/${teamId}`);
        return response.data.settings;
    },

    updateSettings: async (teamId: string, retentionDays: number | null): Promise<VideoSettings> => {
        const response = await api.put<{ settings: VideoSettings }>(`/video/settings/team/${teamId}`, {
            retention_days: retentionDays,
        });
        return response.data.settings;
    },

    deletePlayerClips: async (playerId: string): Promise<{ deleted: number }> => {
        const response = await api.delete<{ deleted: number }>(`/video/clips/player/${playerId}`);
        return response.data;
    },

    // Sessions
    createSession: async (data: CreateVideoSessionRequest): Promise<CreateVideoSessionResponse> => {
        const response = await api.post<CreateVideoSessionResponse>('/video/sessions', data);
        return response.data;
    },

    getSession: async (id: string): Promise<VideoSession> => {
        const response = await api.get<{ session: VideoSession }>(`/video/sessions/${id}`);
        return response.data.session;
    },

    saveCalibration: async (id: string, calibration: Omit<PlateCalibration, 'calibrated_at'>): Promise<VideoSession> => {
        const response = await api.put<{ session: VideoSession }>(`/video/sessions/${id}/calibration`, calibration);
        return response.data.session;
    },

    stopSession: async (id: string, data: StopVideoSessionRequest): Promise<VideoSession> => {
        const response = await api.post<{ session: VideoSession }>(`/video/sessions/${id}/stop`, data);
        return response.data.session;
    },

    cancelSession: async (id: string): Promise<VideoSession> => {
        const response = await api.post<{ session: VideoSession }>(`/video/sessions/${id}/cancel`);
        return response.data.session;
    },

    // Bullpen sends reviewed cuts; merged sends none (server uses charted windows).
    createCuts: async (id: string, cuts?: ClipCut[]): Promise<ClipUploadTarget[]> => {
        const response = await api.post<{ targets: ClipUploadTarget[] }>(`/video/sessions/${id}/cuts`, cuts ? { cuts } : {}, {
            timeout: 60000,
        });
        return response.data.targets;
    },

    // Clips
    refreshUploadUrl: async (clipId: string): Promise<ClipUploadTarget> => {
        const response = await api.post<{ target: ClipUploadTarget }>(`/video/clips/${clipId}/upload-url`);
        return response.data.target;
    },

    completeUpload: async (clipId: string, sizeBytes: number, durationMs?: number): Promise<PitchClip> => {
        const response = await api.post<{ clip: PitchClip }>(`/video/clips/${clipId}/complete`, {
            size_bytes: sizeBytes,
            duration_ms: durationMs,
        });
        return response.data.clip;
    },

    listClips: async (filter: { bullpenSessionId?: string; gameId?: string }): Promise<PitchClip[]> => {
        const params = filter.bullpenSessionId ? { bullpen_session_id: filter.bullpenSessionId } : { game_id: filter.gameId };
        const response = await api.get<{ clips: PitchClip[] }>('/video/clips', { params });
        return response.data.clips;
    },

    getPlayback: async (clipId: string): Promise<ClipPlaybackResponse> => {
        const response = await api.get<ClipPlaybackResponse>(`/video/clips/${clipId}/playback`);
        return response.data;
    },

    deleteClip: async (clipId: string): Promise<void> => {
        await api.delete(`/video/clips/${clipId}`);
    },
};
