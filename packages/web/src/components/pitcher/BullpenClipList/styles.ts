import styled from '@emotion/styled';
import { theme } from '../../../styles/theme';

export const ClipSection = styled.div({
    padding: `0 ${theme.spacing.lg} ${theme.spacing.lg}`,
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing.xs,
});

export const ClipSectionTitle = styled.h3({
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
    margin: `0 0 ${theme.spacing.sm} 0`,
});

export const ClipRow = styled.button({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing.md,
    minHeight: '44px',
    padding: `0 ${theme.spacing.sm}`,
    border: `1px solid ${theme.colors.gray[200]}`,
    borderRadius: theme.borderRadius.md,
    background: theme.surfaces.card,
    cursor: 'pointer',
    textAlign: 'left',
    '&:hover': { background: theme.colors.gray[50] },
});

export const PlayIcon = styled.span({
    width: '28px',
    height: '28px',
    borderRadius: theme.borderRadius.full,
    background: theme.colors.primary[900],
    color: '#fff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: theme.fontSize.xs,
});

export const ClipRowLabel = styled.span({
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.gray[900],
});

export const ClipRowDetail = styled.span({
    color: theme.colors.gray[500],
    fontSize: theme.fontSize.sm,
});
