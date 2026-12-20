import { ClipPlaybackResponse, PitchClip } from '@pitch-tracker/shared';
import api from './api';

// Video Mode (Phase 1) — web is review-only: list clips and replay them.
// Recording happens on the mobile app.
export const videoService = {
    async listClips(filter: { bullpenSessionId?: string; gameId?: string }): Promise<PitchClip[]> {
        const params = filter.bullpenSessionId ? { bullpen_session_id: filter.bullpenSessionId } : { game_id: filter.gameId };
        const response = await api.get<{ clips: PitchClip[] }>('/video/clips', { params });
        return response.data.clips;
    },

    async getPlayback(clipId: string): Promise<ClipPlaybackResponse> {
        const response = await api.get<ClipPlaybackResponse>(`/video/clips/${clipId}/playback`);
        return response.data;
    },

    // pitch_id → clip_id for a game's clips.
    async clipsByPitchId(gameId: string): Promise<Map<string, string>> {
        const clips = await this.listClips({ gameId });
        return new Map(clips.filter((c) => c.pitch_id).map((c) => [c.pitch_id as string, c.id]));
    },
};
