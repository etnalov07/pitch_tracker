-- Migration 051: Video Mode Phase 1 (record + sync, no ML)
-- One phone on the backstop records a session; the phone cuts one clip per
-- pitch, uploads it to object storage (Cloudflare R2) over Wi-Fi, and the API
-- attaches each clip to an existing pitch record:
--   mode 'bullpen' → bullpen_pitches (matched by time, or created from the clip)
--   mode 'merged'  → game pitches (window = pitch call sent → result logged)
-- Clip files never touch this server; rows hold the storage key only.
-- Plan: docs/changes/2026-12-20-video-mode-phase-1.md

-- Parent / guardian consent per player. No clip of a player is cut or stored
-- without an active (non-revoked) row here.
CREATE TABLE IF NOT EXISTS video_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    relationship VARCHAR(20) NOT NULL CHECK (relationship IN ('parent', 'guardian', 'self_adult')),
    guardian_name VARCHAR(200) NOT NULL,
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    consented_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMP WITH TIME ZONE
);

-- At most one active consent per player.
CREATE UNIQUE INDEX IF NOT EXISTS uq_video_consents_active_player
    ON video_consents(player_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_video_consents_team ON video_consents(team_id);

-- Per-team (account) retention for raw clip files. NULL = keep forever.
CREATE TABLE IF NOT EXISTS video_settings (
    team_id UUID PRIMARY KEY REFERENCES teams(id) ON DELETE CASCADE,
    retention_days INTEGER CHECK (retention_days IS NULL OR retention_days > 0),
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS video_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    mode VARCHAR(10) NOT NULL CHECK (mode IN ('bullpen', 'merged')),
    pitcher_id UUID REFERENCES players(id) ON DELETE SET NULL,
    bullpen_session_id UUID REFERENCES bullpen_sessions(id) ON DELETE SET NULL,
    game_id UUID REFERENCES games(id) ON DELETE SET NULL,
    device VARCHAR(120),
    fps INTEGER NOT NULL CHECK (fps > 0),
    calibration JSONB,
    status VARCHAR(12) NOT NULL DEFAULT 'recording'
        CHECK (status IN ('recording', 'stopped', 'complete', 'cancelled')),
    recording_started_at_ms BIGINT,
    recording_ended_at_ms BIGINT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT video_sessions_mode_target CHECK (
        (mode = 'bullpen' AND bullpen_session_id IS NOT NULL)
        OR (mode = 'merged' AND game_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_video_sessions_team ON video_sessions(team_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_sessions_game ON video_sessions(game_id);
CREATE INDEX IF NOT EXISTS idx_video_sessions_bullpen ON video_sessions(bullpen_session_id);

CREATE TABLE IF NOT EXISTS pitch_clips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES video_sessions(id) ON DELETE CASCADE,
    pitch_id UUID REFERENCES pitches(id) ON DELETE SET NULL,
    bullpen_pitch_id UUID REFERENCES bullpen_pitches(id) ON DELETE SET NULL,
    pitcher_id UUID REFERENCES players(id) ON DELETE SET NULL,
    source VARCHAR(10) NOT NULL CHECK (source IN ('charted', 'detected', 'marked')),
    status VARCHAR(12) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'uploaded', 'processing', 'done', 'failed', 'purged')),
    storage_key VARCHAR(300),
    start_ms BIGINT NOT NULL,
    end_ms BIGINT NOT NULL,
    size_bytes BIGINT,
    duration_ms INTEGER,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    uploaded_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT pitch_clips_window CHECK (end_ms > start_ms)
);

CREATE INDEX IF NOT EXISTS idx_pitch_clips_session ON pitch_clips(session_id);
CREATE INDEX IF NOT EXISTS idx_pitch_clips_pitcher ON pitch_clips(pitcher_id);
CREATE INDEX IF NOT EXISTS idx_pitch_clips_status_uploaded ON pitch_clips(status, uploaded_at);
-- One clip per pitch record.
CREATE UNIQUE INDEX IF NOT EXISTS uq_pitch_clips_pitch ON pitch_clips(pitch_id) WHERE pitch_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pitch_clips_bullpen_pitch
    ON pitch_clips(bullpen_pitch_id) WHERE bullpen_pitch_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON video_consents TO bvolante_pitch_tracker;
GRANT SELECT, INSERT, UPDATE, DELETE ON video_settings TO bvolante_pitch_tracker;
GRANT SELECT, INSERT, UPDATE, DELETE ON video_sessions TO bvolante_pitch_tracker;
GRANT SELECT, INSERT, UPDATE, DELETE ON pitch_clips TO bvolante_pitch_tracker;
