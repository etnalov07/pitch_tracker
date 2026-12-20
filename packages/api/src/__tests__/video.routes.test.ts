import { getAgent, authHeader, resetMocks, mockQuery, setupMockTransaction } from './helpers/setup';
import { getTeamAccessLevel } from '../middleware/roles';
import { setClipStorage, ClipStorage } from '../services/videoStorage';

jest.mock('../middleware/roles', () => ({
    ...jest.requireActual('../middleware/roles'),
    getTeamAccessLevel: jest.fn(),
}));
const mockAccess = getTeamAccessLevel as jest.MockedFunction<typeof getTeamAccessLevel>;

const TEAM = '11111111-1111-1111-1111-111111111111';
const PITCHER = '22222222-2222-2222-2222-222222222222';
const OTHER_PITCHER = '33333333-3333-3333-3333-333333333333';
const BULLPEN = '44444444-4444-4444-4444-444444444444';
const GAME = '55555555-5555-5555-5555-555555555555';
const SESSION = '66666666-6666-6666-6666-666666666666';
const CLIP = '77777777-7777-7777-7777-777777777777';

const headObject = jest.fn<Promise<number | null>, [string]>();
const fakeStorage: ClipStorage = {
    name: 'r2',
    getUploadUrl: async (key: string) => ({ url: `https://r2.test/${key}?sig=up`, expiresAt: new Date(Date.now() + 3600_000) }),
    getPlaybackUrl: async (key: string) => ({ url: `https://r2.test/${key}?sig=get`, expiresAt: new Date(Date.now() + 900_000) }),
    headObject,
    deleteObject: async () => undefined,
};

const session = (over: Record<string, unknown> = {}) => ({
    id: SESSION,
    team_id: TEAM,
    mode: 'merged',
    pitcher_id: null,
    bullpen_session_id: null,
    game_id: GAME,
    fps: 120,
    status: 'stopped',
    recording_started_at_ms: 1_000_000,
    recording_ended_at_ms: 2_000_000,
    ...over,
});

describe('Video Routes - /bt-api/video', () => {
    beforeEach(() => {
        resetMocks();
        mockAccess.mockReset();
        mockAccess.mockResolvedValue('member');
        setClipStorage(fakeStorage);
        headObject.mockReset();
        headObject.mockResolvedValue(1234);
        mockAccess.mockResolvedValue('member');
    });

    afterAll(() => setClipStorage(null));

    describe('POST /sessions (consent gate)', () => {
        it('returns 401 without auth', async () => {
            const res = await getAgent().post('/bt-api/video/sessions').send({});
            expect(res.status).toBe(401);
        });

        it('refuses a bullpen recording when the pitcher has no consent', async () => {
            mockQuery.mockResolvedValueOnce({ rows: [{ team_id: TEAM, pitcher_id: PITCHER, status: 'in_progress' }] } as any);
            mockQuery.mockResolvedValueOnce({ rows: [] } as any); // no active consent

            const res = await getAgent()
                .post('/bt-api/video/sessions')
                .set('Authorization', authHeader())
                .send({ team_id: TEAM, mode: 'bullpen', bullpen_session_id: BULLPEN, fps: 120 });

            expect(res.status).toBe(403);
            expect(res.body.code).toBe('CONSENT_REQUIRED');
            expect(mockQuery).toHaveBeenCalledTimes(2); // never inserted
        });

        it('creates a bullpen session for a consented pitcher and returns the server clock', async () => {
            mockQuery.mockResolvedValueOnce({ rows: [{ team_id: TEAM, pitcher_id: PITCHER, status: 'in_progress' }] } as any);
            mockQuery.mockResolvedValueOnce({ rows: [{ player_id: PITCHER }] } as any);
            mockQuery.mockResolvedValueOnce({
                rows: [session({ mode: 'bullpen', bullpen_session_id: BULLPEN, status: 'recording' })],
            } as any);

            const res = await getAgent()
                .post('/bt-api/video/sessions')
                .set('Authorization', authHeader())
                .send({ team_id: TEAM, mode: 'bullpen', bullpen_session_id: BULLPEN, fps: 120 });

            expect(res.status).toBe(201);
            expect(typeof res.body.server_time_ms).toBe('number');
            const insertParams = mockQuery.mock.calls[2][1] as unknown[];
            expect(insertParams[2]).toBe(PITCHER); // pitcher taken from the bullpen session
        });

        it('blocks org-level read-only viewers', async () => {
            mockAccess.mockResolvedValue('org_view');
            const res = await getAgent()
                .post('/bt-api/video/sessions')
                .set('Authorization', authHeader())
                .send({ team_id: TEAM, mode: 'merged', game_id: GAME, fps: 120 });
            expect(res.status).toBe(403);
        });

        it('rejects frame rates below 30', async () => {
            const res = await getAgent()
                .post('/bt-api/video/sessions')
                .set('Authorization', authHeader())
                .send({ team_id: TEAM, mode: 'merged', game_id: GAME, fps: 10 });
            expect(res.status).toBe(400);
        });
    });

    describe('POST /sessions/:id/cuts (merged)', () => {
        it('cuts one clip per charted pitch, skipping pitchers without consent', async () => {
            mockQuery.mockResolvedValueOnce({ rows: [session()] } as any);
            mockQuery.mockResolvedValueOnce({
                rows: [
                    { pitch_id: 'p1', pitcher_id: PITCHER, logged_at_ms: 1_100_000, call_sent_at_ms: 1_092_000 },
                    { pitch_id: 'p2', pitcher_id: OTHER_PITCHER, logged_at_ms: 1_200_000, call_sent_at_ms: null },
                ],
            } as any);
            mockQuery.mockResolvedValueOnce({ rows: [{ player_id: PITCHER }] } as any);
            mockQuery.mockImplementationOnce(
                async (_sql: string, params?: unknown[]) =>
                    ({
                        rows: [
                            {
                                id: params?.[0],
                                session_id: SESSION,
                                pitch_id: params?.[2],
                                pitcher_id: params?.[3],
                                source: 'charted',
                                status: 'pending',
                                start_ms: params?.[6],
                                end_ms: params?.[7],
                            },
                        ],
                    }) as any
            );

            const res = await getAgent().post(`/bt-api/video/sessions/${SESSION}/cuts`).set('Authorization', authHeader()).send({});

            expect(res.status).toBe(201);
            expect(res.body.targets).toHaveLength(1);
            expect(res.body.targets[0].clip.pitch_id).toBe('p1');
            expect(res.body.targets[0].clip.start_ms).toBe(1_091_000);
            expect(res.body.targets[0].upload_url).toContain(`teams/${TEAM}/sessions/${SESSION}/`);
            expect(res.body.targets[0].content_type).toBe('video/mp4');
        });

        it('refuses to cut before the session is stopped', async () => {
            mockQuery.mockResolvedValueOnce({ rows: [session({ status: 'recording' })] } as any);
            const res = await getAgent().post(`/bt-api/video/sessions/${SESSION}/cuts`).set('Authorization', authHeader()).send({});
            expect(res.status).toBe(409);
            expect(res.body.code).toBe('SESSION_NOT_STOPPED');
        });
    });

    describe('POST /clips/:id/complete', () => {
        const pendingClip = {
            id: CLIP,
            session_id: SESSION,
            pitch_id: null,
            bullpen_pitch_id: null,
            pitcher_id: PITCHER,
            source: 'detected',
            status: 'pending',
            storage_key: `teams/${TEAM}/sessions/${SESSION}/${CLIP}.mp4`,
            start_ms: 1_100_000,
            end_ms: 1_104_000,
        };

        it('creates the bullpen pitch from the video when nothing was charted', async () => {
            mockQuery.mockResolvedValueOnce({ rows: [pendingClip] } as any);
            mockQuery.mockResolvedValueOnce({
                rows: [session({ mode: 'bullpen', bullpen_session_id: BULLPEN, game_id: null })],
            } as any);
            const client = setupMockTransaction([
                { rows: [{ next_start: null }] },
                { rows: [] }, // no charted bullpen pitches
                { rows: [{ max_pitch: 3 }] },
                { rows: [{ id: 'bp-new' }] },
                { rows: [{ ...pendingClip, status: 'uploaded', bullpen_pitch_id: 'bp-new', storage_key: undefined }] },
                { rows: [] },
            ]);

            const res = await getAgent()
                .post(`/bt-api/video/clips/${CLIP}/complete`)
                .set('Authorization', authHeader())
                .send({ size_bytes: 1234, duration_ms: 4000 });

            expect(res.status).toBe(200);
            expect(res.body.clip.status).toBe('uploaded');
            expect(res.body.clip.bullpen_pitch_id).toBe('bp-new');
            const insert = client.query.mock.calls[3];
            expect(insert[0]).toContain('INSERT INTO bullpen_pitches');
            expect(insert[1]).toEqual([BULLPEN, 4, 1_104_000]);
        });

        it('attaches to a charted bullpen pitch logged right after the clip', async () => {
            mockQuery.mockResolvedValueOnce({ rows: [pendingClip] } as any);
            mockQuery.mockResolvedValueOnce({
                rows: [session({ mode: 'bullpen', bullpen_session_id: BULLPEN, game_id: null })],
            } as any);
            const client = setupMockTransaction([
                { rows: [{ next_start: 1_130_000 }] },
                { rows: [{ id: 'bp-charted', logged_at_ms: 1_107_000 }] },
                { rows: [{ ...pendingClip, status: 'uploaded', bullpen_pitch_id: 'bp-charted' }] },
                { rows: [] },
            ]);

            const res = await getAgent()
                .post(`/bt-api/video/clips/${CLIP}/complete`)
                .set('Authorization', authHeader())
                .send({ size_bytes: 1234 });

            expect(res.status).toBe(200);
            expect(client.query.mock.calls[2][1]).toEqual([CLIP, 1234, null, 'bp-charted']);
        });

        it('returns 409 when the file never reached storage', async () => {
            headObject.mockResolvedValueOnce(null);
            mockQuery.mockResolvedValueOnce({ rows: [pendingClip] } as any);
            mockQuery.mockResolvedValueOnce({ rows: [session({ mode: 'bullpen', bullpen_session_id: BULLPEN })] } as any);

            const res = await getAgent()
                .post(`/bt-api/video/clips/${CLIP}/complete`)
                .set('Authorization', authHeader())
                .send({ size_bytes: 1 });

            expect(res.status).toBe(409);
            expect(res.body.code).toBe('UPLOAD_MISSING');
        });
    });

    describe('POST /consents', () => {
        it('requires the attestation', async () => {
            const res = await getAgent()
                .post('/bt-api/video/consents')
                .set('Authorization', authHeader())
                .send({ player_id: PITCHER, relationship: 'parent', guardian_name: 'Pat Doe', attested: false });
            expect(res.status).toBe(400);
        });
    });

    describe('GET /clips/:id/playback', () => {
        it('returns a signed, expiring URL', async () => {
            mockQuery.mockResolvedValueOnce({
                rows: [{ id: CLIP, session_id: SESSION, status: 'uploaded', storage_key: 'k.mp4' }],
            } as any);
            mockQuery.mockResolvedValueOnce({ rows: [session()] } as any);

            const res = await getAgent().get(`/bt-api/video/clips/${CLIP}/playback`).set('Authorization', authHeader());

            expect(res.status).toBe(200);
            expect(res.body.url).toBe('https://r2.test/k.mp4?sig=get');
            expect(new Date(res.body.expires_at).getTime()).toBeGreaterThan(Date.now());
        });
    });
});
