/**
 * Centralized design & motion tokens for Shortlist.
 * Single source of truth for light/dark themes, glass surfaces, shadows, radii, and 7-principle motion.
 */

export const colors = {
  light: {
    bg: '#E4E7EB',
    bgEnd: '#DCE0E6',
    surface: '#E4E7EB',
    surfaceBright: '#EEF0F3',
    shadowLight: '#FFFFFF',
    shadowDark: '#C3C8CF',
    border: '#C9CED6',
    well: '#E9ECF0',
    track: '#C9CED6',
    ink: '#1B1F24',
    inkSecondary: '#5B636E',
    inkMuted: '#6B7480',
    glassBg: 'rgba(255, 255, 255, 0.48)',
    glassBorder: 'rgba(255, 255, 255, 0.65)',
    glassHighlight: 'rgba(255, 255, 255, 0.85)',
    resumeBg: '#F1F3F6',
    highlightBg: 'rgba(245, 197, 24, 0.30)',
  },
  dark: {
    bg: '#14171C',
    bgEnd: '#0F1216',
    surface: '#1B1F26',
    surfaceBright: '#232831',
    shadowLight: 'rgba(255, 255, 255, 0.04)',
    shadowDark: 'rgba(0, 0, 0, 0.55)',
    border: '#2A303A',
    well: '#232831',
    track: '#2A303A',
    ink: '#F2F4F7',
    inkSecondary: '#9AA3AF',
    inkMuted: '#6B7480',
    glassBg: 'rgba(30, 34, 42, 0.55)',
    glassBorder: 'rgba(255, 255, 255, 0.08)',
    glassHighlight: 'rgba(255, 255, 255, 0.06)',
    resumeBg: '#20242B',
    highlightBg: 'rgba(245, 197, 24, 0.25)',
  },
  accent: '#F5C518',
  accentDeep: '#E0B008',
  accentInk: '#1B1F24',
  success: '#0F6A4A',
  successDark: '#34D399',
  warning: '#8A5A00',
  warningDark: '#FBBF24',
  danger: '#B42318',
  dangerDark: '#F87171',
} as const;

export const radii = {
  xs: 12,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 28,
  pill: 9999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  '2xl': 48,
} as const;

export const fonts = {
  display: '"Montserrat", system-ui, sans-serif',
  serif: '"Instrument Serif", Georgia, serif',
  body: '"Open Sans", system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
} as const;

/* ==================== MOTION TOKENS ==================== */
export const EASE_IO: [number, number, number, number] = [0.65, 0, 0.35, 1];
export const EASE_OVERSHOOT: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

export const durations = {
  fast: 0.14,   // 140ms micro-interactions
  base: 0.22,   // 220ms cards & menus
  slow: 0.42,   // 420ms drawers, modals, theme cross-fade
  panel: 0.35,
  stagger: 0.05, // 50ms list stagger
} as const;

export const SPRING_SETTLE = {
  type: 'spring' as const,
  stiffness: 310,
  damping: 22,
  mass: 0.85,
};

export const SPRING_OVERSHOOT = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 18,
};

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 22,
};

export const CARD_ENTRANCE = (index = 0) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: {
    duration: durations.panel,
    delay: Math.min(index * durations.stagger, 0.4),
    ease: EASE_IO,
  },
});

export const MOTION = {
  micro: { duration: durations.fast, ease: EASE_IO },
  base: { duration: durations.base, ease: EASE_IO },
  slow: { duration: durations.slow, ease: EASE_IO },
  overshoot: { duration: durations.base, ease: EASE_OVERSHOOT },
  page: { duration: durations.panel, ease: EASE_IO },
  shake: {
    x: [0, -9, 9, -5, 5, 0],
    transition: { duration: 0.38, ease: EASE_IO },
  },
} as const;
