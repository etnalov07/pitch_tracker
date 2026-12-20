import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../../config/env';
import type { ClipStorage, SignedUrl } from './index';

/**
 * Cloudflare R2 via its S3-compatible API. R2 encrypts objects at rest and
 * charges no egress, which is what makes clip replay cheap. Moving to AWS S3
 * later is a config change here (endpoint + region), not a code change.
 */
export class R2ClipStorage implements ClipStorage {
    readonly name = 'r2' as const;
    private client: S3Client;
    private bucket: string;

    constructor() {
        const { r2AccountId, r2AccessKeyId, r2SecretAccessKey, r2Bucket } = config.video;
        if (!r2AccountId || !r2AccessKeyId || !r2SecretAccessKey || !r2Bucket) {
            throw new Error('R2 storage needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET');
        }
        this.bucket = r2Bucket;
        this.client = new S3Client({
            region: 'auto',
            endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
            credentials: { accessKeyId: r2AccessKeyId, secretAccessKey: r2SecretAccessKey },
        });
    }

    async getUploadUrl(key: string, contentType: string): Promise<SignedUrl> {
        const expiresIn = config.video.uploadUrlTtlSeconds;
        const url = await getSignedUrl(
            this.client,
            new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
            {
                expiresIn,
            }
        );
        return { url, expiresAt: new Date(Date.now() + expiresIn * 1000) };
    }

    async getPlaybackUrl(key: string): Promise<SignedUrl> {
        const expiresIn = config.video.playbackUrlTtlSeconds;
        const url = await getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn });
        return { url, expiresAt: new Date(Date.now() + expiresIn * 1000) };
    }

    async headObject(key: string): Promise<number | null> {
        try {
            const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
            return res.ContentLength ?? 0;
        } catch (err) {
            const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
            if (status === 404) return null;
            throw err;
        }
    }

    async deleteObject(key: string): Promise<void> {
        await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    }
}
