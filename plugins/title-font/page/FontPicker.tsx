// The plugin's menu in Settings: a list of fonts, each row written in its own.
import { useEffect, useRef, useState } from 'react';
import Group from '../../../components/Group';
import SearchField from '../../../components/SearchField';
import { button, CELL, FIELD, TEXT } from '../../../components/ui';
import { useRowBatches } from '../../../hooks/useRowBatches';
import type { TitleFont } from '../../../lib/pagePlugin';
import { TITLE } from '../../../lib/titleLook';
import { nearestWeight, type Choice, type Font } from '../lib/fonts';
import { getFonts, loadFont, message } from './load';

/** A row has to stay in sight this long before its font is fetched, so that scrolling past does not fetch hundreds. */
const REST_MS = 150;
const SELECT = `${FIELD} min-w-0 flex-1 basis-32 px-3 py-2 text-sm`;

const Row = ({ font, checked, onPick }: { font: Font; checked: boolean; onPick: () => void }) => {
  const row = useRef<HTMLLabelElement>(null);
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
    <label
      ref={row}
      className="flex h-16 cursor-pointer items-center gap-4 px-5 sm:px-8 transition-colors hover:bg-white/5 has-checked:bg-sky-500/20 has-focus-visible:ring-2 has-focus-visible:ring-inset has-focus-visible:ring-sky-400"
    >
      <input type="radio" name="title-font" checked={checked} onChange={onPick} aria-label={font.name} className="sr-only" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-slate-100">{font.name}</span>
        <span className="block truncate text-xs text-slate-400">{font.kind}</span>
      </span>
      <span
        aria-hidden="true"
        className="max-w-[60%] shrink-0 overflow-hidden whitespace-nowrap py-2 text-2xl text-slate-100"
        style={typeof look === 'object' ? { fontFamily: look.family, fontWeight: look.weight } : undefined}
      >
        {typeof look === 'object' ? TITLE : <span className="text-xs text-slate-500">{look ? 'Not loaded' : '…'}</span>}
      </span>
    </label>
  );
};

interface Props {
  choice: Choice | undefined;
  /** Why the chosen font is not on the title. */
  error: string;
  onChange: (next: Choice | undefined) => void;
}

const FontPicker = ({ choice, error, onChange }: Props) => {
  const [fonts, setFonts] = useState<Font[]>();
  const [failed, setFailed] = useState('');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [order, setOrder] = useState('used');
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
  const found = (fonts ?? []).filter((f) => (!kind || f.kind === kind) && f.name.toLowerCase().includes(words));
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
        <SearchField
          label="Search fonts"
          value={search}
          onChange={setSearch}
          note={fonts && (found.length ? `${found.length.toLocaleString()} ${found.length === 1 ? 'font' : 'fonts'}` : 'No font matches')}
        />
        <div className="flex flex-wrap gap-3">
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
