// The fonts there are and the one chosen, shared by the page and the server. No browser or Node globals.

/** One family of Google Fonts, as the server lists it: the most used first. */
export interface Font {
  name: string;
  /** Google's own word, such as "Sans Serif" or "Display". */
  kind: string;
  /** Upright ones, from thin to heavy. Never empty. */
  weights: number[];
}

export interface Choice {
  name: string;
  weight: number;
}

/** The title is bold unless the family has nothing near it. */
export const nearestWeight = (weights: readonly number[], wanted = 700): number =>
  weights.reduce((best, w) => (Math.abs(w - wanted) < Math.abs(best - wanted) ? w : best));

/** The stored choice, or undefined for the title's own font. It may come from an imported file, so it is not trusted. */
export const readChoice = (settings: unknown): Choice | undefined => {
  const { font } = (settings ?? {}) as { font?: Partial<Choice> | null };
  if (typeof font?.name !== 'string' || !font.name || font.name.length > 100) return undefined;
  if (!Number.isInteger(font.weight) || font.weight! < 1 || font.weight! > 1000) return undefined;
  return { name: font.name, weight: font.weight! };
};

export interface Range {
  min: number;
  max: number;
  step: number;
  usual: number;
}

/** In percent of the title's usual size. */
export const SIZES: Range = { min: 50, max: 200, step: 5, usual: 100 };
/** Added between the letters, in percent of the letter size. */
export const SPACINGS: Range = { min: -15, max: 50, step: 1, usual: 0 };

const within = (value: unknown, { min, max, usual }: Range): number =>
  typeof value === 'number' && value >= min && value <= max ? value : usual;

export const readSize = (settings: unknown): number => within((settings as { size?: unknown } | null | undefined)?.size, SIZES);
export const readSpacing = (settings: unknown): number => within((settings as { spacing?: unknown } | null | undefined)?.spacing, SPACINGS);

/** The names of the fonts with a star, in the order they got it. */
export const readFavorites = (settings: unknown): string[] => {
  const { favorites } = (settings ?? {}) as { favorites?: unknown };
  if (!Array.isArray(favorites)) return [];
  return [...new Set(favorites.filter((name): name is string => typeof name === 'string' && name !== '' && name.length <= 100))];
};

/** Families whose Latin letters are drawn as something else. */
const NOT_LETTERS = /^(Libre Barcode|Flow |Redacted)/;

/** Google's own list (fonts.google.com/metadata/fonts), cut down to what can write the title. */
export const readFonts = (list: unknown): Font[] => {
  const families = (list as { familyMetadataList?: unknown } | null)?.familyMetadataList;
  if (!Array.isArray(families)) throw new Error('Google Fonts sent a list that cannot be read');
  return (families as { family: string; category: string; subsets: string[]; popularity: number; fonts: Record<string, unknown> }[])
    .filter((f) => f.subsets.includes('latin') && !NOT_LETTERS.test(f.family))
    .sort((a, b) => a.popularity - b.popularity)
    .map((f) => ({
      name: f.family,
      kind: f.category,
      // Italics are named "700i".
      weights: Object.keys(f.fonts)
        .filter((w) => /^\d+$/.test(w))
        .map(Number)
        .sort((a, b) => a - b),
    }))
    .filter((f) => f.weights.length > 0);
};
