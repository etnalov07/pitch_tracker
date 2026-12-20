import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config } from '../../config/env';
import type { ClipStorage, SignedUrl } from './index';

export type LocalBlobOp = 'put' | 'get';

/**
 * Development-only clip storage on this machine's disk. Mimics presigned URLs
 * with an HMAC over (op, key, expiry) so the mobile upload path is identical
 * to R2. Lives outside /uploads, which Express serves publicly. Not encrypted
 * at rest — never enabled in production (see getClipStorage).
 */
export class LocalClipStorage implements ClipStorage {
    readonly name = 'local' as const;
    readonly rootDir: string;

    constructor() {
        this.rootDir = config.video.localDir || path.join(process.cwd(), 'video-store');
        fs.mkdirSync(this.rootDir, { recursive: true });
    }

    resolvePath(key: string): string {
        const resolved = path.resolve(this.rootDir, key);
        if (!resolved.startsWith(path.resolve(this.rootDir) + path.sep)) {
            throw new Error('Invalid storage key');
        }
        return resolved;
    }

    private sign(op: LocalBlobOp, key: string, exp: number): string {
        return crypto.createHmac('sha256', config.jwt.secret).update(`${op}:${key}:${exp}`).digest('hex');
    }

    verify(op: LocalBlobOp, key: string, exp: number, sig: string): boolean {
        if (!Number.isFinite(exp) || exp < Date.now()) return false;
        const expected = this.sign(op, key, exp);
        return expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
    }

    private signedUrl(op: LocalBlobOp, key: string, ttlSeconds: number): SignedUrl {
        const exp = Date.now() + ttlSeconds * 1000;
        const sig = this.sign(op, key, exp);
        const params = new URLSearchParams({ key, op, exp: String(exp), sig });
        return { url: `${config.api.baseUrl}/video/local-blob?${params.toString()}`, expiresAt: new Date(exp) };
    }

    async getUploadUrl(key: string): Promise<SignedUrl> {
        return this.signedUrl('put', key, config.video.uploadUrlTtlSeconds);
    }

    async getPlaybackUrl(key: string): Promise<SignedUrl> {
        return this.signedUrl('get', key, config.video.playbackUrlTtlSeconds);
    }

    async headObject(key: string): Promise<number | null> {
        try {
            return (await fs.promises.stat(this.resolvePath(key))).size;
        } catch {
            return null;
        }
    }

    async deleteObject(key: string): Promise<void> {
        await fs.promises.rm(this.resolvePath(key), { force: true });
    }
}
