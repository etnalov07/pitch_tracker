--
-- PostgreSQL database dump
--

\restrict btDHGkLfVf7zmcW4kQjCc8rL3pUoNrpetvz2uRL05mQeAbqcoT0VBmugaOW6kGm

-- Dumped from database version 16.13
-- Dumped by pg_dump version 16.13

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: gen_random_uuid(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.gen_random_uuid() RETURNS uuid
    LANGUAGE sql
    AS $$
            SELECT md5(random()::text || clock_timestamp()::text)::uuid;
        $$;


--
-- Name: notify_game_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_game_update() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    msg_type TEXT;
BEGIN
    IF TG_TABLE_NAME = 'pitches' THEN
        msg_type := 'pitch_logged';
    ELSE
        msg_type := 'at_bat_ended';
    END IF;
    PERFORM pg_notify(
        'game_' || NEW.game_id::text,
        json_build_object('type', msg_type, 'id', NEW.id::text, 'game_id', NEW.game_id::text)::text
    );
    RETURN NEW;
END;
$$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    AS $$

BEGIN

    NEW.updated_at = CURRENT_TIMESTAMP;

    RETURN NEW;

END;

$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_user_id uuid NOT NULL,
    actor_role character varying(16) NOT NULL,
    organization_id uuid,
    action character varying(64) NOT NULL,
    target_table character varying(64),
    target_id uuid,
    payload jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admin_audit_actor_role_check CHECK (((actor_role)::text = ANY ((ARRAY['super'::character varying, 'org_owner'::character varying, 'org_admin'::character varying])::text[])))
);


--
-- Name: at_bats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.at_bats (
    id uuid NOT NULL,
    game_id uuid NOT NULL,
    inning_id uuid NOT NULL,
    batter_id uuid,
    pitcher_id uuid,
    batting_order integer,
    balls integer DEFAULT 0,
    strikes integer DEFAULT 0,
    outs_before integer NOT NULL,
    outs_after integer NOT NULL,
    result character varying(50),
    rbi integer DEFAULT 0,
    runs_scored integer DEFAULT 0,
    ab_start_time timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    ab_end_time timestamp without time zone,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    opponent_batter_id uuid,
    opposing_pitcher_id uuid
);


--
-- Name: auth_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    email character varying(255),
    event_type character varying(48) NOT NULL,
    ip_address character varying(64),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: baserunner_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.baserunner_events (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    inning_id uuid NOT NULL,
    at_bat_id uuid,
    event_type character varying(50) NOT NULL,
    runner_base character varying(10) NOT NULL,
    out_recorded boolean DEFAULT true,
    outs_before integer NOT NULL,
    outs_after integer NOT NULL,
    notes text,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    runner_to_base character varying(10),
    CONSTRAINT baserunner_events_base_check CHECK (((runner_base)::text = ANY ((ARRAY['first'::character varying, 'second'::character varying, 'third'::character varying, 'home'::character varying])::text[]))),
    CONSTRAINT baserunner_events_to_base_check CHECK (((runner_to_base IS NULL) OR ((runner_to_base)::text = ANY ((ARRAY['first'::character varying, 'second'::character varying, 'third'::character varying, 'home'::character varying])::text[])))),
    CONSTRAINT baserunner_events_type_check CHECK (((event_type)::text = ANY ((ARRAY['caught_stealing'::character varying, 'pickoff'::character varying, 'interference'::character varying, 'passed_runner'::character varying, 'appeal_out'::character varying, 'other'::character varying, 'stolen_base'::character varying, 'wild_pitch'::character varying, 'passed_ball'::character varying, 'balk'::character varying, 'thrown_out_advancing'::character varying, 'advance_on_throw'::character varying])::text[])))
);


--
-- Name: batter_scouting_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.batter_scouting_notes (
    id uuid NOT NULL,
    profile_id uuid NOT NULL,
    note_text text NOT NULL,
    created_by uuid,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: batter_scouting_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.batter_scouting_profiles (
    id uuid NOT NULL,
    team_id uuid,
    opponent_team_name character varying(255) NOT NULL,
    player_name character varying(200) NOT NULL,
    normalized_name character varying(200) NOT NULL,
    bats character varying(10) DEFAULT 'R'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    opponent_team_id uuid,
    jersey_number integer
);


--
-- Name: batter_tendencies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.batter_tendencies (
    id uuid NOT NULL,
    profile_id uuid NOT NULL,
    total_pitches_seen integer DEFAULT 0,
    total_at_bats integer DEFAULT 0,
    pitches_outside_zone integer DEFAULT 0,
    swings_outside_zone integer DEFAULT 0,
    chase_rate numeric(5,4),
    pitches_inside_zone integer DEFAULT 0,
    takes_inside_zone integer DEFAULT 0,
    watch_rate numeric(5,4),
    early_count_pitches integer DEFAULT 0,
    early_count_swings integer DEFAULT 0,
    early_count_rate numeric(5,4),
    first_pitches integer DEFAULT 0,
    first_pitch_takes integer DEFAULT 0,
    first_pitch_take_rate numeric(5,4),
    breaking_outside integer DEFAULT 0,
    breaking_outside_swings integer DEFAULT 0,
    breaking_chase_rate numeric(5,4),
    zone_tendencies jsonb,
    last_calculated_at timestamp without time zone,
    is_stale boolean DEFAULT true,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: bullpen_pitches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bullpen_pitches (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    pitch_number integer NOT NULL,
    pitch_type character varying(20) NOT NULL,
    target_x numeric(6,4),
    target_y numeric(6,4),
    actual_x numeric(6,4),
    actual_y numeric(6,4),
    velocity numeric(5,1),
    result character varying(20),
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT bullpen_pitches_result_check CHECK (((result IS NULL) OR ((result)::text = ANY ((ARRAY['ball'::character varying, 'called_strike'::character varying, 'swinging_strike'::character varying, 'foul'::character varying])::text[]))))
);


--
-- Name: bullpen_plan_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bullpen_plan_assignments (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    plan_id uuid NOT NULL,
    pitcher_id uuid NOT NULL,
    assigned_by uuid,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: bullpen_plan_pitches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bullpen_plan_pitches (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    plan_id uuid NOT NULL,
    sequence integer NOT NULL,
    pitch_type character varying(20) NOT NULL,
    target_x numeric(6,4),
    target_y numeric(6,4),
    instruction text
);


--
-- Name: bullpen_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bullpen_plans (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    created_by uuid,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    max_pitches integer
);


--
-- Name: bullpen_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bullpen_sessions (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    pitcher_id uuid NOT NULL,
    date date DEFAULT CURRENT_DATE NOT NULL,
    intensity character varying(10) DEFAULT 'medium'::character varying NOT NULL,
    notes text,
    plan_id uuid,
    status character varying(20) DEFAULT 'in_progress'::character varying NOT NULL,
    created_by uuid,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT bullpen_sessions_intensity_check CHECK (((intensity)::text = ANY (ARRAY[('low'::character varying)::text, ('medium'::character varying)::text, ('high'::character varying)::text]))),
    CONSTRAINT bullpen_sessions_status_check CHECK (((status)::text = ANY (ARRAY[('in_progress'::character varying)::text, ('completed'::character varying)::text, ('cancelled'::character varying)::text])))
);


--
-- Name: email_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_verifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: game_pitchers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_pitchers (
    id uuid NOT NULL,
    game_id uuid NOT NULL,
    player_id uuid NOT NULL,
    pitching_order integer NOT NULL,
    inning_entered integer DEFAULT 1 NOT NULL,
    inning_exited integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT game_pitchers_pitching_order_check CHECK ((pitching_order >= 1))
);


--
-- Name: game_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_roles (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    game_id uuid NOT NULL,
    role character varying(20) NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT game_roles_role_check CHECK (((role)::text = ANY (ARRAY[('charter'::character varying)::text, ('viewer'::character varying)::text])))
);


--
-- Name: games; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.games (
    id uuid NOT NULL,
    home_team_id uuid NOT NULL,
    away_team_id uuid,
    game_date date NOT NULL,
    game_time time without time zone,
    location character varying(255),
    status character varying(50) DEFAULT 'scheduled'::character varying,
    home_score integer DEFAULT 0,
    away_score integer DEFAULT 0,
    current_inning integer DEFAULT 1,
    inning_half character varying(10) DEFAULT 'top'::character varying,
    created_by uuid NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    opponent_name character varying(255),
    base_runners jsonb DEFAULT '{"first": false, "third": false, "second": false}'::jsonb,
    is_home_game boolean DEFAULT true NOT NULL,
    lineup_size integer DEFAULT 9 NOT NULL,
    total_innings integer DEFAULT 7 NOT NULL,
    shake_count integer DEFAULT 0 NOT NULL,
    charting_mode character varying(20) DEFAULT 'our_pitcher'::character varying NOT NULL,
    scouting_home_team text,
    opponent_team_id uuid,
    scouting_focus character varying(8) DEFAULT 'both'::character varying,
    age_division character varying(10),
    sanction character varying(8),
    CONSTRAINT games_age_division_check CHECK (((age_division IS NULL) OR ((age_division)::text = ANY ((ARRAY['8U'::character varying, '10U'::character varying, '12U'::character varying, '14U'::character varying, '16U'::character varying, '18U'::character varying])::text[])))),
    CONSTRAINT games_charting_mode_check CHECK (((charting_mode)::text = ANY ((ARRAY['our_pitcher'::character varying, 'opp_pitcher'::character varying, 'both'::character varying, 'scouting'::character varying, 'scrimmage'::character varying])::text[]))),
    CONSTRAINT games_inning_half_check CHECK (((inning_half)::text = ANY (ARRAY[('top'::character varying)::text, ('bottom'::character varying)::text]))),
    CONSTRAINT games_sanction_check CHECK (((sanction IS NULL) OR ((sanction)::text = ANY ((ARRAY['PG'::character varying, 'PBR'::character varying, 'HS'::character varying, 'NONE'::character varying])::text[])))),
    CONSTRAINT games_status_check CHECK (((status)::text = ANY (ARRAY[('scheduled'::character varying)::text, ('in_progress'::character varying)::text, ('completed'::character varying)::text, ('cancelled'::character varying)::text])))
);


--
-- Name: innings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.innings (
    id uuid NOT NULL,
    game_id uuid NOT NULL,
    inning_number integer NOT NULL,
    half character varying(10) NOT NULL,
    batting_team_id uuid NOT NULL,
    pitching_team_id uuid NOT NULL,
    runs_scored integer DEFAULT 0,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    is_opponent_batting boolean DEFAULT false,
    CONSTRAINT innings_half_check CHECK (((half)::text = ANY (ARRAY[('top'::character varying)::text, ('bottom'::character varying)::text])))
);


--
-- Name: invites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invites (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    token character varying(128) NOT NULL,
    team_id uuid NOT NULL,
    player_id uuid,
    invited_by uuid NOT NULL,
    invited_email character varying(255),
    role character varying(20) DEFAULT 'player'::character varying NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    accepted_by uuid,
    accepted_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT invites_role_check CHECK (((role)::text = ANY (ARRAY[('owner'::character varying)::text, ('coach'::character varying)::text, ('assistant'::character varying)::text, ('player'::character varying)::text]))),
    CONSTRAINT invites_status_check CHECK (((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('accepted'::character varying)::text, ('expired'::character varying)::text, ('revoked'::character varying)::text])))
);


--
-- Name: join_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.join_requests (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    user_id uuid NOT NULL,
    message text,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    reviewed_by uuid,
    linked_player_id uuid,
    reviewed_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT join_requests_status_check CHECK (((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('approved'::character varying)::text, ('denied'::character varying)::text])))
);


--
-- Name: my_team_lineup; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.my_team_lineup (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    player_id uuid NOT NULL,
    batting_order integer NOT NULL,
    "position" character varying(10),
    is_starter boolean DEFAULT true NOT NULL,
    replaced_by_id uuid,
    inning_entered integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT my_team_lineup_batting_order_check CHECK (((batting_order >= 1) AND (batting_order <= 20)))
);


--
-- Name: opponent_lineup; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opponent_lineup (
    id uuid NOT NULL,
    game_id uuid NOT NULL,
    player_name character varying(200) NOT NULL,
    batting_order integer NOT NULL,
    "position" character varying(20),
    bats character varying(10) DEFAULT 'R'::character varying,
    is_starter boolean DEFAULT true,
    replaced_by_id uuid,
    inning_entered integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    team_side text,
    CONSTRAINT opponent_lineup_bats_check CHECK (((bats)::text = ANY (ARRAY[('R'::character varying)::text, ('L'::character varying)::text, ('S'::character varying)::text]))),
    CONSTRAINT opponent_lineup_batting_order_check CHECK (((batting_order >= 1) AND (batting_order <= 15))),
    CONSTRAINT opponent_lineup_team_side_check CHECK ((team_side = ANY (ARRAY['home'::text, 'away'::text])))
);


--
-- Name: opponent_lineup_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opponent_lineup_profiles (
    opponent_lineup_id uuid NOT NULL,
    profile_id uuid NOT NULL
);


--
-- Name: opponent_pitcher_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opponent_pitcher_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    opponent_team_id uuid NOT NULL,
    team_id uuid NOT NULL,
    pitcher_name text NOT NULL,
    normalized_name text NOT NULL,
    jersey_number integer,
    throws character(1) DEFAULT 'R'::bpchar NOT NULL,
    games_pitched integer DEFAULT 0 NOT NULL,
    last_seen_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: opponent_pitcher_tendencies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opponent_pitcher_tendencies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    total_pitches integer DEFAULT 0 NOT NULL,
    total_at_bats integer DEFAULT 0 NOT NULL,
    strike_percentage numeric(5,2),
    first_pitch_strike_pct numeric(5,2),
    fastball_pct numeric(5,2),
    offspeed_pct numeric(5,2),
    breaking_pct numeric(5,2),
    early_count_fastball_pct numeric(5,2),
    two_strike_offspeed_pct numeric(5,2),
    pitch_mix jsonb DEFAULT '{}'::jsonb NOT NULL,
    zone_tendencies jsonb DEFAULT '{}'::jsonb NOT NULL,
    last_calculated_at timestamp with time zone,
    is_stale boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: opponent_teams; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opponent_teams (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    name text NOT NULL,
    normalized_name text NOT NULL,
    city text,
    state text,
    level text,
    notes text,
    games_played integer DEFAULT 0 NOT NULL,
    last_game_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: opposing_pitchers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opposing_pitchers (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    team_name character varying(100) NOT NULL,
    pitcher_name character varying(100) NOT NULL,
    jersey_number smallint,
    throws character(1) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    team_side text,
    profile_id uuid,
    CONSTRAINT opposing_pitchers_team_side_check CHECK ((team_side = ANY (ARRAY['home'::text, 'away'::text]))),
    CONSTRAINT opposing_pitchers_throws_check CHECK ((throws = ANY (ARRAY['R'::bpchar, 'L'::bpchar])))
);


--
-- Name: organization_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organization_members (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role character varying(20) DEFAULT 'coach'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT organization_members_role_check CHECK (((role)::text = ANY (ARRAY[('owner'::character varying)::text, ('admin'::character varying)::text, ('coach'::character varying)::text])))
);


--
-- Name: organizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organizations (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    slug character varying(100) NOT NULL,
    description text,
    logo_path character varying(500),
    primary_color character varying(7),
    secondary_color character varying(7),
    created_by uuid NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: password_resets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_resets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: performance_summaries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.performance_summaries (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    source_type character varying(32) NOT NULL,
    source_id uuid,
    pitcher_id uuid,
    team_id uuid NOT NULL,
    narrative text,
    narrative_generated_at timestamp with time zone,
    total_pitches integer DEFAULT 0 NOT NULL,
    strikes integer DEFAULT 0 NOT NULL,
    balls integer DEFAULT 0 NOT NULL,
    strike_percentage numeric(5,2) DEFAULT 0,
    target_accuracy_percentage numeric(5,2),
    batters_faced integer,
    innings_pitched numeric(4,1),
    runs_allowed integer,
    hits_allowed integer,
    intensity character varying(10),
    plan_name character varying(255),
    metrics jsonb DEFAULT '[]'::jsonb NOT NULL,
    pitch_type_breakdown jsonb DEFAULT '[]'::jsonb NOT NULL,
    highlights jsonb DEFAULT '[]'::jsonb NOT NULL,
    concerns jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    window_key character varying(16),
    CONSTRAINT performance_summaries_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['game'::character varying, 'bullpen'::character varying, 'scouting'::character varying, 'team_offense'::character varying, 'pitcher_report'::character varying])::text[])))
);


--
-- Name: pitch_calls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pitch_calls (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    at_bat_id uuid,
    team_id uuid NOT NULL,
    pitcher_id uuid,
    batter_id uuid,
    opponent_batter_id uuid,
    call_number integer NOT NULL,
    pitch_type character varying(20),
    zone character varying(20),
    is_change boolean DEFAULT false NOT NULL,
    original_call_id uuid,
    result character varying(20),
    pitch_id uuid,
    bt_transmitted boolean DEFAULT false NOT NULL,
    called_by uuid NOT NULL,
    inning integer,
    balls_before integer DEFAULT 0 NOT NULL,
    strikes_before integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    result_logged_at timestamp with time zone,
    category character varying(20) DEFAULT 'pitch'::character varying NOT NULL,
    situational_type character varying(30),
    pickoff_base character varying(5),
    CONSTRAINT pitch_calls_result_check CHECK (((result IS NULL) OR ((result)::text = ANY ((ARRAY['called_strike'::character varying, 'swinging_strike'::character varying, 'ball'::character varying, 'foul'::character varying, 'in_play'::character varying, 'hit_by_pitch'::character varying])::text[]))))
);


--
-- Name: pitcher_pitch_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pitcher_pitch_types (
    id uuid NOT NULL,
    player_id uuid NOT NULL,
    pitch_type character varying(50) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: pitches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pitches (
    id uuid NOT NULL,
    at_bat_id uuid NOT NULL,
    game_id uuid NOT NULL,
    pitcher_id uuid,
    batter_id uuid,
    pitch_number integer NOT NULL,
    pitch_type character varying(50) NOT NULL,
    velocity numeric(5,2),
    location_x numeric(5,4),
    location_y numeric(5,4),
    zone character varying(20),
    balls_before integer NOT NULL,
    strikes_before integer NOT NULL,
    pitch_result character varying(50) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    opponent_batter_id uuid,
    target_location_x numeric(5,4),
    target_location_y numeric(5,4),
    target_zone character varying(20),
    team_side character varying(20),
    prev_state jsonb,
    CONSTRAINT pitches_team_side_check CHECK (((team_side)::text = ANY (ARRAY[('our_team'::character varying)::text, ('opponent'::character varying)::text])))
);


--
-- Name: players; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.players (
    id uuid NOT NULL,
    team_id uuid NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100) NOT NULL,
    jersey_number character varying(10),
    primary_position character varying(50) NOT NULL,
    bats character varying(10),
    throws character varying(10),
    is_active boolean DEFAULT true,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    user_id uuid,
    secondary_position character varying(50),
    CONSTRAINT players_bats_check CHECK (((bats)::text = ANY (ARRAY[('R'::character varying)::text, ('L'::character varying)::text, ('S'::character varying)::text]))),
    CONSTRAINT players_throws_check CHECK (((throws)::text = ANY (ARRAY[('R'::character varying)::text, ('L'::character varying)::text])))
);


--
-- Name: plays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plays (
    id uuid NOT NULL,
    pitch_id uuid NOT NULL,
    at_bat_id uuid NOT NULL,
    contact_type character varying(50) NOT NULL,
    contact_quality character varying(50),
    hit_direction character varying(50),
    field_location character varying(50),
    hit_depth character varying(50),
    hit_result character varying(50),
    out_type character varying(50),
    fielded_by_position character varying(20),
    is_error boolean DEFAULT false,
    is_out boolean NOT NULL,
    runs_scored integer DEFAULT 0,
    notes text,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT plays_contact_quality_check CHECK (((contact_quality)::text = ANY (ARRAY[('hard'::character varying)::text, ('medium'::character varying)::text, ('soft'::character varying)::text, ('weak'::character varying)::text]))),
    CONSTRAINT plays_contact_type_check CHECK (((contact_type)::text = ANY (ARRAY[('ground_ball'::character varying)::text, ('fly_ball'::character varying)::text, ('line_drive'::character varying)::text, ('pop_up'::character varying)::text, ('bunt'::character varying)::text]))),
    CONSTRAINT plays_field_location_check CHECK (((field_location)::text = ANY (ARRAY[('left_field_line'::character varying)::text, ('left_field'::character varying)::text, ('left_center_gap'::character varying)::text, ('center_field'::character varying)::text, ('right_center_gap'::character varying)::text, ('right_field'::character varying)::text, ('right_field_line'::character varying)::text, ('infield_left'::character varying)::text, ('infield_middle'::character varying)::text, ('infield_right'::character varying)::text, ('foul_territory'::character varying)::text]))),
    CONSTRAINT plays_hit_depth_check CHECK (((hit_depth)::text = ANY (ARRAY[('infield'::character varying)::text, ('shallow_outfield'::character varying)::text, ('medium_outfield'::character varying)::text, ('deep_outfield'::character varying)::text, ('warning_track'::character varying)::text]))),
    CONSTRAINT plays_hit_direction_check CHECK (((hit_direction)::text = ANY (ARRAY[('pull_side'::character varying)::text, ('center'::character varying)::text, ('opposite_field'::character varying)::text])))
);


--
-- Name: scouting_report_batters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scouting_report_batters (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    report_id uuid NOT NULL,
    player_name character varying(200) NOT NULL,
    jersey_number integer,
    batting_order integer,
    bats character varying(10) DEFAULT 'R'::character varying,
    notes text,
    zone_weakness jsonb,
    pitch_vulnerabilities jsonb,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT scouting_report_batters_bats_check CHECK (((bats)::text = ANY (ARRAY[('R'::character varying)::text, ('L'::character varying)::text, ('S'::character varying)::text])))
);


--
-- Name: scouting_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scouting_reports (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    opponent_name character varying(255) NOT NULL,
    game_id uuid,
    game_date date,
    notes text,
    steal_frequency character varying(10),
    bunt_frequency character varying(10),
    hit_and_run_frequency character varying(10),
    created_by uuid,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT scouting_reports_bunt_check CHECK (((bunt_frequency IS NULL) OR ((bunt_frequency)::text = ANY (ARRAY[('low'::character varying)::text, ('medium'::character varying)::text, ('high'::character varying)::text])))),
    CONSTRAINT scouting_reports_hitrun_check CHECK (((hit_and_run_frequency IS NULL) OR ((hit_and_run_frequency)::text = ANY (ARRAY[('low'::character varying)::text, ('medium'::character varying)::text, ('high'::character varying)::text])))),
    CONSTRAINT scouting_reports_steal_check CHECK (((steal_frequency IS NULL) OR ((steal_frequency)::text = ANY (ARRAY[('low'::character varying)::text, ('medium'::character varying)::text, ('high'::character varying)::text]))))
);


--
-- Name: team_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.team_members (
    id uuid DEFAULT public.gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role character varying(20) DEFAULT 'player'::character varying NOT NULL,
    player_id uuid,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT team_members_role_check CHECK (((role)::text = ANY (ARRAY[('owner'::character varying)::text, ('coach'::character varying)::text, ('assistant'::character varying)::text, ('player'::character varying)::text])))
);


--
-- Name: teams; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teams (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    owner_id uuid NOT NULL,
    organization character varying(255),
    age_group character varying(50),
    season character varying(50),
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    logo_path character varying(500),
    primary_color character varying(7) DEFAULT '#3b82f6'::character varying,
    secondary_color character varying(7) DEFAULT '#1f2937'::character varying,
    accent_color character varying(7) DEFAULT '#22c55e'::character varying,
    organization_id uuid,
    team_type character varying(20),
    year integer,
    age_division character varying(10),
    CONSTRAINT teams_age_division_check CHECK (((age_division IS NULL) OR ((age_division)::text = ANY ((ARRAY['8U'::character varying, '10U'::character varying, '12U'::character varying, '14U'::character varying, '16U'::character varying, '18U'::character varying])::text[])))),
    CONSTRAINT teams_team_type_check CHECK (((team_type)::text = ANY (ARRAY[('high_school'::character varying)::text, ('travel'::character varying)::text, ('club'::character varying)::text, ('college'::character varying)::text])))
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    email_verified boolean DEFAULT false NOT NULL,
    email_verified_at timestamp with time zone,
    registration_type character varying(16),
    failed_login_count integer DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    password_changed_at timestamp with time zone
);


--
-- Name: velocity_sender_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.velocity_sender_codes (
    code character varying(6) NOT NULL,
    game_id uuid NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    last_used_at timestamp with time zone
);


--
-- Name: admin_audit admin_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_audit
    ADD CONSTRAINT admin_audit_pkey PRIMARY KEY (id);


--
-- Name: at_bats at_bats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.at_bats
    ADD CONSTRAINT at_bats_pkey PRIMARY KEY (id);


--
-- Name: auth_events auth_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_events
    ADD CONSTRAINT auth_events_pkey PRIMARY KEY (id);


--
-- Name: baserunner_events baserunner_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.baserunner_events
    ADD CONSTRAINT baserunner_events_pkey PRIMARY KEY (id);


--
-- Name: batter_scouting_notes batter_scouting_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_scouting_notes
    ADD CONSTRAINT batter_scouting_notes_pkey PRIMARY KEY (id);


--
-- Name: batter_scouting_profiles batter_scouting_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_scouting_profiles
    ADD CONSTRAINT batter_scouting_profiles_pkey PRIMARY KEY (id);


--
-- Name: batter_scouting_profiles batter_scouting_profiles_team_id_opponent_team_name_normali_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_scouting_profiles
    ADD CONSTRAINT batter_scouting_profiles_team_id_opponent_team_name_normali_key UNIQUE (team_id, opponent_team_name, normalized_name);


--
-- Name: batter_tendencies batter_tendencies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_tendencies
    ADD CONSTRAINT batter_tendencies_pkey PRIMARY KEY (id);


--
-- Name: batter_tendencies batter_tendencies_profile_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_tendencies
    ADD CONSTRAINT batter_tendencies_profile_id_key UNIQUE (profile_id);


--
-- Name: bullpen_pitches bullpen_pitches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_pitches
    ADD CONSTRAINT bullpen_pitches_pkey PRIMARY KEY (id);


--
-- Name: bullpen_plan_assignments bullpen_plan_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plan_assignments
    ADD CONSTRAINT bullpen_plan_assignments_pkey PRIMARY KEY (id);


--
-- Name: bullpen_plan_assignments bullpen_plan_assignments_plan_id_pitcher_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plan_assignments
    ADD CONSTRAINT bullpen_plan_assignments_plan_id_pitcher_id_key UNIQUE (plan_id, pitcher_id);


--
-- Name: bullpen_plan_pitches bullpen_plan_pitches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plan_pitches
    ADD CONSTRAINT bullpen_plan_pitches_pkey PRIMARY KEY (id);


--
-- Name: bullpen_plans bullpen_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plans
    ADD CONSTRAINT bullpen_plans_pkey PRIMARY KEY (id);


--
-- Name: bullpen_sessions bullpen_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_sessions
    ADD CONSTRAINT bullpen_sessions_pkey PRIMARY KEY (id);


--
-- Name: email_verifications email_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verifications
    ADD CONSTRAINT email_verifications_pkey PRIMARY KEY (id);


--
-- Name: email_verifications email_verifications_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verifications
    ADD CONSTRAINT email_verifications_token_key UNIQUE (token);


--
-- Name: game_pitchers game_pitchers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_pitchers
    ADD CONSTRAINT game_pitchers_pkey PRIMARY KEY (id);


--
-- Name: game_roles game_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_roles
    ADD CONSTRAINT game_roles_pkey PRIMARY KEY (id);


--
-- Name: game_roles game_roles_user_id_game_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_roles
    ADD CONSTRAINT game_roles_user_id_game_id_key UNIQUE (user_id, game_id);


--
-- Name: games games_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_pkey PRIMARY KEY (id);


--
-- Name: innings innings_game_id_inning_number_half_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.innings
    ADD CONSTRAINT innings_game_id_inning_number_half_key UNIQUE (game_id, inning_number, half);


--
-- Name: innings innings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.innings
    ADD CONSTRAINT innings_pkey PRIMARY KEY (id);


--
-- Name: invites invites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_pkey PRIMARY KEY (id);


--
-- Name: invites invites_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_token_key UNIQUE (token);


--
-- Name: join_requests join_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_pkey PRIMARY KEY (id);


--
-- Name: my_team_lineup my_team_lineup_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.my_team_lineup
    ADD CONSTRAINT my_team_lineup_pkey PRIMARY KEY (id);


--
-- Name: opponent_lineup opponent_lineup_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_lineup
    ADD CONSTRAINT opponent_lineup_pkey PRIMARY KEY (id);


--
-- Name: opponent_lineup_profiles opponent_lineup_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_lineup_profiles
    ADD CONSTRAINT opponent_lineup_profiles_pkey PRIMARY KEY (opponent_lineup_id);


--
-- Name: opponent_pitcher_profiles opponent_pitcher_profiles_opponent_team_id_normalized_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_pitcher_profiles
    ADD CONSTRAINT opponent_pitcher_profiles_opponent_team_id_normalized_name_key UNIQUE (opponent_team_id, normalized_name);


--
-- Name: opponent_pitcher_profiles opponent_pitcher_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_pitcher_profiles
    ADD CONSTRAINT opponent_pitcher_profiles_pkey PRIMARY KEY (id);


--
-- Name: opponent_pitcher_tendencies opponent_pitcher_tendencies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_pitcher_tendencies
    ADD CONSTRAINT opponent_pitcher_tendencies_pkey PRIMARY KEY (id);


--
-- Name: opponent_pitcher_tendencies opponent_pitcher_tendencies_profile_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_pitcher_tendencies
    ADD CONSTRAINT opponent_pitcher_tendencies_profile_id_key UNIQUE (profile_id);


--
-- Name: opponent_teams opponent_teams_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_teams
    ADD CONSTRAINT opponent_teams_pkey PRIMARY KEY (id);


--
-- Name: opponent_teams opponent_teams_team_id_normalized_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_teams
    ADD CONSTRAINT opponent_teams_team_id_normalized_name_key UNIQUE (team_id, normalized_name);


--
-- Name: opposing_pitchers opposing_pitchers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opposing_pitchers
    ADD CONSTRAINT opposing_pitchers_pkey PRIMARY KEY (id);


--
-- Name: organization_members organization_members_organization_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_members
    ADD CONSTRAINT organization_members_organization_id_user_id_key UNIQUE (organization_id, user_id);


--
-- Name: organization_members organization_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_members
    ADD CONSTRAINT organization_members_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_slug_key UNIQUE (slug);


--
-- Name: password_resets password_resets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_resets
    ADD CONSTRAINT password_resets_pkey PRIMARY KEY (id);


--
-- Name: password_resets password_resets_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_resets
    ADD CONSTRAINT password_resets_token_key UNIQUE (token);


--
-- Name: performance_summaries performance_summaries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.performance_summaries
    ADD CONSTRAINT performance_summaries_pkey PRIMARY KEY (id);


--
-- Name: pitch_calls pitch_calls_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_pkey PRIMARY KEY (id);


--
-- Name: pitcher_pitch_types pitcher_pitch_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitcher_pitch_types
    ADD CONSTRAINT pitcher_pitch_types_pkey PRIMARY KEY (id);


--
-- Name: pitcher_pitch_types pitcher_pitch_types_player_id_pitch_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitcher_pitch_types
    ADD CONSTRAINT pitcher_pitch_types_player_id_pitch_type_key UNIQUE (player_id, pitch_type);


--
-- Name: pitches pitches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitches
    ADD CONSTRAINT pitches_pkey PRIMARY KEY (id);


--
-- Name: players players_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_pkey PRIMARY KEY (id);


--
-- Name: plays plays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plays
    ADD CONSTRAINT plays_pkey PRIMARY KEY (id);


--
-- Name: scouting_report_batters scouting_report_batters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scouting_report_batters
    ADD CONSTRAINT scouting_report_batters_pkey PRIMARY KEY (id);


--
-- Name: scouting_reports scouting_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scouting_reports
    ADD CONSTRAINT scouting_reports_pkey PRIMARY KEY (id);


--
-- Name: team_members team_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_pkey PRIMARY KEY (id);


--
-- Name: team_members team_members_team_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_team_id_user_id_key UNIQUE (team_id, user_id);


--
-- Name: teams teams_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_pkey PRIMARY KEY (id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: velocity_sender_codes velocity_sender_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.velocity_sender_codes
    ADD CONSTRAINT velocity_sender_codes_pkey PRIMARY KEY (code);


--
-- Name: idx_admin_audit_actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_audit_actor ON public.admin_audit USING btree (actor_user_id, created_at DESC);


--
-- Name: idx_admin_audit_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_audit_created_at ON public.admin_audit USING btree (created_at DESC);


--
-- Name: idx_admin_audit_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_audit_org ON public.admin_audit USING btree (organization_id, created_at DESC);


--
-- Name: idx_at_bats_batter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_at_bats_batter ON public.at_bats USING btree (batter_id);


--
-- Name: idx_at_bats_batter_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_at_bats_batter_game ON public.at_bats USING btree (batter_id, game_id);


--
-- Name: idx_at_bats_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_at_bats_game ON public.at_bats USING btree (game_id);


--
-- Name: idx_at_bats_inning; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_at_bats_inning ON public.at_bats USING btree (inning_id);


--
-- Name: idx_at_bats_opponent_batter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_at_bats_opponent_batter ON public.at_bats USING btree (opponent_batter_id);


--
-- Name: idx_at_bats_opposing_pitcher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_at_bats_opposing_pitcher ON public.at_bats USING btree (opposing_pitcher_id);


--
-- Name: idx_at_bats_pitcher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_at_bats_pitcher ON public.at_bats USING btree (pitcher_id);


--
-- Name: idx_auth_events_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auth_events_created ON public.auth_events USING btree (created_at DESC);


--
-- Name: idx_auth_events_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auth_events_email ON public.auth_events USING btree (email);


--
-- Name: idx_baserunner_events_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_baserunner_events_game ON public.baserunner_events USING btree (game_id);


--
-- Name: idx_baserunner_events_inning; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_baserunner_events_inning ON public.baserunner_events USING btree (inning_id);


--
-- Name: idx_batter_scouting_profiles_jersey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_batter_scouting_profiles_jersey ON public.batter_scouting_profiles USING btree (opponent_team_id, jersey_number) WHERE (jersey_number IS NOT NULL);


--
-- Name: idx_batter_scouting_profiles_opp_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_batter_scouting_profiles_opp_team ON public.batter_scouting_profiles USING btree (opponent_team_id);


--
-- Name: idx_bullpen_pitches_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bullpen_pitches_session ON public.bullpen_pitches USING btree (session_id);


--
-- Name: idx_bullpen_plan_assignments_pitcher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bullpen_plan_assignments_pitcher ON public.bullpen_plan_assignments USING btree (pitcher_id);


--
-- Name: idx_bullpen_plan_assignments_plan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bullpen_plan_assignments_plan ON public.bullpen_plan_assignments USING btree (plan_id);


--
-- Name: idx_bullpen_plan_pitches_plan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bullpen_plan_pitches_plan ON public.bullpen_plan_pitches USING btree (plan_id);


--
-- Name: idx_bullpen_plans_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bullpen_plans_team ON public.bullpen_plans USING btree (team_id);


--
-- Name: idx_bullpen_sessions_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bullpen_sessions_date ON public.bullpen_sessions USING btree (date DESC);


--
-- Name: idx_bullpen_sessions_pitcher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bullpen_sessions_pitcher ON public.bullpen_sessions USING btree (pitcher_id);


--
-- Name: idx_bullpen_sessions_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bullpen_sessions_team ON public.bullpen_sessions USING btree (team_id);


--
-- Name: idx_email_verifications_token; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_verifications_token ON public.email_verifications USING btree (token);


--
-- Name: idx_email_verifications_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_verifications_user ON public.email_verifications USING btree (user_id);


--
-- Name: idx_game_pitchers_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_game_pitchers_game ON public.game_pitchers USING btree (game_id);


--
-- Name: idx_game_pitchers_game_order; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_game_pitchers_game_order ON public.game_pitchers USING btree (game_id, pitching_order);


--
-- Name: idx_game_pitchers_player; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_game_pitchers_player ON public.game_pitchers USING btree (player_id);


--
-- Name: idx_game_roles_game_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_game_roles_game_id ON public.game_roles USING btree (game_id);


--
-- Name: idx_game_roles_one_charter; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_game_roles_one_charter ON public.game_roles USING btree (game_id) WHERE ((role)::text = 'charter'::text);


--
-- Name: idx_games_age_division; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_games_age_division ON public.games USING btree (age_division);


--
-- Name: idx_games_away_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_games_away_team ON public.games USING btree (away_team_id);


--
-- Name: idx_games_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_games_date ON public.games USING btree (game_date);


--
-- Name: idx_games_home_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_games_home_team ON public.games USING btree (home_team_id);


--
-- Name: idx_games_opponent_team_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_games_opponent_team_id ON public.games USING btree (opponent_team_id);


--
-- Name: idx_games_sanction; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_games_sanction ON public.games USING btree (sanction);


--
-- Name: idx_games_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_games_status ON public.games USING btree (status);


--
-- Name: idx_innings_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_innings_game ON public.innings USING btree (game_id);


--
-- Name: idx_invites_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invites_status ON public.invites USING btree (status);


--
-- Name: idx_invites_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invites_team ON public.invites USING btree (team_id);


--
-- Name: idx_invites_token; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invites_token ON public.invites USING btree (token);


--
-- Name: idx_join_requests_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_join_requests_status ON public.join_requests USING btree (status);


--
-- Name: idx_join_requests_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_join_requests_team ON public.join_requests USING btree (team_id);


--
-- Name: idx_join_requests_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_join_requests_user ON public.join_requests USING btree (user_id);


--
-- Name: idx_lineup_profiles_profile; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lineup_profiles_profile ON public.opponent_lineup_profiles USING btree (profile_id);


--
-- Name: idx_my_team_lineup_game_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_my_team_lineup_game_id ON public.my_team_lineup USING btree (game_id);


--
-- Name: idx_opp_pitcher_profiles_owning_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opp_pitcher_profiles_owning_team ON public.opponent_pitcher_profiles USING btree (team_id);


--
-- Name: idx_opp_pitcher_profiles_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opp_pitcher_profiles_team ON public.opponent_pitcher_profiles USING btree (opponent_team_id);


--
-- Name: idx_opponent_lineup_batting_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opponent_lineup_batting_order ON public.opponent_lineup USING btree (game_id, batting_order);


--
-- Name: idx_opponent_lineup_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opponent_lineup_game ON public.opponent_lineup USING btree (game_id);


--
-- Name: idx_opponent_lineup_team_side; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opponent_lineup_team_side ON public.opponent_lineup USING btree (game_id, team_side);


--
-- Name: idx_opponent_teams_team_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opponent_teams_team_id ON public.opponent_teams USING btree (team_id);


--
-- Name: idx_opposing_pitchers_game_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opposing_pitchers_game_id ON public.opposing_pitchers USING btree (game_id);


--
-- Name: idx_opposing_pitchers_profile_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opposing_pitchers_profile_id ON public.opposing_pitchers USING btree (profile_id);


--
-- Name: idx_opposing_pitchers_team_side; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_opposing_pitchers_team_side ON public.opposing_pitchers USING btree (game_id, team_side);


--
-- Name: idx_org_members_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_org_members_org ON public.organization_members USING btree (organization_id);


--
-- Name: idx_org_members_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_org_members_user ON public.organization_members USING btree (user_id);


--
-- Name: idx_organizations_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_organizations_created_by ON public.organizations USING btree (created_by);


--
-- Name: idx_organizations_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_organizations_slug ON public.organizations USING btree (slug);


--
-- Name: idx_password_resets_token; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_password_resets_token ON public.password_resets USING btree (token);


--
-- Name: idx_password_resets_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_password_resets_user ON public.password_resets USING btree (user_id);


--
-- Name: idx_performance_summaries_pitcher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_performance_summaries_pitcher ON public.performance_summaries USING btree (pitcher_id, created_at DESC);


--
-- Name: idx_performance_summaries_pitcher_report; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_performance_summaries_pitcher_report ON public.performance_summaries USING btree (pitcher_id, window_key) WHERE ((source_type)::text = 'pitcher_report'::text);


--
-- Name: idx_performance_summaries_scouting; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_performance_summaries_scouting ON public.performance_summaries USING btree (source_id) WHERE ((source_type)::text = 'scouting'::text);


--
-- Name: idx_performance_summaries_source_pitcher; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_performance_summaries_source_pitcher ON public.performance_summaries USING btree (source_type, source_id, pitcher_id);


--
-- Name: idx_performance_summaries_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_performance_summaries_team ON public.performance_summaries USING btree (team_id, created_at DESC);


--
-- Name: idx_performance_summaries_team_offense; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_performance_summaries_team_offense ON public.performance_summaries USING btree (source_id) WHERE ((source_type)::text = 'team_offense'::text);


--
-- Name: idx_pitch_calls_at_bat_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitch_calls_at_bat_id ON public.pitch_calls USING btree (at_bat_id);


--
-- Name: idx_pitch_calls_game_call_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitch_calls_game_call_number ON public.pitch_calls USING btree (game_id, call_number);


--
-- Name: idx_pitch_calls_game_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitch_calls_game_id ON public.pitch_calls USING btree (game_id);


--
-- Name: idx_pitch_calls_original_call_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitch_calls_original_call_id ON public.pitch_calls USING btree (original_call_id);


--
-- Name: idx_pitch_calls_pitcher_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitch_calls_pitcher_id ON public.pitch_calls USING btree (pitcher_id);


--
-- Name: idx_pitch_calls_team_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitch_calls_team_id ON public.pitch_calls USING btree (team_id);


--
-- Name: idx_pitches_at_bat; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitches_at_bat ON public.pitches USING btree (at_bat_id);


--
-- Name: idx_pitches_batter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitches_batter ON public.pitches USING btree (batter_id);


--
-- Name: idx_pitches_batter_pitcher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitches_batter_pitcher ON public.pitches USING btree (batter_id, pitcher_id);


--
-- Name: idx_pitches_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitches_game ON public.pitches USING btree (game_id);


--
-- Name: idx_pitches_opponent_batter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitches_opponent_batter ON public.pitches USING btree (opponent_batter_id);


--
-- Name: idx_pitches_pitcher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitches_pitcher ON public.pitches USING btree (pitcher_id);


--
-- Name: idx_pitches_pitcher_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pitches_pitcher_game ON public.pitches USING btree (pitcher_id, game_id);


--
-- Name: idx_players_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_players_team ON public.players USING btree (team_id);


--
-- Name: idx_players_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_players_user ON public.players USING btree (user_id);


--
-- Name: idx_plays_at_bat; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_plays_at_bat ON public.plays USING btree (at_bat_id);


--
-- Name: idx_plays_pitch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_plays_pitch ON public.plays USING btree (pitch_id);


--
-- Name: idx_scouting_notes_profile; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_scouting_notes_profile ON public.batter_scouting_notes USING btree (profile_id);


--
-- Name: idx_scouting_profiles_normalized; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_scouting_profiles_normalized ON public.batter_scouting_profiles USING btree (normalized_name);


--
-- Name: idx_scouting_profiles_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_scouting_profiles_team ON public.batter_scouting_profiles USING btree (team_id);


--
-- Name: idx_scouting_report_batters_jersey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_scouting_report_batters_jersey ON public.scouting_report_batters USING btree (report_id, jersey_number) WHERE (jersey_number IS NOT NULL);


--
-- Name: idx_scouting_report_batters_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_scouting_report_batters_name ON public.scouting_report_batters USING btree (report_id, lower((player_name)::text));


--
-- Name: idx_scouting_report_batters_report; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_scouting_report_batters_report ON public.scouting_report_batters USING btree (report_id);


--
-- Name: idx_scouting_reports_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_scouting_reports_game ON public.scouting_reports USING btree (game_id) WHERE (game_id IS NOT NULL);


--
-- Name: idx_scouting_reports_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_scouting_reports_team ON public.scouting_reports USING btree (team_id);


--
-- Name: idx_team_members_player; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_team_members_player ON public.team_members USING btree (player_id);


--
-- Name: idx_team_members_team; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_team_members_team ON public.team_members USING btree (team_id);


--
-- Name: idx_team_members_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_team_members_user ON public.team_members USING btree (user_id);


--
-- Name: idx_teams_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_teams_organization ON public.teams USING btree (organization_id);


--
-- Name: idx_teams_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_teams_owner ON public.teams USING btree (owner_id);


--
-- Name: idx_teams_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_teams_type ON public.teams USING btree (team_type);


--
-- Name: idx_teams_year; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_teams_year ON public.teams USING btree (year);


--
-- Name: idx_tendencies_profile; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tendencies_profile ON public.batter_tendencies USING btree (profile_id);


--
-- Name: idx_tendencies_stale; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tendencies_stale ON public.batter_tendencies USING btree (is_stale) WHERE (is_stale = true);


--
-- Name: idx_users_registration_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_registration_type ON public.users USING btree (registration_type) WHERE (registration_type IS NOT NULL);


--
-- Name: idx_velocity_sender_codes_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_velocity_sender_codes_expires_at ON public.velocity_sender_codes USING btree (expires_at);


--
-- Name: idx_velocity_sender_codes_game_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_velocity_sender_codes_game_id ON public.velocity_sender_codes USING btree (game_id);


--
-- Name: opponent_lineup_starter_slot_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX opponent_lineup_starter_slot_idx ON public.opponent_lineup USING btree (game_id, batting_order, team_side) WHERE ((is_starter = true) AND (replaced_by_id IS NULL));


--
-- Name: at_bats at_bats_notify; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER at_bats_notify AFTER INSERT OR UPDATE ON public.at_bats FOR EACH ROW EXECUTE FUNCTION public.notify_game_update();


--
-- Name: pitches pitches_notify; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pitches_notify AFTER INSERT OR UPDATE ON public.pitches FOR EACH ROW EXECUTE FUNCTION public.notify_game_update();


--
-- Name: batter_scouting_notes update_batter_scouting_notes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_batter_scouting_notes_updated_at BEFORE UPDATE ON public.batter_scouting_notes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: batter_scouting_profiles update_batter_scouting_profiles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_batter_scouting_profiles_updated_at BEFORE UPDATE ON public.batter_scouting_profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: batter_tendencies update_batter_tendencies_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_batter_tendencies_updated_at BEFORE UPDATE ON public.batter_tendencies FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: bullpen_plans update_bullpen_plans_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_bullpen_plans_updated_at BEFORE UPDATE ON public.bullpen_plans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: bullpen_sessions update_bullpen_sessions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_bullpen_sessions_updated_at BEFORE UPDATE ON public.bullpen_sessions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: games update_games_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_games_updated_at BEFORE UPDATE ON public.games FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: organizations update_organizations_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_organizations_updated_at BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: players update_players_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_players_updated_at BEFORE UPDATE ON public.players FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: scouting_report_batters update_scouting_report_batters_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_scouting_report_batters_updated_at BEFORE UPDATE ON public.scouting_report_batters FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: scouting_reports update_scouting_reports_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_scouting_reports_updated_at BEFORE UPDATE ON public.scouting_reports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: teams update_teams_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_teams_updated_at BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: users update_users_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: admin_audit admin_audit_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_audit
    ADD CONSTRAINT admin_audit_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id);


--
-- Name: admin_audit admin_audit_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_audit
    ADD CONSTRAINT admin_audit_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: at_bats at_bats_batter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.at_bats
    ADD CONSTRAINT at_bats_batter_id_fkey FOREIGN KEY (batter_id) REFERENCES public.players(id);


--
-- Name: at_bats at_bats_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.at_bats
    ADD CONSTRAINT at_bats_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: at_bats at_bats_inning_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.at_bats
    ADD CONSTRAINT at_bats_inning_id_fkey FOREIGN KEY (inning_id) REFERENCES public.innings(id) ON DELETE CASCADE;


--
-- Name: at_bats at_bats_opponent_batter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.at_bats
    ADD CONSTRAINT at_bats_opponent_batter_id_fkey FOREIGN KEY (opponent_batter_id) REFERENCES public.opponent_lineup(id) ON DELETE SET NULL;


--
-- Name: at_bats at_bats_opposing_pitcher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.at_bats
    ADD CONSTRAINT at_bats_opposing_pitcher_id_fkey FOREIGN KEY (opposing_pitcher_id) REFERENCES public.opposing_pitchers(id) ON DELETE SET NULL;


--
-- Name: at_bats at_bats_pitcher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.at_bats
    ADD CONSTRAINT at_bats_pitcher_id_fkey FOREIGN KEY (pitcher_id) REFERENCES public.players(id);


--
-- Name: auth_events auth_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_events
    ADD CONSTRAINT auth_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: baserunner_events baserunner_events_at_bat_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.baserunner_events
    ADD CONSTRAINT baserunner_events_at_bat_id_fkey FOREIGN KEY (at_bat_id) REFERENCES public.at_bats(id) ON DELETE SET NULL;


--
-- Name: baserunner_events baserunner_events_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.baserunner_events
    ADD CONSTRAINT baserunner_events_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: baserunner_events baserunner_events_inning_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.baserunner_events
    ADD CONSTRAINT baserunner_events_inning_id_fkey FOREIGN KEY (inning_id) REFERENCES public.innings(id) ON DELETE CASCADE;


--
-- Name: batter_scouting_notes batter_scouting_notes_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_scouting_notes
    ADD CONSTRAINT batter_scouting_notes_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: batter_scouting_notes batter_scouting_notes_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_scouting_notes
    ADD CONSTRAINT batter_scouting_notes_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.batter_scouting_profiles(id) ON DELETE CASCADE;


--
-- Name: batter_scouting_profiles batter_scouting_profiles_opponent_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_scouting_profiles
    ADD CONSTRAINT batter_scouting_profiles_opponent_team_id_fkey FOREIGN KEY (opponent_team_id) REFERENCES public.opponent_teams(id) ON DELETE SET NULL;


--
-- Name: batter_scouting_profiles batter_scouting_profiles_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_scouting_profiles
    ADD CONSTRAINT batter_scouting_profiles_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: batter_tendencies batter_tendencies_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batter_tendencies
    ADD CONSTRAINT batter_tendencies_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.batter_scouting_profiles(id) ON DELETE CASCADE;


--
-- Name: bullpen_pitches bullpen_pitches_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_pitches
    ADD CONSTRAINT bullpen_pitches_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.bullpen_sessions(id) ON DELETE CASCADE;


--
-- Name: bullpen_plan_assignments bullpen_plan_assignments_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plan_assignments
    ADD CONSTRAINT bullpen_plan_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: bullpen_plan_assignments bullpen_plan_assignments_pitcher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plan_assignments
    ADD CONSTRAINT bullpen_plan_assignments_pitcher_id_fkey FOREIGN KEY (pitcher_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: bullpen_plan_assignments bullpen_plan_assignments_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plan_assignments
    ADD CONSTRAINT bullpen_plan_assignments_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.bullpen_plans(id) ON DELETE CASCADE;


--
-- Name: bullpen_plan_pitches bullpen_plan_pitches_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plan_pitches
    ADD CONSTRAINT bullpen_plan_pitches_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.bullpen_plans(id) ON DELETE CASCADE;


--
-- Name: bullpen_plans bullpen_plans_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plans
    ADD CONSTRAINT bullpen_plans_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: bullpen_plans bullpen_plans_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_plans
    ADD CONSTRAINT bullpen_plans_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: bullpen_sessions bullpen_sessions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_sessions
    ADD CONSTRAINT bullpen_sessions_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: bullpen_sessions bullpen_sessions_pitcher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_sessions
    ADD CONSTRAINT bullpen_sessions_pitcher_id_fkey FOREIGN KEY (pitcher_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: bullpen_sessions bullpen_sessions_plan_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_sessions
    ADD CONSTRAINT bullpen_sessions_plan_fkey FOREIGN KEY (plan_id) REFERENCES public.bullpen_plans(id) ON DELETE SET NULL;


--
-- Name: bullpen_sessions bullpen_sessions_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bullpen_sessions
    ADD CONSTRAINT bullpen_sessions_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: email_verifications email_verifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verifications
    ADD CONSTRAINT email_verifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: game_pitchers game_pitchers_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_pitchers
    ADD CONSTRAINT game_pitchers_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: game_pitchers game_pitchers_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_pitchers
    ADD CONSTRAINT game_pitchers_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: game_roles game_roles_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_roles
    ADD CONSTRAINT game_roles_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: game_roles game_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_roles
    ADD CONSTRAINT game_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: games games_away_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_away_team_id_fkey FOREIGN KEY (away_team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: games games_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: games games_home_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_home_team_id_fkey FOREIGN KEY (home_team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: games games_opponent_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_opponent_team_id_fkey FOREIGN KEY (opponent_team_id) REFERENCES public.opponent_teams(id) ON DELETE SET NULL;


--
-- Name: innings innings_batting_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.innings
    ADD CONSTRAINT innings_batting_team_id_fkey FOREIGN KEY (batting_team_id) REFERENCES public.teams(id);


--
-- Name: innings innings_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.innings
    ADD CONSTRAINT innings_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: innings innings_pitching_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.innings
    ADD CONSTRAINT innings_pitching_team_id_fkey FOREIGN KEY (pitching_team_id) REFERENCES public.teams(id);


--
-- Name: invites invites_accepted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES public.users(id);


--
-- Name: invites invites_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES public.users(id);


--
-- Name: invites invites_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE SET NULL;


--
-- Name: invites invites_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: join_requests join_requests_linked_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_linked_player_id_fkey FOREIGN KEY (linked_player_id) REFERENCES public.players(id) ON DELETE SET NULL;


--
-- Name: join_requests join_requests_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: join_requests join_requests_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: join_requests join_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: my_team_lineup my_team_lineup_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.my_team_lineup
    ADD CONSTRAINT my_team_lineup_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: my_team_lineup my_team_lineup_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.my_team_lineup
    ADD CONSTRAINT my_team_lineup_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: my_team_lineup my_team_lineup_replaced_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.my_team_lineup
    ADD CONSTRAINT my_team_lineup_replaced_by_id_fkey FOREIGN KEY (replaced_by_id) REFERENCES public.my_team_lineup(id);


--
-- Name: opponent_lineup opponent_lineup_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_lineup
    ADD CONSTRAINT opponent_lineup_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: opponent_lineup_profiles opponent_lineup_profiles_opponent_lineup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_lineup_profiles
    ADD CONSTRAINT opponent_lineup_profiles_opponent_lineup_id_fkey FOREIGN KEY (opponent_lineup_id) REFERENCES public.opponent_lineup(id) ON DELETE CASCADE;


--
-- Name: opponent_lineup_profiles opponent_lineup_profiles_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_lineup_profiles
    ADD CONSTRAINT opponent_lineup_profiles_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.batter_scouting_profiles(id) ON DELETE CASCADE;


--
-- Name: opponent_lineup opponent_lineup_replaced_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_lineup
    ADD CONSTRAINT opponent_lineup_replaced_by_id_fkey FOREIGN KEY (replaced_by_id) REFERENCES public.opponent_lineup(id) ON DELETE SET NULL;


--
-- Name: opponent_pitcher_profiles opponent_pitcher_profiles_opponent_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_pitcher_profiles
    ADD CONSTRAINT opponent_pitcher_profiles_opponent_team_id_fkey FOREIGN KEY (opponent_team_id) REFERENCES public.opponent_teams(id) ON DELETE CASCADE;


--
-- Name: opponent_pitcher_profiles opponent_pitcher_profiles_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_pitcher_profiles
    ADD CONSTRAINT opponent_pitcher_profiles_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: opponent_pitcher_tendencies opponent_pitcher_tendencies_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_pitcher_tendencies
    ADD CONSTRAINT opponent_pitcher_tendencies_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.opponent_pitcher_profiles(id) ON DELETE CASCADE;


--
-- Name: opponent_teams opponent_teams_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opponent_teams
    ADD CONSTRAINT opponent_teams_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: opposing_pitchers opposing_pitchers_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opposing_pitchers
    ADD CONSTRAINT opposing_pitchers_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: opposing_pitchers opposing_pitchers_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opposing_pitchers
    ADD CONSTRAINT opposing_pitchers_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.opponent_pitcher_profiles(id) ON DELETE SET NULL;


--
-- Name: organization_members organization_members_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_members
    ADD CONSTRAINT organization_members_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_members organization_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_members
    ADD CONSTRAINT organization_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: organizations organizations_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: password_resets password_resets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_resets
    ADD CONSTRAINT password_resets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: performance_summaries performance_summaries_pitcher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.performance_summaries
    ADD CONSTRAINT performance_summaries_pitcher_id_fkey FOREIGN KEY (pitcher_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: performance_summaries performance_summaries_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.performance_summaries
    ADD CONSTRAINT performance_summaries_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: pitch_calls pitch_calls_at_bat_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_at_bat_id_fkey FOREIGN KEY (at_bat_id) REFERENCES public.at_bats(id) ON DELETE SET NULL;


--
-- Name: pitch_calls pitch_calls_batter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_batter_id_fkey FOREIGN KEY (batter_id) REFERENCES public.players(id) ON DELETE SET NULL;


--
-- Name: pitch_calls pitch_calls_called_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_called_by_fkey FOREIGN KEY (called_by) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: pitch_calls pitch_calls_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: pitch_calls pitch_calls_opponent_batter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_opponent_batter_id_fkey FOREIGN KEY (opponent_batter_id) REFERENCES public.opponent_lineup(id) ON DELETE SET NULL;


--
-- Name: pitch_calls pitch_calls_original_call_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_original_call_id_fkey FOREIGN KEY (original_call_id) REFERENCES public.pitch_calls(id) ON DELETE SET NULL;


--
-- Name: pitch_calls pitch_calls_pitch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_pitch_id_fkey FOREIGN KEY (pitch_id) REFERENCES public.pitches(id) ON DELETE SET NULL;


--
-- Name: pitch_calls pitch_calls_pitcher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_pitcher_id_fkey FOREIGN KEY (pitcher_id) REFERENCES public.players(id) ON DELETE SET NULL;


--
-- Name: pitch_calls pitch_calls_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_calls
    ADD CONSTRAINT pitch_calls_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: pitcher_pitch_types pitcher_pitch_types_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitcher_pitch_types
    ADD CONSTRAINT pitcher_pitch_types_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: pitches pitches_at_bat_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitches
    ADD CONSTRAINT pitches_at_bat_id_fkey FOREIGN KEY (at_bat_id) REFERENCES public.at_bats(id) ON DELETE CASCADE;


--
-- Name: pitches pitches_batter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitches
    ADD CONSTRAINT pitches_batter_id_fkey FOREIGN KEY (batter_id) REFERENCES public.players(id);


--
-- Name: pitches pitches_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitches
    ADD CONSTRAINT pitches_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: pitches pitches_opponent_batter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitches
    ADD CONSTRAINT pitches_opponent_batter_id_fkey FOREIGN KEY (opponent_batter_id) REFERENCES public.opponent_lineup(id) ON DELETE SET NULL;


--
-- Name: pitches pitches_pitcher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitches
    ADD CONSTRAINT pitches_pitcher_id_fkey FOREIGN KEY (pitcher_id) REFERENCES public.players(id);


--
-- Name: players players_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: players players_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: plays plays_at_bat_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plays
    ADD CONSTRAINT plays_at_bat_id_fkey FOREIGN KEY (at_bat_id) REFERENCES public.at_bats(id) ON DELETE CASCADE;


--
-- Name: plays plays_pitch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plays
    ADD CONSTRAINT plays_pitch_id_fkey FOREIGN KEY (pitch_id) REFERENCES public.pitches(id) ON DELETE CASCADE;


--
-- Name: scouting_report_batters scouting_report_batters_report_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scouting_report_batters
    ADD CONSTRAINT scouting_report_batters_report_fkey FOREIGN KEY (report_id) REFERENCES public.scouting_reports(id) ON DELETE CASCADE;


--
-- Name: scouting_reports scouting_reports_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scouting_reports
    ADD CONSTRAINT scouting_reports_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: scouting_reports scouting_reports_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scouting_reports
    ADD CONSTRAINT scouting_reports_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE SET NULL;


--
-- Name: scouting_reports scouting_reports_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scouting_reports
    ADD CONSTRAINT scouting_reports_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: team_members team_members_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE SET NULL;


--
-- Name: team_members team_members_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;


--
-- Name: team_members team_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: teams teams_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE SET NULL;


--
-- Name: teams teams_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: velocity_sender_codes velocity_sender_codes_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.velocity_sender_codes
    ADD CONSTRAINT velocity_sender_codes_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: velocity_sender_codes velocity_sender_codes_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.velocity_sender_codes
    ADD CONSTRAINT velocity_sender_codes_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict btDHGkLfVf7zmcW4kQjCc8rL3pUoNrpetvz2uRL05mQeAbqcoT0VBmugaOW6kGm

