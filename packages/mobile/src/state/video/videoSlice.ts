import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import * as FileSystem from 'expo-file-system/legacy';
import { ClipUploadTarget } from '@pitch-tracker/shared';
import { isOnWifi } from '../../../modules/video-clip-tools';
import { videoApi } from './api/videoApi';
import { deleteFile, fileSize } from './clipFiles';

// Wi-Fi-only upload queue for trimmed clips. Persisted to AsyncStorage so a
// queue started at the field finishes at home on Wi-Fi.

export type UploadStatus = 'queued' | 'uploading' | 'failed';

export interface UploadItem {
    clipId: string;
    sessionId: string;
    localUri: string;
    uploadUrl: string;
    uploadExpiresAt: string;
    contentType: string;
    durationMs?: number;
    status: UploadStatus;
    attempts: number;
    error?: string;
}

export interface VideoState {
    uploads: UploadItem[];
    processing: boolean;
    waitingForWifi: boolean;
    completedCount: number;
    lastError: string | null;
}

const QUEUE_KEY = 'video:uploadQueue';
const MAX_ATTEMPTS = 5;
const URL_REFRESH_MARGIN_MS = 2 * 60 * 1000;

const initialState: VideoState = {
    uploads: [],
    processing: false,
    waitingForWifi: false,
    completedCount: 0,
    lastError: null,
};

const persist = (uploads: UploadItem[]) => AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(uploads));

export const loadUploadQueue = createAsyncThunk('video/loadUploadQueue', async () => {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const items = raw ? (JSON.parse(raw) as UploadItem[]) : [];
    // Anything mid-upload when the app died goes back in the queue.
    return items.map((i) => (i.status === 'uploading' ? { ...i, status: 'queued' as const } : i));
});

export const enqueueClipUploads = createAsyncThunk(
    'video/enqueueClipUploads',
    async (items: { target: ClipUploadTarget; localUri: string; durationMs?: number }[], { getState }) => {
        const existing = (getState() as { video: VideoState }).video.uploads;
        const added: UploadItem[] = items.map(({ target, localUri, durationMs }) => ({
            clipId: target.clip.id,
            sessionId: target.clip.session_id,
            localUri,
            uploadUrl: target.upload_url,
            uploadExpiresAt: target.upload_expires_at,
            contentType: target.content_type,
            durationMs,
            status: 'queued',
            attempts: 0,
        }));
        const merged = [...existing.filter((e) => !added.some((a) => a.clipId === e.clipId)), ...added];
        await persist(merged);
        return merged;
    }
);

export const processUploadQueue = createAsyncThunk('video/processUploadQueue', async (_: void, { getState, dispatch }) => {
    const read = () => (getState() as { video: VideoState }).video.uploads;
    if (!(await isOnWifi())) {
        dispatch(videoSlice.actions.setWaitingForWifi(true));
        return;
    }
    dispatch(videoSlice.actions.setWaitingForWifi(false));

    for (const item of read().filter((i) => i.status === 'queued' || (i.status === 'failed' && i.attempts < MAX_ATTEMPTS))) {
        // Re-check between clips: the phone may have left Wi-Fi.
        if (!(await isOnWifi())) {
            dispatch(videoSlice.actions.setWaitingForWifi(true));
            break;
        }
        dispatch(videoSlice.actions.updateItem({ clipId: item.clipId, changes: { status: 'uploading', error: undefined } }));
        try {
            let url = item.uploadUrl;
            if (new Date(item.uploadExpiresAt).getTime() - Date.now() < URL_REFRESH_MARGIN_MS) {
                const fresh = await videoApi.refreshUploadUrl(item.clipId);
                url = fresh.upload_url;
                dispatch(
                    videoSlice.actions.updateItem({
                        clipId: item.clipId,
                        changes: { uploadUrl: fresh.upload_url, uploadExpiresAt: fresh.upload_expires_at },
                    })
                );
            }
            const result = await FileSystem.uploadAsync(url, item.localUri, {
                httpMethod: 'PUT',
                uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
                sessionType: FileSystem.FileSystemSessionType.BACKGROUND,
                headers: { 'Content-Type': item.contentType },
            });
            if (result.status < 200 || result.status >= 300) throw new Error(`Upload failed (HTTP ${result.status})`);
            const size = await fileSize(item.localUri);
            await videoApi.completeUpload(item.clipId, size, item.durationMs);
            await deleteFile(item.localUri);
            dispatch(videoSlice.actions.removeItem(item.clipId));
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            dispatch(
                videoSlice.actions.updateItem({
                    clipId: item.clipId,
                    changes: { status: 'failed', attempts: item.attempts + 1, error: message },
                })
            );
        }
        await persist(read());
    }
});

const videoSlice = createSlice({
    name: 'video',
    initialState,
    reducers: {
        setWaitingForWifi: (state, action: PayloadAction<boolean>) => {
            state.waitingForWifi = action.payload;
        },
        updateItem: (state, action: PayloadAction<{ clipId: string; changes: Partial<UploadItem> }>) => {
            const item = state.uploads.find((u) => u.clipId === action.payload.clipId);
            if (item) Object.assign(item, action.payload.changes);
        },
        removeItem: (state, action: PayloadAction<string>) => {
            state.uploads = state.uploads.filter((u) => u.clipId !== action.payload);
            state.completedCount += 1;
        },
        clearVideoError: (state) => {
            state.lastError = null;
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(loadUploadQueue.fulfilled, (state, action) => {
                state.uploads = action.payload;
            })
            .addCase(enqueueClipUploads.fulfilled, (state, action) => {
                state.uploads = action.payload;
            })
            .addCase(processUploadQueue.pending, (state) => {
                state.processing = true;
                state.lastError = null;
            })
            .addCase(processUploadQueue.fulfilled, (state) => {
                state.processing = false;
            })
            .addCase(processUploadQueue.rejected, (state, action) => {
                state.processing = false;
                state.lastError = action.error.message ?? 'Upload failed';
            });
    },
});

export const { clearVideoError } = videoSlice.actions;
export default videoSlice.reducer;
