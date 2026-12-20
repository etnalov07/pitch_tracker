import { Router } from 'express';
import videoController from '../controllers/video.controller';
import { authenticateToken } from '../middleware/auth';

const router = Router();

// Dev-only presigned-URL stand-in; signature-authenticated, not JWT.
router.put('/local-blob', videoController.localBlob.bind(videoController));
router.get('/local-blob', videoController.localBlob.bind(videoController));

router.use(authenticateToken);

// Consent (parent / guardian) and retention
router.get('/consents/team/:teamId', videoController.listConsents.bind(videoController));
router.post('/consents', videoController.recordConsent.bind(videoController));
router.delete('/consents/player/:playerId', videoController.revokeConsent.bind(videoController));
router.get('/settings/team/:teamId', videoController.getSettings.bind(videoController));
router.put('/settings/team/:teamId', videoController.updateSettings.bind(videoController));

// Sessions
router.post('/sessions', videoController.createSession.bind(videoController));
router.get('/sessions/:id', videoController.getSession.bind(videoController));
router.put('/sessions/:id/calibration', videoController.saveCalibration.bind(videoController));
router.post('/sessions/:id/stop', videoController.stopSession.bind(videoController));
router.post('/sessions/:id/cancel', videoController.cancelSession.bind(videoController));
router.post('/sessions/:id/cuts', videoController.createCuts.bind(videoController));

// Clips — specific routes before /clips/:id
router.get('/clips', videoController.listClips.bind(videoController));
router.delete('/clips/player/:playerId', videoController.deletePlayerClips.bind(videoController));
router.post('/clips/:id/upload-url', videoController.refreshUploadUrl.bind(videoController));
router.post('/clips/:id/complete', videoController.completeUpload.bind(videoController));
router.get('/clips/:id/playback', videoController.getPlayback.bind(videoController));
router.delete('/clips/:id', videoController.deleteClip.bind(videoController));

export default router;
