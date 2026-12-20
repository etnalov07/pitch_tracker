import React, { useEffect, useRef, useState } from 'react';
import { videoService } from '../../../services/videoService';
import { ActionButton, Actions, ErrorText, Modal, Overlay, Title, VideoBox } from './styles';

interface Props {
    clipId: string | null;
    title?: string;
    onClose: () => void;
}

// Replays one pitch clip: native scrubber, replay, quarter speed. The signed
// playback URL is short-lived, so it is fetched when the modal opens.
const ClipPlayerModal: React.FC<Props> = ({ clipId, title, onClose }) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [url, setUrl] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [slow, setSlow] = useState(false);

    useEffect(() => {
        setUrl(null);
        setError(null);
        setSlow(false);
        if (!clipId) return;
        let cancelled = false;
        videoService
            .getPlayback(clipId)
            .then((p) => !cancelled && setUrl(p.url))
            .catch((e: Error) => !cancelled && setError(e.message || 'Could not load clip'));
        return () => {
            cancelled = true;
        };
    }, [clipId]);

    useEffect(() => {
        if (videoRef.current) videoRef.current.playbackRate = slow ? 0.25 : 1;
    }, [slow, url]);

    if (!clipId) return null;

    const replay = () => {
        if (!videoRef.current) return;
        videoRef.current.currentTime = 0;
        videoRef.current.play().catch(() => undefined);
    };

    return (
        <Overlay onClick={onClose}>
            <Modal onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title ?? 'Pitch clip'}>
                {title && <Title>{title}</Title>}
                <VideoBox>
                    {error ? (
                        <ErrorText>{error}</ErrorText>
                    ) : url ? (
                        <video ref={videoRef} src={url} controls autoPlay playsInline muted />
                    ) : (
                        <span>Loading clip…</span>
                    )}
                </VideoBox>
                <Actions>
                    <ActionButton type="button" onClick={replay} disabled={!url}>
                        Replay
                    </ActionButton>
                    <ActionButton type="button" active={slow} onClick={() => setSlow(!slow)} disabled={!url}>
                        ¼ speed
                    </ActionButton>
                    <ActionButton type="button" onClick={onClose}>
                        Close
                    </ActionButton>
                </Actions>
            </Modal>
        </Overlay>
    );
};

export default ClipPlayerModal;
