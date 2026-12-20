import { configureStore } from '@reduxjs/toolkit';
import { TypedUseSelectorHook, useDispatch, useSelector } from 'react-redux';
import authReducer from './auth/authSlice';
import gamesReducer from './games/gamesSlice';
import opponentsReducer from './opponents/opponentsSlice';
import teamsReducer from './teams/teamsSlice';
import offlineReducer from './offline/offlineSlice';
import { invitesReducer } from './invites';
import bullpenReducer from './bullpen/bullpenSlice';
import pitchCallingReducer from './pitchCalling/pitchCallingSlice';
import performanceSummaryReducer from './performanceSummary/performanceSummarySlice';
import settingsReducer from './settings/settingsSlice';
import videoReducer from './video/videoSlice';

export const store = configureStore({
    reducer: {
        auth: authReducer,
        games: gamesReducer,
        opponents: opponentsReducer,
        teams: teamsReducer,
        offline: offlineReducer,
        invites: invitesReducer,
        bullpen: bullpenReducer,
        performanceSummary: performanceSummaryReducer,
        pitchCalling: pitchCallingReducer,
        settings: settingsReducer,
        video: videoReducer,
    },
    middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({
            serializableCheck: false,
        }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

// Typed hooks
export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
