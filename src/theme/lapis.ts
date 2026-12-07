/**
 * «لاجورد»: the calm, single-accent palette of the redesign. One brand color (lapis);
 * green, amber and red only where they mean something (income, a due soon, over budget).
 */
export function lapisPalette(mode: 'light' | 'dark') {
  return mode === 'light'
    ? {
        bg: '#F4F5F9',
        surface: '#FFFFFF',
        tile: '#F1F2F7',
        line: '#EEF0F4',
        /** Outline of quiet controls (outlined buttons, unselected chips, radios). */
        line2: '#D9DCE6',
        ink: '#0E1220',
        /** Text drawn on an ink fill (the selected chip). */
        onInk: '#FFFFFF',
        text2: '#5B6275',
        muted: '#6B7185',
        faint: '#9AA0B2',
        lapis: '#3341D6',
        /** Brand used as text on a soft brand fill, and links in dark mode. */
        lapisText: '#2631B0',
        lapisSoft: '#EDEFFE',
        lapisMid: '#B3B9F2',
        tones: ['#3341D6', '#6C77E4', '#A3AAF0', '#D3D7F8'],
        positive: '#0F7A55',
        expense: '#9C4A50',
        expenseSoft: '#F4ECEC',
        expenseLine: '#AE6268',
        positiveSoft: '#E7F5EF',
        /** Transfers: gray and unsigned. */
        transfer: '#4A5068',
        warn: '#B26A00',
        warnSoft: '#FFF3E0',
        danger: '#C0262D',
        shadow: 'rgba(16,24,64,0.06)',
      }
    : {
        bg: '#0B0E18',
        surface: '#151A2A',
        tile: '#1E2335',
        line: '#222839',
        line2: '#363D55',
        ink: '#EEF0F8',
        onInk: '#0B0E18',
        text2: '#A3A9BD',
        muted: '#8E94AA',
        faint: '#6F768C',
        lapis: '#5866F2',
        lapisText: '#AEB5FF',
        lapisSoft: '#1C2150',
        lapisMid: '#4A5399',
        tones: ['#7C88FF', '#5F6AD6', '#444DA6', '#2E3570'],
        positive: '#3FC28E',
        expense: '#E08A90',
        expenseSoft: '#2E1B1E',
        expenseLine: '#C9767C',
        positiveSoft: '#0F2A21',
        transfer: '#9AA1B8',
        warn: '#F2A43A',
        warnSoft: '#33240D',
        danger: '#FF7A7F',
        shadow: 'rgba(0,0,0,0.4)',
      };
}

/**
 * Hero gradients (top-left to bottom-right), only for the one hero moment of a screen:
 * today's allowance, an active challenge, the market and analyser cards, streak medals.
 */
export const LAPIS_GRADIENT = {
  hero: ['#2631B0', '#1B1F4D', '#0E1220'],
  night: ['#1B2150', '#0E1220'],
  flame: ['#FFE08A', '#FF9F5A'],
} as const;

/** Colours that sit on a hero gradient, the same in both modes. */
export const LAPIS_ON_HERO = {
  text: '#FFFFFF',
  soft: 'rgba(255,255,255,0.72)',
  track: 'rgba(255,255,255,0.16)',
  line: 'rgba(255,255,255,0.12)',
  mint: '#7FE0B4',
  gold: '#FFC46B',
  periwinkle: '#7C88FF',
} as const;
export type LapisPalette = ReturnType<typeof lapisPalette>;

/*
 * «لاجورد» design tokens: the one place shapes, sizes and type come from. Every card, label,
 * amount and control reads these, so the whole app follows one pattern.
 */
export const LAPIS_FONT = {
  regular: 'Vazirmatn-Regular',
  medium: 'Vazirmatn-Medium',
  semibold: 'Vazirmatn-SemiBold',
  bold: 'Vazirmatn-Bold',
} as const;

/**
 * Eight roles, four weights. Regular reads, Medium labels, SemiBold titles and buttons,
 * Bold only for numbers and the screen title. One `display` figure per screen.
 */
export const LAPIS_TYPE = {
  display: { fontSize: 32, lineHeight: 48, fontFamily: LAPIS_FONT.bold, letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 36, fontFamily: LAPIS_FONT.bold },
  figure: { fontSize: 20, lineHeight: 32, fontFamily: LAPIS_FONT.bold },
  heading: { fontSize: 16, lineHeight: 28, fontFamily: LAPIS_FONT.semibold },
  cardTitle: { fontSize: 14, lineHeight: 24, fontFamily: LAPIS_FONT.semibold },
  body: { fontSize: 14, lineHeight: 24, fontFamily: LAPIS_FONT.regular },
  label: { fontSize: 13, lineHeight: 22, fontFamily: LAPIS_FONT.medium },
  caption: { fontSize: 12, lineHeight: 20, fontFamily: LAPIS_FONT.regular },
  kicker: { fontSize: 12, lineHeight: 20, fontFamily: LAPIS_FONT.semibold },
  micro: { fontSize: 11, lineHeight: 18, fontFamily: LAPIS_FONT.medium },
} as const;

/**
 * The only radii in the app. Nested boxes are concentric: inner = outer − padding
 * (a card of 22 with padding 8 holds tiles of 14; a tab track of 14 with padding 3 holds 11).
 */
export const LAPIS_RADIUS = { marker: 6, icon: 10, thumb: 11, tile: 14, control: 16, card: 22, hero: 26, sheet: 28, pill: 99 } as const;
/** 4-pt spacing grid. Screen edge 16, gap between cards 12, card padding 16 (8 around nested tiles). */
export const LAPIS_SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const LAPIS_LAYOUT = { screen: 16, cardGap: 12, cardPad: 16, nestedPad: 8, row: 56, control: 48, cta: 56, icon: 36 } as const;

/** Motion: touch feedback, open/close, and numbers or charts settling. */
export const LAPIS_MOTION = { fast: 150, base: 250, slow: 400, pressScale: 0.96 } as const;

/** The card shadow: soft in daylight, none at night (raised slate instead). */
export function lapisShadow(mode: 'light' | 'dark') {
  return {
    shadowColor: '#101840',
    shadowOpacity: mode === 'light' ? 0.06 : 0,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: mode === 'light' ? 2 : 0,
  } as const;
}

/** Shadow under the one main button (brand glow) in daylight; flat at night. */
export function lapisRaised(mode: 'light' | 'dark') {
  return {
    shadowColor: '#3341D6',
    shadowOpacity: mode === 'light' ? 0.3 : 0,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: mode === 'light' ? 6 : 0,
  } as const;
}

/** The one card: white with a soft shadow in daylight, a flat raised slate at night. */
export function lapisCard(mode: 'light' | 'dark') {
  return {
    backgroundColor: lapisPalette(mode).surface,
    borderRadius: LAPIS_RADIUS.card,
    padding: 16,
    ...lapisShadow(mode),
  } as const;
}

export type LapisTone = 'brand' | 'positive' | 'expense' | 'warn' | 'neutral';

/** Foreground and soft background for a meaning: money in, money out, a warning, the brand. */
export function lapisTone(p: LapisPalette, tone: LapisTone) {
  switch (tone) {
    case 'brand':
      return { fg: p.lapisText, bg: p.lapisSoft };
    case 'positive':
      return { fg: p.positive, bg: p.positiveSoft };
    case 'expense':
      return { fg: p.expense, bg: p.expenseSoft };
    case 'warn':
      return { fg: p.warn, bg: p.warnSoft };
    default:
      return { fg: p.text2, bg: p.tile };
  }
}

/**
 * One calm hue per spending category (light, dark), for its icon tile and budget bar.
 * Amber stays reserved for warnings, so no category uses it.
 */
export const CATEGORY_HUES: Record<string, readonly [string, string]> = {
  housing: ['#4A5068', '#A3A9BD'],
  food: ['#C2621B', '#F0A060'],
  transport: ['#2563C9', '#6FA3FF'],
  shopping: ['#7A4FD0', '#B79BFF'],
  bills: ['#0E8577', '#4FD1C0'],
  health: ['#0F7A55', '#3FC28E'],
  entertainment: ['#B03A6B', '#F08CB5'],
  education: ['#3341D6', '#AEB5FF'],
  travel: ['#2563C9', '#6FA3FF'],
  clothing: ['#B03A6B', '#F08CB5'],
  subscriptions: ['#5B4FD0', '#A99BFF'],
  fee: ['#6B7185', '#A3A9BD'],
  other: ['#6B7185', '#A3A9BD'],
};

/** A category's hue and its soft tile fill for the given mode. */
export function lapisCategoryHue(categoryId: string, mode: 'light' | 'dark') {
  const pair = CATEGORY_HUES[categoryId] ?? CATEGORY_HUES.other;
  const fg = pair[mode === 'dark' ? 1 : 0];
  return { fg, bg: `${fg}${mode === 'dark' ? '29' : '1A'}` };
}
