import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

// On-device files for Video Mode. The raw session recording is moved out of
// VisionCamera's temp dir (iOS may purge it) into documents/video/, together
// with a small JSON record of what the cut step needs, so processing survives
// an app restart.

export interface PendingRecording {
    sessionId: string;
    uri: string;
    durationMs: number;
    // Server epoch ms of the first frame (phone clock + start-handshake offset).
    recordingStartServerMs: number;
    // "Mark pitch" taps, ms from recording start.
    marksMs: number[];
}

const RECORDING_KEY = (sessionId: string) => `video:recording:${sessionId}`;

export const videoDir = (): string => `${FileSystem.documentDirectory ?? ''}video/`;

export async function ensureVideoDir(): Promise<string> {
    const dir = videoDir();
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    return dir;
}

const toFileUri = (path: string) => (path.startsWith('file://') ? path : `file://${path}`);

export async function keepRecording(
    sessionId: string,
    tempPath: string,
    meta: Omit<PendingRecording, 'sessionId' | 'uri'>
): Promise<PendingRecording> {
    const dir = await ensureVideoDir();
    const uri = `${dir}session-${sessionId}.mp4`;
    await FileSystem.moveAsync({ from: toFileUri(tempPath), to: uri });
    const record: PendingRecording = { sessionId, uri, ...meta };
    await AsyncStorage.setItem(RECORDING_KEY(sessionId), JSON.stringify(record));
    return record;
}

export async function loadRecording(sessionId: string): Promise<PendingRecording | null> {
    const raw = await AsyncStorage.getItem(RECORDING_KEY(sessionId));
    return raw ? (JSON.parse(raw) as PendingRecording) : null;
}

// Called once every clip is cut: the full recording (everyone in frame) is
// never uploaded and does not stay on the phone.
export async function discardRecording(sessionId: string): Promise<void> {
    const rec = await loadRecording(sessionId);
    if (rec) await FileSystem.deleteAsync(rec.uri, { idempotent: true });
    await AsyncStorage.removeItem(RECORDING_KEY(sessionId));
}

// Phone-to-server clock offset measured when the session was created.
const CLOCK_KEY = (sessionId: string) => `video:clock:${sessionId}`;

export const saveClockOffset = (sessionId: string, offsetMs: number) =>
    AsyncStorage.setItem(CLOCK_KEY(sessionId), String(offsetMs));

export async function loadClockOffset(sessionId: string): Promise<number> {
    const raw = await AsyncStorage.getItem(CLOCK_KEY(sessionId));
    return raw ? Number(raw) : 0;
}

export const clipFileUri = (clipId: string): string => `${videoDir()}clip-${clipId}.mp4`;

export async function fileSize(uri: string): Promise<number> {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && 'size' in info ? (info.size ?? 0) : 0;
}

export async function deleteFile(uri: string): Promise<void> {
    await FileSystem.deleteAsync(uri, { idempotent: true });
}
