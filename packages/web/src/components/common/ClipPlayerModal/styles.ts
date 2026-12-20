import styled from '@emotion/styled';
import { theme } from '../../../styles/theme';

export const Overlay = styled.div`
    position: fixed;
    inset: 0;
    background: rgba(10, 22, 40, 0.7);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
    padding: ${theme.spacing.md};
`;

export const Modal = styled.div`
    background: ${theme.surfaces.card};
    border-radius: ${theme.borderRadius.xl};
    box-shadow: ${theme.shadows.xl};
    width: 100%;
    max-width: 760px;
    padding: ${theme.spacing.lg};
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing.md};
`;

export const Title = styled.h2`
    margin: 0;
    font-size: ${theme.fontSize.lg};
    font-weight: ${theme.fontWeight.semibold};
    color: ${theme.surfaces.text};
`;

export const VideoBox = styled.div`
    aspect-ratio: 16 / 9;
    background: #000;
    border-radius: ${theme.borderRadius.lg};
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    color: ${theme.colors.gray[300]};

    video {
        width: 100%;
        height: 100%;
    }
`;

export const Actions = styled.div`
    display: flex;
    gap: ${theme.spacing.sm};
    justify-content: flex-end;
    flex-wrap: wrap;
`;

export const ActionButton = styled.button<{ active?: boolean }>`
    min-height: 44px;
    padding: 0 ${theme.spacing.md};
    border-radius: ${theme.borderRadius.md};
    border: 1px solid ${theme.surfaces.borderStrong};
    background: ${(p) => (p.active ? theme.colors.primary[900] : theme.surfaces.card)};
    color: ${(p) => (p.active ? '#fff' : theme.surfaces.text)};
    font-size: ${theme.fontSize.sm};
    font-weight: ${theme.fontWeight.medium};
    cursor: pointer;

    &:disabled {
        opacity: 0.5;
        cursor: default;
    }
`;

export const ErrorText = styled.p`
    color: ${theme.semantic.errorText};
    padding: ${theme.spacing.md};
    text-align: center;
`;
