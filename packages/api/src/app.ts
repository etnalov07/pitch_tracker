import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { config } from './config/env';
import { errorHandler } from './middleware/errorHandler';

// Import routes
import adminRoutes from './routes/admin.routes';
import analyticsRoutes from './routes/analytics.routes';
import atBatRoutes from './routes/atBat.routes';
import authRoutes from './routes/auth.routes';
import baserunnerEventRoutes from './routes/baserunnerEvent.routes';
import bullpenRoutes from './routes/bullpen.routes';
import gamePitcherRoutes from './routes/gamePitcher.routes';
import gameRoutes from './routes/game.routes';
import inviteRoutes from './routes/invite.routes';
import joinRequestRoutes from './routes/joinRequest.routes';
import opponentBatterProfileRoutes from './routes/opponentBatterProfile.routes';
import opponentLineupRoutes from './routes/opponentLineup.routes';
import opponentPitcherProfileRoutes from './routes/opponentPitcherProfile.routes';
import opponentTeamRoutes from './routes/opponentTeam.routes';
import opposingPitcherRoutes from './routes/opposingPitcher.routes';
import gameRoleRoutes from './routes/gameRole.routes';
import myTeamLineupRoutes from './routes/myTeamLineup.routes';
import organizationRoutes from './routes/organization.routes';
import pitchCallAnalyticsRoutes from './routes/pitchCallAnalytics.routes';
import pitchCallRoutes from './routes/pitchCall.routes';
import pitchRulesRoutes from './routes/pitchRules.routes';
import velocityCallRoutes from './routes/velocityCall.routes';
import videoRoutes from './routes/video.routes';
import pitchRoutes from './routes/pitch.routes';
import playRoutes from './routes/play.routes';
import playerRoutes from './routes/player.routes';
import scoutingReportRoutes from './routes/scoutingReport.routes';
import teamMemberRoutes from './routes/teamMember.routes';
import performanceSummaryRoutes from './routes/performanceSummary.routes';
import teamRoutes from './routes/team.routes';

const app: Application = express();

// Trust reverse proxy (Namecheap/nginx sets X-Forwarded-For)
app.set('trust proxy', 1);

// Security middleware
app.use(helmet());

// Middleware
console.log('CORS origins configured:', config.cors.origin);
app.use(
    cors({
        origin: config.cors.origin,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
    })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static file serving for uploads
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Request logging middleware
app.use((req: Request, res: Response, next) => {
    console.log('📥 Incoming Request:');
    console.log('  Method:', req.method);
    console.log('  Path:', req.path);
    console.log('  URL:', req.url);
    console.log('  Query:', JSON.stringify(req.query));
    console.log('  Body:', JSON.stringify(req.body));
    console.log(
        '  Headers:',
        JSON.stringify({
            'content-type': req.headers['content-type'],
            origin: req.headers['origin'],
            'user-agent': req.headers['user-agent'],
        })
    );
    next();
});

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
    res.status(200).json({
        status: 'OK',
        timestamp: new Date().toISOString(),
        environment: config.nodeEnv,
    });
});

// API Routes (prefixed with /bt-api for Namecheap routing)
app.use('/bt-api/admin', adminRoutes);
app.use('/bt-api/analytics', analyticsRoutes);
app.use('/bt-api/at-bats', atBatRoutes);
app.use('/bt-api/auth', authRoutes);
app.use('/bt-api/baserunner-events', baserunnerEventRoutes);
app.use('/bt-api/bullpen', bullpenRoutes);
app.use('/bt-api/game-pitchers', gamePitcherRoutes);
app.use('/bt-api/games', gameRoutes);
app.use('/bt-api/invites', inviteRoutes);
app.use('/bt-api/join-requests', joinRequestRoutes);
app.use('/bt-api/opponent-batter-profiles', opponentBatterProfileRoutes);
app.use('/bt-api/opponent-lineup', opponentLineupRoutes);
app.use('/bt-api/opponent-pitcher-profiles', opponentPitcherProfileRoutes);
app.use('/bt-api/opposing-pitchers', opposingPitcherRoutes);
app.use('/bt-api', gameRoleRoutes);
app.use('/bt-api/my-team-lineup', myTeamLineupRoutes);
app.use('/bt-api/organizations', organizationRoutes);
app.use('/bt-api/performance-summaries', performanceSummaryRoutes);
app.use('/bt-api/pitch-call-analytics', pitchCallAnalyticsRoutes);
app.use('/bt-api/pitch-calls', pitchCallRoutes);
app.use('/bt-api/pitch-rules', pitchRulesRoutes);
app.use('/bt-api/velocity-calls', velocityCallRoutes);
app.use('/bt-api/video', videoRoutes);
app.use('/bt-api/pitches', pitchRoutes);
app.use('/bt-api/players', playerRoutes);
app.use('/bt-api/plays', playRoutes);
app.use('/bt-api/scouting-reports', scoutingReportRoutes);
app.use('/bt-api/teams', teamRoutes);
app.use('/bt-api/teams', teamMemberRoutes);
app.use('/bt-api/teams/:teamId/opponents', opponentTeamRoutes);

// 404 handler
app.use((req: Request, res: Response) => {
    console.log('❌ 404 Not Found:');
    console.log('  Method:', req.method);
    console.log('  Path:', req.path);
    console.log('  URL:', req.url);
    res.status(404).json({
        error: 'Route not found',
        path: req.path,
        method: req.method,
    });
});

// Error handling middleware (must be last)
app.use(errorHandler);

export default app;
