import { useFocusEffect } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useCallback } from 'react';
import { useDeviceType } from './useDeviceType';

// Video Mode camera screens run landscape on a phone mounted to the backstop.
// The app shell locks phones to portrait; restore that when the screen blurs.
export function useLandscapeLock(): void {
    const { isTablet } = useDeviceType();
    useFocusEffect(
        useCallback(() => {
            ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch((e) =>
                console.warn('Landscape lock failed:', e)
            );
            return () => {
                ScreenOrientation.lockAsync(
                    isTablet ? ScreenOrientation.OrientationLock.LANDSCAPE : ScreenOrientation.OrientationLock.PORTRAIT_UP
                ).catch((e) => console.warn('Orientation restore failed:', e));
            };
        }, [isTablet])
    );
}
