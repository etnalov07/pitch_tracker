import dotenv from 'dotenv';

dotenv.config();

interface Config {
    port: number;
    nodeEnv: string;
    db: {
        host: string;
        port: number;
        name: string;
        user: string;
        password: string;
    };
    jwt: {
        secret: string;
        expiresIn: string;
    };
    cors: {
        origin: string | string[];
    };
    api: {
        // Public base URL of this API (including the /bt-api prefix). Used to
        // build absolute links back to API endpoints in outbound emails.
        baseUrl: string;
    };
    invite: {
        defaultExpiryDays: number;
        baseUrl: string;
    };
    email: {
        resendApiKey: string;
        fromEmail: string;
        fromEmailName: string;
    };
    video: {
        // 'r2' in production (Cloudflare R2, S3-compatible). 'local' stores
        // clips on this machine for development only — refused in production.
        storageDriver: 'r2' | 'local';
        r2AccountId: string;
        r2AccessKeyId: string;
        r2SecretAccessKey: string;
        r2Bucket: string;
        localDir: string;
        uploadUrlTtlSeconds: number;
        playbackUrlTtlSeconds: number;
    };
    superAdmin: {
        // Allowlisted emails (case-insensitive) that grant super-admin access.
        // Read once at boot from SUPER_ADMIN_EMAILS (comma-separated). Empty in
        // dev is fine; in prod the deploy must set it.
        emails: string[];
    };
}

const getEnvVariable = (key: string, defaultValue?: string): string => {
    const value = process.env[key] || defaultValue;
    if (!value) {
        throw new Error(`Missing required environment variable: ${key}`);
    }
    return value;
};

export const config: Config = {
    port: parseInt(getEnvVariable('PORT', '5000'), 10),
    nodeEnv: getEnvVariable('NODE_ENV', 'development'),
    db: {
        host: getEnvVariable('DB_HOST', 'localhost'),
        port: parseInt(getEnvVariable('DB_PORT', '5432'), 10),
        name: getEnvVariable('DB_NAME'),
        user: getEnvVariable('DB_USER'),
        password: getEnvVariable('DB_PASSWORD'),
    },
    jwt: {
        secret: getEnvVariable('JWT_SECRET'),
        expiresIn: getEnvVariable('JWT_EXPIRES_IN', '7d'),
    },
    cors: {
        origin: getEnvVariable('CORS_ORIGIN', 'http://localhost:3000')
            .split(',')
            .map((o) => o.trim()),
    },
    api: {
        baseUrl: getEnvVariable('API_BASE_URL', 'http://localhost:5000/bt-api'),
    },
    invite: {
        defaultExpiryDays: parseInt(getEnvVariable('INVITE_EXPIRY_DAYS', '7'), 10),
        baseUrl: getEnvVariable('APP_BASE_URL', 'http://localhost:3000'),
    },
    email: {
        resendApiKey: process.env.RESEND_API_KEY || '',
        fromEmail: getEnvVariable('FROM_EMAIL', 'noreply@pitch-tracker.bvolante.com'),
        fromEmailName: getEnvVariable('FROM_EMAIL_NAME', 'Pitch Chart'),
    },
    video: {
        storageDriver: (process.env.VIDEO_STORAGE_DRIVER || 'local') === 'r2' ? 'r2' : 'local',
        r2AccountId: process.env.R2_ACCOUNT_ID || '',
        r2AccessKeyId: process.env.R2_ACCESS_KEY_ID || '',
        r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
        r2Bucket: process.env.R2_BUCKET || '',
        localDir: process.env.VIDEO_LOCAL_DIR || '',
        uploadUrlTtlSeconds: parseInt(process.env.VIDEO_UPLOAD_URL_TTL_SECONDS || '3600', 10),
        playbackUrlTtlSeconds: parseInt(process.env.VIDEO_PLAYBACK_URL_TTL_SECONDS || '900', 10),
    },
    superAdmin: {
        emails: (process.env.SUPER_ADMIN_EMAILS || '')
            .split(',')
            .map((e) => e.trim().toLowerCase())
            .filter((e) => e.length > 0),
    },
};

export default config;
