import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme, InteractionManager, Alert, Platform } from 'react-native';
import { Provider as ReduxProvider } from 'react-redux';
import { PaperProvider, Portal } from 'react-native-paper';

import {
    store,
    useAppDispatch,
    useAppSelector,
    initializeAuth,
    initializeSettings,
    loadUploadQueue,
    processUploadQueue,
} from '../src/state';
import { startOfflineService, stopOfflineService } from '../src/services/offlineService';
import { KeyboardDismissBar } from '../src/components/common';
import { useDeviceType } from '../src/hooks/useDeviceType';
import { ToastProvider } from '../src/hooks/useToast';
import { ConfirmProvider } from '../src/hooks/useConfirm';
import { lightTheme, darkTheme } from '../src/styles/theme';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
    initialRouteName: '(tabs)',
};

// Global JS error interceptor for iOS 26.2 beta debugging
// This captures the actual error message before RCTFatal kills the app
const originalHandler = ErrorUtils.getGlobalHandler();
ErrorUtils.setGlobalHandler((error, isFatal) => {
    if (isFatal) {
        // Log the error so we can see it in crash diagnostics
        const message = error?.message || String(error);
        const stack = error?.stack || '';
        console.error(`[FATAL JS ERROR] ${message}\n${stack}`);
        // Show alert so the user can report the error text
        try {
            Alert.alert('App Error (iOS 26.2 debug)', `${message}\n\nPlease screenshot this and report via TestFlight.`, [
                { text: 'OK' },
            ]);
        } catch {
            // Alert might not be available this early
        }
    }
    // For non-fatal errors, still call original handler
    // For fatal errors, do NOT call originalHandler — it triggers RCTFatal which kills
    // the process before Alert can display. We want to see the error message first.
    if (!isFatal && originalHandler) {
        originalHandler(error, isFatal);
    }
});

// Wrap splash screen in try-catch for iOS 26.2 beta compatibility
try {
    SplashScreen.preventAutoHideAsync();
} catch (e) {
    console.warn('SplashScreen.preventAutoHideAsync failed:', e);
}

function AuthGuard({ children }: { children: React.ReactNode }) {
    const dispatch = useAppDispatch();
    const { isAuthenticated, initializing } = useAppSelector((state) => state.auth);
    const segments = useSegments();
    const router = useRouter();

    // Initialize auth on mount
    // Use InteractionManager to defer native module access until after animations complete
    useEffect(() => {
        const task = InteractionManager.runAfterInteractions(() => {
            const initialize = async () => {
                try {
                    await dispatch(initializeAuth());
                    dispatch(initializeSettings());
                    // Offline buffering: detect connectivity + drain the pitch queue on
                    // reconnect/foreground. Safe on iOS 26.2 (AsyncStorage + fetch + AppState).
                    startOfflineService();
                    // Video Mode: resume any clip uploads left from a previous run
                    // (no-op when the queue is empty; uploads only go out on Wi-Fi).
                    const queue = await dispatch(loadUploadQueue()).unwrap();
                    if (queue.length > 0) dispatch(processUploadQueue());
                } catch (err) {
                    console.warn('Failed to initialize auth:', err);
                }
            };

            initialize();
        });

        return () => {
            task.cancel();
            stopOfflineService();
        };
    }, [dispatch]);

    // Handle navigation based on auth state
    useEffect(() => {
        if (initializing) return;

        const inAuthGroup = segments[0] === '(auth)';
        const inInvite = (segments[0] as string) === 'invite';

        if (!isAuthenticated && !inAuthGroup && !inInvite) {
            router.replace('/login');
        } else if (isAuthenticated && inAuthGroup) {
            router.replace('/');
        }
    }, [isAuthenticated, initializing, segments, router]);

    if (initializing) {
        return null;
    }

    return <>{children}</>;
}

function RootLayoutContent() {
    const colorScheme = useColorScheme();
    const themeMode = useAppSelector((state) => state.settings.themeMode);
    const effectiveScheme = themeMode === 'system' ? colorScheme : themeMode;
    const theme = effectiveScheme === 'dark' ? darkTheme : lightTheme;

    // Per-device orientation lock: iPad is landscape-only (it gets the web-parity
    // two-column layout), phones stay portrait. isTablet keys off min(w,h) so it's
    // orientation-stable. Wrapped defensively for iOS 26.2 beta native-module quirks.
    const { isTablet } = useDeviceType();
    useEffect(() => {
        (async () => {
            try {
                await ScreenOrientation.lockAsync(
                    isTablet ? ScreenOrientation.OrientationLock.LANDSCAPE : ScreenOrientation.OrientationLock.PORTRAIT_UP
                );
            } catch (e) {
                console.warn('Orientation lock failed:', e);
            }
        })();
    }, [isTablet]);

    return (
        <PaperProvider theme={theme}>
            <ConfirmProvider>
                <ToastProvider>
                    {/*
                        Portal.Host MUST sit BELOW ConfirmProvider + ToastProvider.
                        Paper's <Portal> hands children to the nearest Portal.Host's
                        PortalManager, which renders them as PortalManager's
                        descendants — i.e. INSIDE Portal.Host's subtree. So for a
                        Portal'd modal (BatterSelectorModal, etc.) to see
                        ToastContext, ToastProvider must be an ANCESTOR of
                        Portal.Host. PaperProvider auto-mounts a Portal.Host at its
                        own top level (above our providers); without this explicit
                        inner host, Portal children walk up past our providers and
                        hit the outer host — null context, throw. Earlier attempt
                        (b3932ad) put Portal.Host above the providers and didn't
                        actually fix it for the same reason.
                    */}
                    <Portal.Host>
                        <KeyboardDismissBar />
                        <AuthGuard>
                            <Stack>
                                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                                <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                                <Stack.Screen
                                    name="game/[id]/index"
                                    options={{
                                        headerShown: false,
                                    }}
                                />
                                <Stack.Screen
                                    name="game/[id]/live"
                                    options={{
                                        headerShown: false,
                                        gestureEnabled: false,
                                    }}
                                />
                                <Stack.Screen name="game/[id]/setup" options={{ title: 'Game Setup' }} />
                                <Stack.Screen name="game/[id]/lineup" options={{ title: 'Opponent Lineup' }} />
                                <Stack.Screen name="team/[id]" options={{ title: 'Team Details' }} />
                                <Stack.Screen name="pitcher/[id]/report" options={{ headerShown: false }} />
                                <Stack.Screen name="invite/[token]" options={{ title: 'Team Invite' }} />
                                <Stack.Screen name="games/history" options={{ title: 'Game History' }} />
                                <Stack.Screen name="video/new" options={{ title: 'Video Mode' }} />
                                <Stack.Screen name="video/[id]/calibrate" options={{ headerShown: false }} />
                                <Stack.Screen name="video/[id]/record" options={{ headerShown: false, gestureEnabled: false }} />
                                <Stack.Screen
                                    name="video/[id]/process"
                                    options={{ title: 'Save clips', headerBackVisible: false }}
                                />
                                <Stack.Screen name="team/[id]/video-privacy" options={{ title: 'Video privacy' }} />
                                <Stack.Screen name="join-team" options={{ title: 'Find a Team' }} />
                                <Stack.Screen name="+not-found" />
                            </Stack>
                        </AuthGuard>
                    </Portal.Host>
                </ToastProvider>
            </ConfirmProvider>
        </PaperProvider>
    );
}

export default function RootLayout() {
    const [loaded, error] = useFonts({
        SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
        ...FontAwesome.font,
    });

    useEffect(() => {
        if (error) throw error;
    }, [error]);

    useEffect(() => {
        if (loaded) {
            try {
                SplashScreen.hideAsync();
            } catch (e) {
                console.warn('SplashScreen.hideAsync failed:', e);
            }
        }
    }, [loaded]);

    if (!loaded) {
        return null;
    }

    return (
        <ReduxProvider store={store}>
            <RootLayoutContent />
        </ReduxProvider>
    );
}
