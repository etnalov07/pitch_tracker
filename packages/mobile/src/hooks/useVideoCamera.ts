import { useCameraDevice, useCameraFormat, useCameraPermission } from 'react-native-vision-camera';

export const MIN_VIDEO_FPS = 120;
const TARGET_FPS = 240;

// Back camera + the highest-frame-rate 1080p format up to 240 fps. Phase 1
// requires at least 120 fps (1 frame ≈ ±1.3 mph later, in Phase 3).
export function useVideoCamera() {
    const { hasPermission, requestPermission } = useCameraPermission();
    const device = useCameraDevice('back');
    const format = useCameraFormat(device, [{ fps: TARGET_FPS }, { videoResolution: { width: 1920, height: 1080 } }]);
    const fps = format ? Math.min(TARGET_FPS, format.maxFps) : 0;
    // Landscape: the long side is the frame width.
    const frameWidth = format ? Math.max(format.videoWidth, format.videoHeight) : 1920;
    const frameHeight = format ? Math.min(format.videoWidth, format.videoHeight) : 1080;

    return {
        hasPermission,
        requestPermission,
        device,
        format,
        fps,
        fpsOk: fps >= MIN_VIDEO_FPS,
        frameWidth,
        frameHeight,
        frameAspect: frameWidth / frameHeight,
    };
}
