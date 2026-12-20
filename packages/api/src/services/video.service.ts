import type { PoolClient } from 'pg';
import { v4 as uuidv4 } from 'uuid';
import { query, transaction } from '../config/database';
import { getTeamAccessLevel } from '../middleware/roles';
import type {
    ClipCut,
    ClipPlaybackResponse,
    ClipUploadTarget,
    CompleteClipUploadRequest,
    CreateVideoConsentRequest,
    CreateVideoSessionRequest,
    PitchClip,
    PlateCalibration,
    StopVideoSessionRequest,
    VideoConsent,
    VideoErrorCode,
    VideoSession,
    VideoSettings,
} from '../types';
import { computeChartedWindows, isValidCut, matchBullpenPitch, ChartedPitchTiming, LoggedPitch } from '../utils/videoMerge';
import { buildClipKey, CLIP_CONTENT_TYPE, getClipStorage } from './videoStorage';

// Values duplicated from shared on purpose: the api ships without a runtime
// copy of @pitch-tracker/shared (type-only imports).
const SESSION_MODES = ['bullpen', 'merged'];
const CUT_SOURCES = ['detected', 'marked'];
const CONSENT_RELATIONSHIPS = ['parent', 'guardian', 'self_adult'];
const MAX_CUTS_PER_REQUEST = 400;
const MAX_RECORDING_MS = 6 * 60 * 60 * 1000;
// Pitches logged shortly after the camera stopped still belong to the recording.
const LOG_AFTER_STOP_GRACE_MS = 15_000;
// Postgres epoch-ms expressions for `timestamp without time zone` columns that
// were written with CURRENT_TIMESTAMP (session-local time).
const localTsToMs = (col: string) => `(EXTRACT(EPOCH FROM (${col} AT TIME ZONE current_setting('TimeZone'))) * 1000)::bigint`;

export class VideoError extends Error {
    constructor(
        message: string,
        public status: number,
        public code?: VideoErrorCode
    ) {
        super(message);
    }
}

const SESSION_COLUMNS = `id, team_id, mode, pitcher_id, bullpen_session_id, game_id, device, fps, calibration, status,
    recording_started_at_ms::float8 AS recording_started_at_ms, recording_ended_at_ms::float8 AS recording_ended_at_ms,
    created_by, started_at, ended_at`;
const CLIP_COLUMNS = `id, session_id, pitch_id, bullpen_pitch_id, pitcher_id, source, status, storage_key,
    start_ms::float8 AS start_ms, end_ms::float8 AS end_ms, size_bytes::float8 AS size_bytes, duration_ms, created_at, uploaded_at`;

const isUnit = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;

export class VideoService {
    // ------------------------------------------------------------------
    // Access
    // ------------------------------------------------------------------

    // Clips are private to the team: owners and members only. Org-level
    // read-only viewers ('org_view') do not see video.
    async assertTeamAccess(userId: string, teamId: string): Promise<void> {
        const level = await getTeamAccessLevel(userId, teamId);
        if (level !== 'owner' && level !== 'member') {
            throw new VideoError('No access to this team', 403);
        }
    }

    private async loadSession(userId: string, sessionId: string): Promise<VideoSession> {
        const res = await query(`SELECT ${SESSION_COLUMNS} FROM video_sessions WHERE id = $1`, [sessionId]);
        const session = res.rows[0] as VideoSession | undefined;
        if (!session) throw new VideoError('Video session not found', 404);
        await this.assertTeamAccess(userId, session.team_id);
        return session;
    }

    private async loadClip(userId: string, clipId: string): Promise<{ clip: PitchClip; session: VideoSession }> {
        const res = await query(`SELECT ${CLIP_COLUMNS} FROM pitch_clips WHERE id = $1`, [clipId]);
        const clip = res.rows[0] as PitchClip | undefined;
        if (!clip) throw new VideoError('Clip not found', 404);
        const session = await this.loadSession(userId, clip.session_id);
        return { clip, session };
    }

    // ------------------------------------------------------------------
    // Consent
    // ------------------------------------------------------------------

    async listConsents(userId: string, teamId: string): Promise<VideoConsent[]> {
        await this.assertTeamAccess(userId, teamId);
        const res = await query(
            `SELECT id, player_id, team_id, relationship, guardian_name, recorded_by, consented_at, revoked_at
             FROM video_consents WHERE team_id = $1 AND revoked_at IS NULL ORDER BY consented_at DESC`,
            [teamId]
        );
        return res.rows;
    }

    async recordConsent(userId: string, body: CreateVideoConsentRequest): Promise<VideoConsent> {
        if (!body?.player_id) throw new VideoError('player_id is required', 400);
        if (!CONSENT_RELATIONSHIPS.includes(body.relationship)) throw new VideoError('relationship is invalid', 400);
        const name = typeof body.guardian_name === 'string' ? body.guardian_name.trim().slice(0, 200) : '';
        if (!name) throw new VideoError('guardian_name is required', 400);
        if (body.attested !== true) throw new VideoError('Consent must be attested', 400);

        const playerRes = await query('SELECT team_id FROM players WHERE id = $1', [body.player_id]);
        if (playerRes.rows.length === 0) throw new VideoError('Player not found', 404);
        const teamId = playerRes.rows[0].team_id as string;
        await this.assertTeamAccess(userId, teamId);

        return transaction(async (client) => {
            await client.query(`UPDATE video_consents SET revoked_at = NOW() WHERE player_id = $1 AND revoked_at IS NULL`, [
                body.player_id,
            ]);
            const res = await client.query(
                `INSERT INTO video_consents (player_id, team_id, relationship, guardian_name, recorded_by)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING id, player_id, team_id, relationship, guardian_name, recorded_by, consented_at, revoked_at`,
                [body.player_id, teamId, body.relationship, name, userId]
            );
            return res.rows[0];
        });
    }

    // Revoking stops future clips; it does not delete existing ones (that is
    // deletePlayerClips, a separate, explicit action).
    async revokeConsent(userId: string, playerId: string): Promise<void> {
        const playerRes = await query('SELECT team_id FROM players WHERE id = $1', [playerId]);
        if (playerRes.rows.length === 0) throw new VideoError('Player not found', 404);
        await this.assertTeamAccess(userId, playerRes.rows[0].team_id);
        await query(`UPDATE video_consents SET revoked_at = NOW() WHERE player_id = $1 AND revoked_at IS NULL`, [playerId]);
    }

    private async consentedPlayers(playerIds: string[]): Promise<Set<string>> {
        if (playerIds.length === 0) return new Set();
        const res = await query(`SELECT player_id FROM video_consents WHERE player_id = ANY($1::uuid[]) AND revoked_at IS NULL`, [
            playerIds,
        ]);
        return new Set(res.rows.map((r: { player_id: string }) => r.player_id));
    }

    // ------------------------------------------------------------------
    // Settings (retention)
    // ------------------------------------------------------------------

    async getSettings(userId: string, teamId: string): Promise<VideoSettings> {
        await this.assertTeamAccess(userId, teamId);
        const res = await query('SELECT team_id, retention_days FROM video_settings WHERE team_id = $1', [teamId]);
        return res.rows[0] ?? { team_id: teamId, retention_days: null };
    }

    async updateSettings(userId: string, teamId: string, retentionDays: unknown): Promise<VideoSettings> {
        await this.assertTeamAccess(userId, teamId);
        const days = retentionDays == null ? null : Number(retentionDays);
        if (days !== null && (!Number.isInteger(days) || days < 1 || days > 3650)) {
            throw new VideoError('retention_days must be a whole number of days (1–3650) or null', 400);
        }
        const res = await query(
            `INSERT INTO video_settings (team_id, retention_days, updated_by, updated_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id) DO UPDATE SET retention_days = EXCLUDED.retention_days,
                 updated_by = EXCLUDED.updated_by, updated_at = NOW()
             RETURNING team_id, retention_days`,
            [teamId, days, userId]
        );
        return res.rows[0];
    }

    // ------------------------------------------------------------------
    // Sessions
    // ------------------------------------------------------------------

    async createSession(userId: string, body: CreateVideoSessionRequest): Promise<VideoSession> {
        if (!body?.team_id) throw new VideoError('team_id is required', 400);
        if (!SESSION_MODES.includes(body.mode)) throw new VideoError('mode must be "bullpen" or "merged"', 400);
        const fps = Number(body.fps);
        if (!Number.isInteger(fps) || fps < 30 || fps > 480) throw new VideoError('fps must be an integer between 30 and 480', 400);
        await this.assertTeamAccess(userId, body.team_id);

        let pitcherId: string | null = body.pitcher_id ?? null;
        let bullpenSessionId: string | null = null;
        let gameId: string | null = null;

        if (body.mode === 'bullpen') {
            if (!body.bullpen_session_id) throw new VideoError('bullpen_session_id is required in bullpen mode', 400);
            const bp = await query('SELECT team_id, pitcher_id, status FROM bullpen_sessions WHERE id = $1', [
                body.bullpen_session_id,
            ]);
            if (bp.rows.length === 0 || bp.rows[0].team_id !== body.team_id) {
                throw new VideoError('Bullpen session not found on this team', 404);
            }
            bullpenSessionId = body.bullpen_session_id;
            pitcherId = bp.rows[0].pitcher_id;
            // Consent gate: a bullpen films exactly one pitcher.
            const consented = await this.consentedPlayers([pitcherId as string]);
            if (!consented.has(pitcherId as string)) {
                throw new VideoError(
                    'Parent or guardian consent is required before recording this pitcher',
                    403,
                    'CONSENT_REQUIRED'
                );
            }
        } else {
            if (!body.game_id) throw new VideoError('game_id is required in merged mode', 400);
            const game = await query('SELECT home_team_id, away_team_id FROM games WHERE id = $1', [body.game_id]);
            const g = game.rows[0];
            if (!g || (g.home_team_id !== body.team_id && g.away_team_id !== body.team_id)) {
                throw new VideoError('Game not found on this team', 404);
            }
            gameId = body.game_id;
            // Merged mode films whoever pitches; consent is enforced per pitch
            // when cuts are made (non-consented pitchers are never cut).
        }

        const res = await query(
            `INSERT INTO video_sessions (team_id, mode, pitcher_id, bullpen_session_id, game_id, device, fps, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING ${SESSION_COLUMNS}`,
            [body.team_id, body.mode, pitcherId, bullpenSessionId, gameId, body.device?.slice(0, 120) ?? null, fps, userId]
        );
        return res.rows[0];
    }

    async getSession(userId: string, sessionId: string): Promise<VideoSession> {
        return this.loadSession(userId, sessionId);
    }

    async saveCalibration(userId: string, sessionId: string, cal: PlateCalibration): Promise<VideoSession> {
        await this.loadSession(userId, sessionId);
        const corners = cal?.plate_corners;
        if (!Array.isArray(corners) || corners.length !== 5 || !corners.every((c) => isUnit(c?.x) && isUnit(c?.y))) {
            throw new VideoError('plate_corners must be 5 points with x/y in 0..1', 400);
        }
        if (!isUnit(cal.release_point?.x) || !isUnit(cal.release_point?.y)) {
            throw new VideoError('release_point must have x/y in 0..1', 400);
        }
        const top = Number(cal.zone_top_in);
        const bottom = Number(cal.zone_bottom_in);
        if (!(bottom > 0 && top > bottom && top < 80)) throw new VideoError('zone heights are invalid', 400);
        const clean: PlateCalibration = {
            plate_corners: corners.map((c) => ({ x: c.x, y: c.y })),
            release_point: { x: cal.release_point.x, y: cal.release_point.y },
            zone_top_in: top,
            zone_bottom_in: bottom,
            frame_width: Number(cal.frame_width) || 0,
            frame_height: Number(cal.frame_height) || 0,
            calibrated_at: new Date().toISOString(),
        };
        const res = await query(`UPDATE video_sessions SET calibration = $2 WHERE id = $1 RETURNING ${SESSION_COLUMNS}`, [
            sessionId,
            JSON.stringify(clean),
        ]);
        return res.rows[0];
    }

    async stopSession(userId: string, sessionId: string, body: StopVideoSessionRequest): Promise<VideoSession> {
        const session = await this.loadSession(userId, sessionId);
        if (session.status !== 'recording') throw new VideoError('Session is not recording', 409);
        const start = Number(body?.recording_started_at_ms);
        const end = Number(body?.recording_ended_at_ms);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > MAX_RECORDING_MS) {
            throw new VideoError('Recording span is invalid', 400);
        }
        const fps = Number(body?.fps);
        const actualFps = Number.isInteger(fps) && fps >= 30 && fps <= 480 ? fps : null;
        const res = await query(
            `UPDATE video_sessions SET status = 'stopped', recording_started_at_ms = $2, recording_ended_at_ms = $3,
                 fps = COALESCE($4, fps), ended_at = NOW()
             WHERE id = $1 RETURNING ${SESSION_COLUMNS}`,
            [sessionId, Math.round(start), Math.round(end), actualFps]
        );
        return res.rows[0];
    }

    async cancelSession(userId: string, sessionId: string): Promise<VideoSession> {
        await this.loadSession(userId, sessionId);
        const res = await query(
            `UPDATE video_sessions SET status = 'cancelled', ended_at = COALESCE(ended_at, NOW()) WHERE id = $1 RETURNING ${SESSION_COLUMNS}`,
            [sessionId]
        );
        return res.rows[0];
    }

    // ------------------------------------------------------------------
    // Cuts → pending clips + upload URLs
    // ------------------------------------------------------------------

    async createCuts(userId: string, sessionId: string, cuts: ClipCut[] | undefined): Promise<ClipUploadTarget[]> {
        const session = await this.loadSession(userId, sessionId);
        if (session.status !== 'stopped' || session.recording_started_at_ms == null || session.recording_ended_at_ms == null) {
            throw new VideoError('Stop the session before cutting clips', 409, 'SESSION_NOT_STOPPED');
        }
        const recording = { start_ms: Number(session.recording_started_at_ms), end_ms: Number(session.recording_ended_at_ms) };

        let rows: { start_ms: number; end_ms: number; source: string; pitch_id: string | null; pitcher_id: string | null }[];
        if (session.mode === 'merged') {
            rows = await this.chartedCuts(session, recording);
        } else {
            if (!Array.isArray(cuts) || cuts.length === 0) throw new VideoError('cuts are required in bullpen mode', 400);
            if (cuts.length > MAX_CUTS_PER_REQUEST) throw new VideoError(`At most ${MAX_CUTS_PER_REQUEST} cuts per request`, 400);
            for (const c of cuts) {
                if (!CUT_SOURCES.includes(c?.source) || !isValidCut(c, recording)) {
                    throw new VideoError('A cut is invalid (bad source, length, or outside the recording)', 400);
                }
            }
            const consented = await this.consentedPlayers(session.pitcher_id ? [session.pitcher_id] : []);
            if (!session.pitcher_id || !consented.has(session.pitcher_id)) {
                throw new VideoError('Consent for this pitcher was revoked', 403, 'CONSENT_REQUIRED');
            }
            const existing = await query(
                `SELECT start_ms::float8 AS s, end_ms::float8 AS e FROM pitch_clips WHERE session_id = $1`,
                [sessionId]
            );
            const seen = new Set(existing.rows.map((r: { s: number; e: number }) => `${r.s}:${r.e}`));
            rows = cuts
                .map((c) => ({ start_ms: Math.round(c.start_ms), end_ms: Math.round(c.end_ms), source: c.source }))
                .filter((c) => !seen.has(`${c.start_ms}:${c.end_ms}`))
                .map((c) => ({ ...c, pitch_id: null, pitcher_id: session.pitcher_id ?? null }));
        }

        const storage = getClipStorage();
        const targets: ClipUploadTarget[] = [];
        for (const r of rows) {
            const id = uuidv4();
            const key = buildClipKey(session.team_id, session.id, id);
            const res = await query(
                `INSERT INTO pitch_clips (id, session_id, pitch_id, pitcher_id, source, status, storage_key, start_ms, end_ms)
                 VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8)
                 RETURNING ${CLIP_COLUMNS}`,
                [id, session.id, r.pitch_id, r.pitcher_id, r.source, key, r.start_ms, r.end_ms]
            );
            const signed = await storage.getUploadUrl(key, CLIP_CONTENT_TYPE);
            targets.push({
                clip: res.rows[0],
                upload_url: signed.url,
                upload_expires_at: signed.expiresAt.toISOString(),
                content_type: CLIP_CONTENT_TYPE,
            });
        }
        return targets;
    }

    private async chartedCuts(session: VideoSession, recording: { start_ms: number; end_ms: number }) {
        const res = await query(
            `SELECT p.id AS pitch_id, p.pitcher_id,
                    ${localTsToMs('p.created_at')}::float8 AS logged_at_ms,
                    (EXTRACT(EPOCH FROM pc.created_at) * 1000)::float8 AS call_sent_at_ms
             FROM pitches p
             LEFT JOIN LATERAL (
                 SELECT created_at FROM pitch_calls WHERE pitch_id = p.id ORDER BY created_at DESC LIMIT 1
             ) pc ON true
             WHERE p.game_id = $1
               AND ${localTsToMs('p.created_at')} BETWEEN $2 AND $3
               AND NOT EXISTS (SELECT 1 FROM pitch_clips c WHERE c.pitch_id = p.id)`,
            [session.game_id, recording.start_ms, recording.end_ms + LOG_AFTER_STOP_GRACE_MS]
        );
        const timings: ChartedPitchTiming[] = res.rows.map((r: Record<string, unknown>) => ({
            pitch_id: r.pitch_id as string,
            pitcher_id: (r.pitcher_id as string) ?? null,
            logged_at_ms: Number(r.logged_at_ms),
            call_sent_at_ms: r.call_sent_at_ms == null ? null : Number(r.call_sent_at_ms),
        }));
        const pitcherIds = [...new Set(timings.map((t) => t.pitcher_id).filter((id): id is string => !!id))];
        const consented = await this.consentedPlayers(pitcherIds);
        // Consent gate: pitches by players without active consent (including
        // opposing pitchers, who have no player row here) are never cut.
        return computeChartedWindows(timings, recording)
            .filter((w) => w.pitcher_id && consented.has(w.pitcher_id))
            .map((w) => ({ ...w, source: 'charted' }));
    }

    async refreshUploadUrl(userId: string, clipId: string): Promise<ClipUploadTarget> {
        const { clip } = await this.loadClip(userId, clipId);
        if (clip.status !== 'pending' || !clip.storage_key) throw new VideoError('Clip is not awaiting upload', 409);
        const signed = await getClipStorage().getUploadUrl(clip.storage_key, CLIP_CONTENT_TYPE);
        return { clip, upload_url: signed.url, upload_expires_at: signed.expiresAt.toISOString(), content_type: CLIP_CONTENT_TYPE };
    }

    // ------------------------------------------------------------------
    // Upload complete → attach to a pitch record
    // ------------------------------------------------------------------

    async completeUpload(userId: string, clipId: string, body: CompleteClipUploadRequest): Promise<PitchClip> {
        const { clip, session } = await this.loadClip(userId, clipId);
        if (clip.status !== 'pending' || !clip.storage_key) return clip; // idempotent
        const size = await getClipStorage().headObject(clip.storage_key);
        if (size == null) throw new VideoError('Upload not found in storage', 409, 'UPLOAD_MISSING');
        const durationMs = Number.isFinite(Number(body?.duration_ms)) ? Math.round(Number(body.duration_ms)) : null;

        const updated: PitchClip = await transaction(async (client) => {
            let bullpenPitchId: string | null = clip.bullpen_pitch_id ?? null;
            if (session.mode === 'bullpen' && !bullpenPitchId && session.bullpen_session_id) {
                bullpenPitchId = await this.attachBullpenPitch(client, session.bullpen_session_id, clip);
            }
            const res = await client.query(
                `UPDATE pitch_clips SET status = 'uploaded', size_bytes = $2, duration_ms = $3, uploaded_at = NOW(),
                     bullpen_pitch_id = $4
                 WHERE id = $1 RETURNING ${CLIP_COLUMNS}`,
                [clip.id, size, durationMs, bullpenPitchId]
            );
            await client.query(
                `UPDATE video_sessions SET status = 'complete'
                 WHERE id = $1 AND status = 'stopped'
                   AND NOT EXISTS (SELECT 1 FROM pitch_clips WHERE session_id = $1 AND status = 'pending')`,
                [session.id]
            );
            return res.rows[0];
        });
        return updated;
    }

    // Standalone bullpen: match a pitch someone charted in the same window,
    // otherwise create the pitch record from the video alone.
    private async attachBullpenPitch(client: PoolClient, bullpenSessionId: string, clip: PitchClip): Promise<string> {
        const nextRes = await client.query(
            `SELECT MIN(start_ms)::float8 AS next_start FROM pitch_clips WHERE session_id = $1 AND start_ms > $2`,
            [clip.session_id, clip.start_ms]
        );
        const nextStart = nextRes.rows[0]?.next_start == null ? null : Number(nextRes.rows[0].next_start);
        const candidates = await client.query(
            `SELECT bp.id, ${localTsToMs('bp.created_at')}::float8 AS logged_at_ms
             FROM bullpen_pitches bp
             WHERE bp.session_id = $1 AND NOT EXISTS (SELECT 1 FROM pitch_clips c WHERE c.bullpen_pitch_id = bp.id)`,
            [bullpenSessionId]
        );
        const unclaimed: LoggedPitch[] = candidates.rows.map((r) => ({ id: r.id as string, logged_at_ms: Number(r.logged_at_ms) }));
        const matched = matchBullpenPitch(clip, nextStart, unclaimed);
        if (matched) return matched;

        const numRes = await client.query(
            'SELECT COALESCE(MAX(pitch_number), 0) AS max_pitch FROM bullpen_pitches WHERE session_id = $1',
            [bullpenSessionId]
        );
        const created = await client.query(
            `INSERT INTO bullpen_pitches (session_id, pitch_number, pitch_type, created_at)
             VALUES ($1, $2, 'other', to_timestamp($3 / 1000.0) AT TIME ZONE current_setting('TimeZone'))
             RETURNING id`,
            [bullpenSessionId, Number(numRes.rows[0].max_pitch) + 1, clip.end_ms]
        );
        return created.rows[0].id as string;
    }

    // ------------------------------------------------------------------
    // Review / playback / delete
    // ------------------------------------------------------------------

    // Only clips from sessions recorded by teams the user belongs to — in a
    // game both teams could record, and each sees only its own video.
    async listClips(userId: string, filter: { bullpenSessionId?: string; gameId?: string }): Promise<PitchClip[]> {
        if (!filter.bullpenSessionId && !filter.gameId) throw new VideoError('bullpen_session_id or game_id is required', 400);
        const where = filter.bullpenSessionId ? 's.bullpen_session_id = $1' : 's.game_id = $1';
        const param = filter.bullpenSessionId ?? filter.gameId;

        const teamsRes = await query(`SELECT DISTINCT s.team_id FROM video_sessions s WHERE ${where}`, [param]);
        const allowed: string[] = [];
        for (const row of teamsRes.rows as { team_id: string }[]) {
            const level = await getTeamAccessLevel(userId, row.team_id);
            if (level === 'owner' || level === 'member') allowed.push(row.team_id);
        }
        if (allowed.length === 0) return [];

        const res = await query(
            `SELECT ${CLIP_COLUMNS.split(',')
                .map((c) => `c.${c.trim()}`)
                .join(', ')}
             FROM pitch_clips c JOIN video_sessions s ON s.id = c.session_id
             WHERE ${where} AND s.team_id = ANY($2::uuid[]) AND c.status IN ('uploaded', 'processing', 'done', 'failed')
             ORDER BY c.start_ms`,
            [param, allowed]
        );
        return res.rows.map((r: PitchClip) => ({ ...r, storage_key: undefined }));
    }

    async getPlayback(userId: string, clipId: string): Promise<ClipPlaybackResponse> {
        const { clip } = await this.loadClip(userId, clipId);
        if (!clip.storage_key || clip.status === 'pending' || clip.status === 'purged') {
            throw new VideoError('Clip is not available', 404);
        }
        const signed = await getClipStorage().getPlaybackUrl(clip.storage_key);
        return { url: signed.url, expires_at: signed.expiresAt.toISOString() };
    }

    async deleteClip(userId: string, clipId: string): Promise<void> {
        const { clip } = await this.loadClip(userId, clipId);
        if (clip.storage_key) await getClipStorage().deleteObject(clip.storage_key);
        await query('DELETE FROM pitch_clips WHERE id = $1', [clipId]);
    }

    // "Delete this player's video" — removes files AND clip rows.
    async deletePlayerClips(userId: string, playerId: string): Promise<{ deleted: number }> {
        const playerRes = await query('SELECT team_id FROM players WHERE id = $1', [playerId]);
        if (playerRes.rows.length === 0) throw new VideoError('Player not found', 404);
        await this.assertTeamAccess(userId, playerRes.rows[0].team_id);
        const clips = await query('SELECT id, storage_key FROM pitch_clips WHERE pitcher_id = $1', [playerId]);
        const storage = getClipStorage();
        for (const c of clips.rows as { id: string; storage_key: string | null }[]) {
            if (c.storage_key) await storage.deleteObject(c.storage_key);
        }
        await query('DELETE FROM pitch_clips WHERE pitcher_id = $1', [playerId]);
        return { deleted: clips.rows.length };
    }

    // ------------------------------------------------------------------
    // Retention sweep (runs on a timer from server.ts)
    // ------------------------------------------------------------------

    async purgeExpiredClips(): Promise<number> {
        const res = await query(
            `SELECT c.id, c.storage_key
             FROM pitch_clips c
             JOIN video_sessions s ON s.id = c.session_id
             JOIN video_settings vs ON vs.team_id = s.team_id
             WHERE vs.retention_days IS NOT NULL
               AND c.status IN ('uploaded', 'processing', 'done', 'failed')
               AND c.uploaded_at < NOW() - (vs.retention_days || ' days')::interval
             LIMIT 500`
        );
        const storage = getClipStorage();
        let purged = 0;
        for (const c of res.rows as { id: string; storage_key: string | null }[]) {
            try {
                if (c.storage_key) await storage.deleteObject(c.storage_key);
                await query(`UPDATE pitch_clips SET status = 'purged', storage_key = NULL WHERE id = $1`, [c.id]);
                purged++;
            } catch (err) {
                console.error(`[video] retention purge failed for clip ${c.id}:`, err);
            }
        }
        return purged;
    }
}

export default new VideoService();
