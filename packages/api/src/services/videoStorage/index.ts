import { config } from '../../config/env';
import { LocalClipStorage } from './localDriver';
import type { R2ClipStorage as R2ClipStorageClass } from './r2Driver';

export const CLIP_CONTENT_TYPE = 'video/mp4';

export interface SignedUrl {
    url: string;
    expiresAt: Date;
}

/**
 * Where clip files live. The API only ever hands out short-lived signed URLs:
 * the phone PUTs the file straight to storage and players GET it straight from
 * storage, so video bytes never pass through Express in production.
 */
export interface ClipStorage {
    readonly name: 'r2' | 'local';
    getUploadUrl(key: string, contentType: string): Promise<SignedUrl>;
    getPlaybackUrl(key: string): Promise<SignedUrl>;
    // Size in bytes, or null when the object does not exist.
    headObject(key: string): Promise<number | null>;
    deleteObject(key: string): Promise<void>;
}

export const buildClipKey = (teamId: string, sessionId: string, clipId: string): string =>
    `teams/${teamId}/sessions/${sessionId}/${clipId}.mp4`;

let instance: ClipStorage | null = null;

export const getClipStorage = (): ClipStorage => {
    if (instance) return instance;
    if (config.video.storageDriver === 'r2') {
        // Loaded on first use, not at startup: if the AWS SDK is ever missing on
        // the server, only video storage calls fail; the rest of the API boots.
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { R2ClipStorage } = require('./r2Driver') as { R2ClipStorage: typeof R2ClipStorageClass };
        instance = new R2ClipStorage();
    } else {
        if (config.nodeEnv === 'production') {
            throw new Error('VIDEO_STORAGE_DRIVER must be "r2" in production (local clip storage is dev-only)');
        }
        instance = new LocalClipStorage();
    }
    return instance;
};

// Test hook.
export const setClipStorage = (storage: ClipStorage | null): void => {
    instance = storage;
};
