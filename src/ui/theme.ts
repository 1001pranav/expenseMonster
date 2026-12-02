import { useColorScheme, type TextStyle } from 'react-native';
import { useStore } from '@/db/store';

/**
 * "Liquid glass" (design canvas, round D): a cool grey page, white cards that float on a soft shadow,
 * one cobalt accent, and a deep-navy hero at the top of each tab with frosted cards on it. Expenses
 * stay plain ink (they're most rows); income is green and always carries a + sign or an arrow-in
 * icon, so colour is never the only cue. Red and amber are for status only (overdue, over budget,
 * due soon). Muted and faint text keep 4.5:1 against bg and surface in both schemes.
 */
const palette = {
  light: {
    bg: '#F2F4F8',
    surface: '#FFFFFF',
    /** Keypad keys, unselected chips, skeletons, segmented tracks. */
    surfaceAlt: '#E7EAF0',
    /** Sheets and anything that floats over other content. */
    elevated: '#FFFFFF',
    border: '#EDF0F5',
    /** Input and control outlines: 3:1 against the page, as WCAG asks of UI boundaries. */
    borderStrong: '#8A93A6',
    /** Cards. Kept under the old names so call sites don't change. */
    glass: '#FFFFFF',
    glassBorder: '#E4E8F0',
    /** Bars pinned to the screen edge (footer). */
    chrome: '#F2F4F8',
    text: '#11182B',
    textMuted: '#3D4659',
    textFaint: '#5E6678',
    primary: '#2457D6',
    primaryText: '#FFFFFF',
    primarySoft: '#E6EDFC',
    primaryOnSoft: '#2457D6',
    good: '#0F7A4A',
    goodSoft: '#E3F3EA',
    goodText: '#0F7A4A',
    /** Money coming in (income, refunds, money owed to you). */
    income: '#0F7A4A',
    incomeSoft: '#E3F3EA',
    incomeText: '#0F7A4A',
    /** Status only: overdue, over budget, delete. Ordinary expense amounts use `text`. */
    expense: '#C22D1C',
    expenseSoft: '#FDE8E6',
    expenseText: '#B42318',
    warn: '#915A00',
    warnSoft: '#FBF0DC',
    warnText: '#915A00',
    info: '#2457D6',
    infoSoft: '#E6EDFC',
    infoText: '#2457D6',
    overlay: 'rgba(10,16,40,0.32)',
    chartTrack: '#E4E8F0',
    /** The floating tab bar's frosted fill (over a blur where the platform has one). */
    tabBar: 'rgba(255,255,255,0.72)',
    /** Android has no blur behind the bar: nearly opaque, or the rows under it read through the labels. */
    tabBarSolid: 'rgba(255,255,255,0.96)',
    tabBarBorder: 'rgba(255,255,255,0.8)',
    /** The navy hero at the top of each tab, lock screen and onboarding. */
    heroBase: '#13235A',
    heroGlow: '#4C6FF5',
    heroGlow2: '#2BB3C0',
  },
  dark: {
    bg: '#0B1020',
    surface: '#151B2E',
    surfaceAlt: '#1F2639',
    elevated: '#182035',
    border: '#232B40',
    borderStrong: '#6E7891',
    glass: '#151B2E',
    glassBorder: '#232B40',
    chrome: '#0B1020',
    text: '#EEF1F8',
    textMuted: '#B9C0D0',
    textFaint: '#99A2B6',
    primary: '#8FAEFF',
    primaryText: '#0B1638',
    primarySoft: 'rgba(143,174,255,0.16)',
    primaryOnSoft: '#C2D3FF',
    good: '#6FCF97',
    goodSoft: 'rgba(111,207,151,0.14)',
    goodText: '#6FCF97',
    income: '#6FCF97',
    incomeSoft: 'rgba(111,207,151,0.14)',
    incomeText: '#6FCF97',
    expense: '#FF8A80',
    expenseSoft: 'rgba(255,138,128,0.14)',
    expenseText: '#FF8A80',
    warn: '#F0B860',
    warnSoft: 'rgba(240,184,96,0.14)',
    warnText: '#F0B860',
    info: '#8FAEFF',
    infoSoft: 'rgba(143,174,255,0.16)',
    infoText: '#8FAEFF',
    overlay: 'rgba(0,0,0,0.6)',
    chartTrack: '#232B40',
    tabBar: 'rgba(24,32,53,0.78)',
    tabBarSolid: 'rgba(24,32,53,0.97)',
    tabBarBorder: 'rgba(255,255,255,0.12)',
    heroBase: '#0E1A45',
    heroGlow: '#3A5BD9',
    heroGlow2: '#1E8C97',
  },
};

/**
 * Tile names kept for call sites; colour doesn't encode what a tile is. Only `brand` is filled
 * (the accent), every other tile is a neutral square with a muted icon (see GradientTile).
 */
export const gradients = {
  brand: ['#2457D6', '#2457D6'],
  violet: ['#2457D6', '#2457D6'],
  sunset: ['#2457D6', '#2457D6'],
  rose: ['#2457D6', '#2457D6'],
  mint: ['#2457D6', '#2457D6'],
  ocean: ['#2457D6', '#2457D6'],
  marigold: ['#2457D6', '#2457D6'],
  ink: ['#2457D6', '#2457D6'],
} as const;
export type GradientName = keyof typeof gradients;

export type Colors = typeof palette.light;

export const space = (n: number) => n * 8;
/** Icon tiles sm, inputs md, cards lg, the hero's frosted cards and sheets xl. */
export const radius = { sm: 10, md: 14, lg: 22, xl: 28, pill: 999 };

/**
 * The system font (SF Pro on iOS, Roboto on Android): native, best dynamic-type support and true
 * tabular figures. These are weights, used as `fontWeight: fonts.bold`; names kept from the old
 * Manrope cuts so call sites read the same.
 */
export const fonts = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  display: '700',
  displaySemi: '600',
} as const satisfies Record<string, TextStyle['fontWeight']>;

/** System type at iOS-like sizes: a 34 pt hero title, 20 pt section heads, 15–17 pt rows. */
export const type = {
  display: { fontWeight: '600', fontSize: 40, lineHeight: 48, letterSpacing: 0 },
  /** The big title in each tab's hero. */
  title: { fontWeight: fonts.bold, fontSize: 34, lineHeight: 41 },
  h1: { fontWeight: fonts.display, fontSize: 22, lineHeight: 28 },
  /** Section headings between cards ("Next 15 days", "Recent"). */
  section: { fontWeight: fonts.bold, fontSize: 20, lineHeight: 25 },
  h2: { fontWeight: fonts.displaySemi, fontSize: 18, lineHeight: 24 },
  h3: { fontWeight: fonts.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontWeight: fonts.regular, fontSize: 16, lineHeight: 22 },
  bodyStrong: { fontWeight: fonts.semibold, fontSize: 16, lineHeight: 22 },
  small: { fontWeight: fonts.regular, fontSize: 14, lineHeight: 20 },
  caption: { fontWeight: fonts.medium, fontSize: 12, lineHeight: 16 },
} as const satisfies Record<string, TextStyle>;
export type TypeVariant = keyof typeof type;

export function useTheme() {
  const system = useColorScheme();
  const pref = useStore((s) => s.settings.theme);
  const scheme = pref === 'system' ? (system ?? 'light') : pref;
  const colors = palette[scheme === 'dark' ? 'dark' : 'light'];
  return { colors, scheme, dark: scheme === 'dark' };
}

/** White cards float on a faint shadow; on dark, where shadows don't read, a hairline instead. */
export const shadow = (dark: boolean) =>
  dark
    ? { borderWidth: 1, borderColor: palette.dark.glassBorder }
    : { shadowColor: '#11182B', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 };

/** Mix a #RRGGBB colour towards white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const mix = (c: number) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
