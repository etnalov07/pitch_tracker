import { BullpenPitch, PitchClip } from '@pitch-tracker/shared';
import React, { useEffect, useMemo, useState } from 'react';
import { bullpenService } from '../../../services/bullpenService';
import { videoService } from '../../../services/videoService';
import ClipPlayerModal from '../../common/ClipPlayerModal';
import { ClipRow, ClipRowDetail, ClipRowLabel, ClipSection, ClipSectionTitle, PlayIcon } from './styles';

interface Props {
    bullpenSessionId: string;
}

// Pitch review for a bullpen on web: every recorded clip, newest first.
// Renders nothing when the session has no video.
const BullpenClipList: React.FC<Props> = ({ bullpenSessionId }) => {
    const [clips, setClips] = useState<PitchClip[]>([]);
    const [pitches, setPitches] = useState<BullpenPitch[]>([]);
    const [playing, setPlaying] = useState<{ id: string; title: string } | null>(null);

    useEffect(() => {
        let cancelled = false;
        Promise.all([videoService.listClips({ bullpenSessionId }), bullpenService.getSessionPitches(bullpenSessionId)])
            .then(([c, p]) => {
                if (cancelled) return;
                setClips(c);
                setPitches(p);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [bullpenSessionId]);

    const pitchById = useMemo(() => new Map(pitches.map((p) => [p.id, p])), [pitches]);
    const rows = useMemo(() => [...clips].sort((a, b) => b.start_ms - a.start_ms), [clips]);

    if (rows.length === 0) return null;

    return (
        <ClipSection>
            <ClipSectionTitle>Pitch clips ({rows.length})</ClipSectionTitle>
            {rows.map((clip) => {
                const pitch = clip.bullpen_pitch_id ? pitchById.get(clip.bullpen_pitch_id) : undefined;
                const label = pitch ? `Pitch ${pitch.pitch_number}` : 'Pitch';
                const detail = [
                    pitch && pitch.pitch_type !== 'other' ? pitch.pitch_type : null,
                    pitch?.result ? pitch.result.replace('_', ' ') : null,
                    clip.source,
                ]
                    .filter(Boolean)
                    .join(' · ');
                return (
                    <ClipRow
                        key={clip.id}
                        type="button"
                        onClick={() => setPlaying({ id: clip.id, title: `${label}${detail ? ` · ${detail}` : ''}` })}
                    >
                        <PlayIcon aria-hidden>▶</PlayIcon>
                        <ClipRowLabel>{label}</ClipRowLabel>
                        <ClipRowDetail>{detail}</ClipRowDetail>
                    </ClipRow>
                );
            })}
            <ClipPlayerModal clipId={playing?.id ?? null} title={playing?.title} onClose={() => setPlaying(null)} />
        </ClipSection>
    );
};

export default BullpenClipList;
