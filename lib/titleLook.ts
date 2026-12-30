// How the app's title looks: what Settings offers and what lib/titleLight.ts draws. No browser globals, so it can be unit tested.

/** The app's name, as the title shows it. */
export const TITLE = 'HouseParty';

/** The sliders, from 0 to 100. In the middle the light is as it was first designed. */
export const TITLE_SLIDERS = ['speed', 'shimmer', 'glow', 'depth', 'clear'] as const;
export type TitleSlider = (typeof TITLE_SLIDERS)[number];

/** From the first letter to the last, as #rrggbb. */
export type TitleColors = readonly [string, string, string, string];

export interface TitleLook extends Readonly<Record<TitleSlider, number>> {
  /** The moving light. Without it the title is a plain gradient in the same colors. */
  light: boolean;
  /** Whether a light follows the mouse. */
  pointer: boolean;
  /** The shimmer crosses once at first, then waits for the mouse, which it follows, or a tap; otherwise it passes over by itself. */
  shimmerOnHover: boolean;
  colors: TitleColors;
}

type Effects = Readonly<Record<TitleSlider, number>>;

/** The light as it was first designed. */
const EVEN: Effects = { speed: 50, shimmer: 50, glow: 50, depth: 50, clear: 50 };

/** Whole looks: colors and the light that suits them. */
export const TITLE_PRESETS: readonly { name: string; colors: TitleColors; effects: Effects }[] = [
  {
    name: 'Moonlight',
    colors: ['#f2f6ff', '#b9ccff', '#d9c9ff', '#e6fbff'],
    effects: { speed: 68, shimmer: 100, glow: 24, depth: 100, clear: 0 },
  },
  { name: 'Aurora', colors: ['#29b8ff', '#9e6bff', '#ff5cdb', '#29f2ad'], effects: EVEN },
  { name: 'Sunset', colors: ['#ffc53d', '#ff7a45', '#ff4d8d', '#b56bff'], effects: EVEN },
  { name: 'Ocean', colors: ['#5eead4', '#22c7f2', '#4d8dff', '#8b7bff'], effects: EVEN },
  { name: 'Candy', colors: ['#ff8ac4', '#ff5fa2', '#c77dff', '#7cc8ff'], effects: EVEN },
  { name: 'Gold', colors: ['#fff0b8', '#ffcf5c', '#ff9f43', '#ffdf94'], effects: EVEN },
];

/** The first preset. */
export const DEFAULT_TITLE_LOOK: TitleLook = {
  light: true,
  pointer: true,
  shimmerOnHover: true,
  colors: TITLE_PRESETS[0].colors,
  ...TITLE_PRESETS[0].effects,
};

const same = (a: TitleColors, b: TitleColors) => a.every((color, i) => color === b[i]);

/** The preset these colors are from, if any. */
export const presetOf = (colors: TitleColors) => TITLE_PRESETS.find((preset) => same(preset.colors, colors))?.name;

export const isDefaultLook = (look: TitleLook): boolean =>
  same(look.colors, DEFAULT_TITLE_LOOK.colors) &&
  (['light', 'pointer', 'shimmerOnHover', ...TITLE_SLIDERS] as const).every((key) => look[key] === DEFAULT_TITLE_LOOK[key]);

const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** A stored or imported look: what is missing or not usable falls back to the default. */
export const readTitleLook = (raw: unknown): TitleLook => {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_TITLE_LOOK;
  const from = raw as Record<string, unknown>;
  const flag = (key: 'light' | 'pointer' | 'shimmerOnHover') => (typeof from[key] === 'boolean' ? from[key] : DEFAULT_TITLE_LOOK[key]);
  const amount = (key: TitleSlider) => {
    const v = from[key];
    return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : DEFAULT_TITLE_LOOK[key];
  };
  const { colors } = from;
  return {
    light: flag('light'),
    pointer: flag('pointer'),
    shimmerOnHover: flag('shimmerOnHover'),
    colors:
      Array.isArray(colors) && colors.length === 4 && colors.every(isColor)
        ? (colors.map((c) => c.toLowerCase()) as unknown as TitleColors)
        : DEFAULT_TITLE_LOOK.colors,
    speed: amount('speed'),
    shimmer: amount('shimmer'),
    glow: amount('glow'),
    depth: amount('depth'),
    clear: amount('clear'),
  };
};
