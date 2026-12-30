// The plugin's menu in Settings: a list of fonts, each row written in its own.
import { useEffect, useId, useRef, useState } from 'react';
import { HiOutlineStar, HiStar } from 'react-icons/hi2';
import Group from '../../../components/Group';
import SearchField from '../../../components/SearchField';
import { button, CELL, FIELD, ICON_BUTTON, iconButton, TEXT } from '../../../components/ui';
import { useRowBatches } from '../../../hooks/useRowBatches';
import type { TitleFont } from '../../../lib/pagePlugin';
import { TITLE } from '../../../lib/titleLook';
import { nearestWeight, SIZES, SPACINGS, type Choice, type Font, type Range } from '../lib/fonts';
import { getFonts, loadFont, message } from './load';

/** A row has to stay in sight this long before its font is fetched, so that scrolling past does not fetch hundreds. */
const REST_MS = 150;
const SELECT = `${FIELD} min-w-0 flex-1 basis-32 px-3 py-2 text-sm`;

const Star = ({ name, on, onPress }: { name: string; on: boolean; onPress: () => void }) => {
  const Icon = on ? HiStar : HiOutlineStar;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`Favorite: ${name}`}
      title={on ? 'Remove from favorites' : 'Add to favorites'}
      onClick={onPress}
      className={on ? iconButton('text-amber-300') : ICON_BUTTON}
    >
      <Icon aria-hidden="true" className="h-5 w-5" />
    </button>
  );
};

interface RowProps {
  font: Font;
  checked: boolean;
  onPick: () => void;
  favorite: boolean;
  onFavorite: () => void;
}

const Row = ({ font, checked, onPick, favorite, onFavorite }: RowProps) => {
  const row = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState<TitleFont | 'failed'>();
  const weight = nearestWeight(font.weights);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sight = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (!entry.isIntersecting) return;
      timer = setTimeout(() => {
        sight.disconnect();
        loadFont({ name: font.name, weight }).then(setLook, () => setLook('failed'));
      }, REST_MS);
    });
    sight.observe(row.current!);
    return () => {
      clearTimeout(timer);
      sight.disconnect();
    };
  }, [font.name, weight]);
  return (
    <div
      ref={row}
      className="flex h-16 items-center gap-2 pl-5 pr-3 sm:pl-8 sm:pr-6 transition-colors hover:bg-white/5 has-checked:bg-sky-500/20 has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-inset has-[input:focus-visible]:ring-sky-400"
    >
      <label className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-4">
        <input type="radio" name="title-font" checked={checked} onChange={onPick} aria-label={font.name} className="sr-only" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-slate-100">{font.name}</span>
          <span className="block truncate text-xs text-slate-400">{font.kind}</span>
        </span>
        <span
          aria-hidden="true"
          className="max-w-[60%] shrink-0 overflow-hidden whitespace-nowrap py-2 text-lg sm:text-2xl text-slate-100"
          style={typeof look === 'object' ? { fontFamily: look.family, fontWeight: look.weight } : undefined}
        >
          {typeof look === 'object' ? TITLE : <span className="text-xs text-slate-500">{look ? 'Not loaded' : '…'}</span>}
        </span>
      </label>
      <Star name={font.name} on={favorite} onPress={onFavorite} />
    </div>
  );
};

interface SliderProps {
  label: string;
  value: number;
  range: Range;
  /** The value as it is shown and read out. */
  text: string;
  onChange: (next: number) => void;
}

const Slider = ({ label, value, range, text, onChange }: SliderProps) => {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-4 sm:flex-nowrap">
      <label htmlFor={id} className="flex-1 text-sm text-slate-100 sm:w-14 sm:flex-none">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
        className="order-last h-8 w-full min-w-0 cursor-pointer accent-emerald-400 sm:order-none sm:h-6 sm:w-auto sm:flex-1"
      />
      <span aria-hidden="true" className="w-10 text-right text-sm tabular-nums text-slate-300">
        {text}
      </span>
      {/* Always there, so that the slider keeps its length under the finger. */}
      <button
        type="button"
        aria-label={`Reset ${label.toLowerCase()}`}
        disabled={value === range.usual}
        onClick={() => onChange(range.usual)}
        className={button('quiet')}
      >
        Reset
      </button>
    </div>
  );
};

interface Props {
  choice: Choice | undefined;
  /** Why the chosen font is not on the title. */
  error: string;
  onChange: (next: Choice | undefined) => void;
  /** In percent. */
  size: number;
  onSize: (next: number) => void;
  /** Added between the letters, in percent of their size. */
  spacing: number;
  onSpacing: (next: number) => void;
  favorites: string[];
  /** Gives a font its star or takes it away. */
  onFavorite: (name: string) => void;
}

const FontPicker = ({ choice, error, onChange, size, onSize, spacing, onSpacing, favorites, onFavorite }: Props) => {
  const [fonts, setFonts] = useState<Font[]>();
  const [failed, setFailed] = useState('');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [order, setOrder] = useState('used');
  const [starred, setStarred] = useState(false);
  useEffect(() => {
    let current = true;
    getFonts().then(
      (list) => current && setFonts(list),
      (e: unknown) => current && setFailed(message(e)),
    );
    return () => {
      current = false;
    };
  }, []);

  const words = search.trim().toLowerCase();
  const found = (fonts ?? []).filter(
    (f) => (!starred || favorites.includes(f.name)) && (!kind || f.kind === kind) && f.name.toLowerCase().includes(words),
  );
  if (order === 'name') found.sort((a, b) => a.name.localeCompare(b.name));
  const { rows, more, moreRef, showMore } = useRowBatches(found.length);
  const kinds = [...new Set(fonts?.map((f) => f.kind))].sort();
  const weights = fonts?.find((f) => f.name === choice?.name)?.weights ?? (choice ? [choice.weight] : []);

  return (
    <Group title="Google Fonts" footer="For trying things out. The choice is kept in this browser.">
      <div className={`${CELL} flex flex-wrap items-center gap-3`}>
        <p className="min-w-0 flex-1 basis-40 text-sm text-slate-100 wrap-anywhere">{choice?.name ?? 'The original font'}</p>
        {choice && (
          <>
            <Star name={choice.name} on={favorites.includes(choice.name)} onPress={() => onFavorite(choice.name)} />
            <select
              aria-label="Weight"
              value={choice.weight}
              onChange={(e) => onChange({ ...choice, weight: Number(e.target.value) })}
              className={`${FIELD} px-3 py-2 text-sm`}
            >
              {weights.map((w) => (
                <option className="bg-slate-900" key={w} value={w}>
                  Weight {w}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => onChange(undefined)} className={`${button('secondary', 'md')} shrink-0`}>
              Original font
            </button>
          </>
        )}
        {error && (
          <p role="alert" className={`basis-full text-sm ${TEXT.error}`}>
            {error}
          </p>
        )}
      </div>
      <div className={`${CELL} space-y-3`}>
        <Slider label="Size" value={size} range={SIZES} text={`${size}%`} onChange={onSize} />
        <Slider label="Spacing" value={spacing} range={SPACINGS} text={`${spacing > 0 ? '+' : ''}${spacing}%`} onChange={onSpacing} />
      </div>
      <div className={`${CELL} space-y-3`}>
        <SearchField
          label="Search fonts"
          value={search}
          onChange={setSearch}
          note={
            fonts &&
            (found.length
              ? `${found.length.toLocaleString()} ${found.length === 1 ? 'font' : 'fonts'}`
              : starred && !favorites.length
                ? 'No favorites yet. Press the star beside a font to keep it here.'
                : 'No font matches')
          }
        />
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            aria-pressed={starred}
            onClick={() => setStarred(!starred)}
            className={`${FIELD} flex cursor-pointer items-center justify-center gap-2 px-4 py-2 text-sm aria-pressed:border-amber-300/60 aria-pressed:bg-amber-400/15`}
          >
            <HiStar aria-hidden="true" className="h-4 w-4 text-amber-300" />
            Favorites{favorites.length > 0 && ` (${favorites.length})`}
          </button>
          <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value)} className={SELECT}>
            <option className="bg-slate-900" value="">
              All kinds
            </option>
            {kinds.map((k) => (
              <option className="bg-slate-900" key={k}>
                {k}
              </option>
            ))}
          </select>
          <select aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value)} className={SELECT}>
            <option className="bg-slate-900" value="used">
              Most used first
            </option>
            <option className="bg-slate-900" value="name">
              A to Z
            </option>
          </select>
        </div>
      </div>
      {!fonts && (
        <p role="status" className={`${CELL} text-sm ${failed ? TEXT.error : 'text-slate-400'}`}>
          {failed || 'Getting the list…'}
        </p>
      )}
      {found.length > 0 && (
        // It scrolls by itself, so the title at the top of the page stays in sight.
        <div role="radiogroup" aria-label="Fonts" className="relative max-h-[45vh] min-h-48 overflow-y-auto overscroll-contain">
          {found.slice(0, rows).map((f) => (
            <Row
              key={f.name}
              font={f}
              checked={f.name === choice?.name}
              favorite={favorites.includes(f.name)}
              onFavorite={() => onFavorite(f.name)}
              onPick={() => onChange({ name: f.name, weight: nearestWeight(f.weights) })}
            />
          ))}
          {more && (
            <button ref={moreRef} type="button" onClick={showMore} className="w-full py-4 text-sm text-slate-300">
              Show more
            </button>
          )}
        </div>
      )}
    </Group>
  );
};

export default FontPicker;
