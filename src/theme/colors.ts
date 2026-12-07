export const palette = {
  bg0: '#040608',
  bg1: '#070B0E',
  bg2: '#0B1114',
  surface: 'rgba(14, 22, 26, 0.72)',
  surfaceSolid: '#10181C',
  surfaceElevated: '#151E24',
  border: 'rgba(212, 180, 131, 0.14)',
  borderStrong: 'rgba(59, 232, 197, 0.28)',
  textPrimary: '#F3F1EA',
  textSecondary: 'rgba(243, 241, 234, 0.62)',
  textMuted: 'rgba(243, 241, 234, 0.38)',
  primary: '#3BE8C5',
  primaryDim: '#1AA890',
  // «لاجورد» selection tint (was the old mint glow).
  primaryGlow: 'rgba(51, 65, 214, 0.12)',
  filament: '#8A90A6',
  secondary: '#8B7CFF',
  secondaryAlt: '#4C8DFF',
  success: '#6EE7B7',
  income: '#7DFFC8',
  expense: '#F2A49C',
  warning: '#E8C36A',
  overlay: 'rgba(0, 0, 0, 0.5)',
  ink: '#071014',
} as const;

export type ColorToken = keyof typeof palette;

export const colors = {
  /** «لاجورد» at night: near-black ground, raised slate cards, a brighter lapis. */
  dark: {
    background: '#0B0E18',
    backgroundAlt: '#11141F',
    backgroundElevated: '#151A2A',
    surfaceInteractive: 'rgba(255,255,255,0.04)',
    surface: '#151A2A',
    surfaceSolid: '#151A2A',
    border: '#222839',
    text: '#EEF0F8',
    textSecondary: '#A3A9BD',
    textMuted: '#8E94AA',
    primary: '#7C88FF',
    secondary: '#5F6AD6',
    filament: '#7C88FF',
    income: '#3FC28E',
    expense: '#E08A90',
    success: '#3FC28E',
    warning: '#F2A43A',
    onPrimary: '#0B0E18',
    glass: '#151A2A',
    glassStrong: '#1E2335',
    glassBorder: '#222839',
    highlight: '#7C88FF',
    onHighlight: '#0B0E18',
  },
  /**
   * «لاجورد» (lapis): a calm light ground, opaque white cards with soft shadows, ink text,
   * and one brand colour. Green, amber and red appear only where they mean something.
   * Muted text holds 4.8:1 on white.
   */
  light: {
    background: '#F4F5F9',
    backgroundAlt: '#EEF0F5',
    backgroundElevated: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceSolid: '#FFFFFF',
    border: '#E6E8EF',
    text: '#0E1220',
    textSecondary: '#5B6275',
    textMuted: '#6B7185',
    primary: '#3341D6',
    secondary: '#6C77E4',
    filament: '#3341D6',
    income: '#0F7A55',
    expense: '#9C4A50',
    success: '#0F7A55',
    warning: '#B26A00',
    onPrimary: '#FFFFFF',
    glass: '#FFFFFF',
    glassStrong: '#FFFFFF',
    glassBorder: '#ECEEF4',
    highlight: '#3341D6',
    onHighlight: '#FFFFFF',
  },
} as const;

export type ThemeMode = keyof typeof colors;
