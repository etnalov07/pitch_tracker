import { Platform } from 'react-native';

// JS wrapper for the local VideoClipTools Expo module (see ios/ and android/).
// Loaded lazily so Jest, web and Expo Go (no native module) degrade instead of
// crashing at import time; every caller handles `isAvailable() === false`.

export interface MotionProfile {
    timesMs: number[];
    values: number[];
    fps: number;
}

export interface Roi {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface NativeVideoClipTools {
    trimClip(sourceUri: string, startMs: number, endMs: number, outputUri: string): Promise<{ uri: string; durationMs: number }>;
    motionProfile(sourceUri: string, roi: Roi): Promise<MotionProfile>;
    lockFocusAndExposure(deviceId: string): Promise<boolean>;
    unlockFocusAndExposure(deviceId: string): Promise<boolean>;
    isOnWifi(): Promise<boolean>;
}

let native: NativeVideoClipTools | null | undefined;

function load(): NativeVideoClipTools | null {
    if (native !== undefined) return native;
    if (Platform.OS === 'web') {
        native = null;
        return native;
    }
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { requireNativeModule } = require('expo-modules-core');
        native = requireNativeModule('VideoClipTools') as NativeVideoClipTools;
    } catch {
        native = null;
    }
    return native;
}

export const isAvailable = (): boolean => load() !== null;

const required = (): NativeVideoClipTools => {
    const mod = load();
    if (!mod) throw new Error('Video tools need a development build (native module missing)');
    return mod;
};

export const trimClip = (sourceUri: string, startMs: number, endMs: number, outputUri: string) =>
    required().trimClip(sourceUri, startMs, endMs, outputUri);

// Resolves null when the platform cannot compute it (Android in Phase 1).
export const motionProfile = async (sourceUri: string, roi: Roi): Promise<MotionProfile | null> => {
    if (Platform.OS !== 'ios') return null;
    return required().motionProfile(sourceUri, roi);
};

export const lockFocusAndExposure = async (deviceId: string): Promise<boolean> => {
    const mod = load();
    return mod ? mod.lockFocusAndExposure(deviceId) : false;
};

export const unlockFocusAndExposure = async (deviceId: string): Promise<boolean> => {
    const mod = load();
    return mod ? mod.unlockFocusAndExposure(deviceId) : false;
};

export const isOnWifi = async (): Promise<boolean> => {
    const mod = load();
    return mod ? mod.isOnWifi() : false;
};
