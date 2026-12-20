import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Request, Response, NextFunction } from 'express';
import { AuthRequest } from '../types';
import videoService, { VideoError } from '../services/video.service';
import { getClipStorage } from '../services/videoStorage';
import { LocalClipStorage, LocalBlobOp } from '../services/videoStorage/localDriver';

const userIdOf = (req: AuthRequest): string => req.user?.id as string;

function handle(res: Response, next: NextFunction, error: unknown): void {
    if (error instanceof VideoError) {
        res.status(error.status).json({ error: error.message, ...(error.code && { code: error.code }) });
        return;
    }
    next(error);
}

export class VideoController {
    // Consent
    async listConsents(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const consents = await videoService.listConsents(userIdOf(req), req.params.teamId as string);
            res.status(200).json({ consents });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async recordConsent(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const consent = await videoService.recordConsent(userIdOf(req), req.body);
            res.status(201).json({ consent });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async revokeConsent(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            await videoService.revokeConsent(userIdOf(req), req.params.playerId as string);
            res.status(204).send();
        } catch (error) {
            handle(res, next, error);
        }
    }

    // Settings
    async getSettings(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const settings = await videoService.getSettings(userIdOf(req), req.params.teamId as string);
            res.status(200).json({ settings });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async updateSettings(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const settings = await videoService.updateSettings(
                userIdOf(req),
                req.params.teamId as string,
                req.body?.retention_days
            );
            res.status(200).json({ settings });
        } catch (error) {
            handle(res, next, error);
        }
    }

    // Sessions
    async createSession(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const session = await videoService.createSession(userIdOf(req), req.body);
            res.status(201).json({ session, server_time_ms: Date.now() });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async getSession(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const session = await videoService.getSession(userIdOf(req), req.params.id as string);
            res.status(200).json({ session });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async saveCalibration(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const session = await videoService.saveCalibration(userIdOf(req), req.params.id as string, req.body);
            res.status(200).json({ session });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async stopSession(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const session = await videoService.stopSession(userIdOf(req), req.params.id as string, req.body);
            res.status(200).json({ session });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async cancelSession(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const session = await videoService.cancelSession(userIdOf(req), req.params.id as string);
            res.status(200).json({ session });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async createCuts(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const targets = await videoService.createCuts(userIdOf(req), req.params.id as string, req.body?.cuts);
            res.status(201).json({ targets });
        } catch (error) {
            handle(res, next, error);
        }
    }

    // Clips
    async listClips(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const clips = await videoService.listClips(userIdOf(req), {
                bullpenSessionId: typeof req.query.bullpen_session_id === 'string' ? req.query.bullpen_session_id : undefined,
                gameId: typeof req.query.game_id === 'string' ? req.query.game_id : undefined,
            });
            res.status(200).json({ clips });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async refreshUploadUrl(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const target = await videoService.refreshUploadUrl(userIdOf(req), req.params.id as string);
            res.status(200).json({ target });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async completeUpload(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const clip = await videoService.completeUpload(userIdOf(req), req.params.id as string, req.body);
            res.status(200).json({ clip });
        } catch (error) {
            handle(res, next, error);
        }
    }

    async getPlayback(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const playback = await videoService.getPlayback(userIdOf(req), req.params.id as string);
            res.status(200).json(playback);
        } catch (error) {
            handle(res, next, error);
        }
    }

    async deleteClip(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            await videoService.deleteClip(userIdOf(req), req.params.id as string);
            res.status(204).send();
        } catch (error) {
            handle(res, next, error);
        }
    }

    async deletePlayerClips(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await videoService.deletePlayerClips(userIdOf(req), req.params.playerId as string);
            res.status(200).json(result);
        } catch (error) {
            handle(res, next, error);
        }
    }

    /**
     * Dev-only stand-in for R2 presigned URLs (VIDEO_STORAGE_DRIVER=local).
     * The HMAC signature in the query string is the credential, exactly like
     * a presigned URL, so this route sits outside authenticateToken.
     */
    async localBlob(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const storage = getClipStorage();
            if (!(storage instanceof LocalClipStorage)) {
                res.status(404).json({ error: 'Not found' });
                return;
            }
            const key = String(req.query.key ?? '');
            const op = String(req.query.op ?? '') as LocalBlobOp;
            const exp = Number(req.query.exp);
            const sig = String(req.query.sig ?? '');
            const expectedOp: LocalBlobOp = req.method === 'PUT' ? 'put' : 'get';
            if (op !== expectedOp || !storage.verify(op, key, exp, sig)) {
                res.status(403).json({ error: 'Invalid or expired signature' });
                return;
            }
            const filePath = storage.resolvePath(key);
            if (req.method === 'PUT') {
                await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
                await pipeline(req, fs.createWriteStream(filePath));
                res.status(200).send();
                return;
            }
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
            res.sendFile(filePath, (err) => {
                if (err && !res.headersSent) res.status(404).json({ error: 'Not found' });
            });
        } catch (error) {
            next(error);
        }
    }
}

export default new VideoController();
