import React, { useId } from 'react';
import type { TitleFont } from '../lib/pagePlugin';
import {
  DEFAULT_TITLE_LOOK,
  isDefaultLook,
  presetOf,
  TITLE_PRESETS,
  type TitleColors,
  type TitleLook,
  type TitleSlider,
} from '../lib/titleLook';
import Group from './Group';
import LitTitle from './LitTitle';
import Toggle from './Toggle';
import { button, CELL } from './ui';

const SLIDERS: readonly { key: TitleSlider; label: string; low: string; high: string }[] = [
  { key: 'speed', label: 'Movement', low: 'Still', high: 'Fast' },
  { key: 'shimmer', label: 'Shimmer', low: 'None', high: 'Bright' },
  { key: 'glow', label: 'Glow', low: 'None', high: 'Strong' },
  { key: 'depth', label: 'Depth', low: 'Flat', high: 'Raised' },
  { key: 'clear', label: 'Translucency', low: 'Solid', high: 'Clear' },
];

const PLACES = ['First', 'Second', 'Third', 'Fourth'] as const;

/** The colors and the light of the app's name, with the name itself above them: the one in the header may be out of sight. */
const TitleSettings: React.FC<{ look: TitleLook; font?: TitleFont; onChange: (look: TitleLook) => void }> = ({ look, font, onChange }) => {
  const id = useId();
  const change = (part: Partial<TitleLook>) => onChange({ ...look, ...part });
  const preset = presetOf(look.colors);
  return (
    <Group title="Title" footer="Changes show at once and are kept in this browser.">
      <div aria-hidden="true" className="grid place-items-center overflow-hidden bg-black/20 px-5 pt-8 pb-6">
        <LitTitle
          look={look}
          font={font}
          className="left-(--title-nudge) text-[2.8125rem]/[1.1] sm:text-6xl font-bold tracking-tight select-none"
        />
      </div>

      <div className={CELL}>
        <p className="text-sm text-slate-100">Colors</p>
        <div role="group" aria-label="Color presets" className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {TITLE_PRESETS.map(({ name, colors, effects }) => (
            <button
              key={name}
              aria-pressed={name === preset}
              onClick={() => change({ colors, ...effects })}
              className="min-w-0 cursor-pointer rounded-xl p-1.5 text-xs text-slate-300 transition hover:bg-white/10 active:scale-95 focus-visible:outline-2 focus-visible:outline-emerald-300 aria-pressed:bg-white/15 aria-pressed:text-white"
            >
              <span
                aria-hidden="true"
                className="mb-1.5 block h-7 rounded-lg"
                style={{ backgroundImage: `linear-gradient(to right, ${colors.join(', ')})` }}
              />
              {name}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Your own colors" className="mt-4 flex flex-wrap items-center gap-3">
          <span className="mr-auto text-xs text-slate-400">Your own, from the first letter to the last</span>
          <span className="flex gap-2">
            {look.colors.map((color, i) => (
              <input
                key={PLACES[i]}
                type="color"
                aria-label={`${PLACES[i]} color`}
                value={color}
                onChange={(e) => change({ colors: look.colors.map((c, at) => (at === i ? e.target.value : c)) as unknown as TitleColors })}
                className="color-dot h-10 w-10 cursor-pointer rounded-full border-2 border-white/30 transition hover:border-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
              />
            ))}
          </span>
        </div>
      </div>

      <div className="px-5 sm:px-8 py-1">
        <Toggle
          checked={look.light}
          onChange={(light) => change({ light })}
          label="Light effects"
          description={look.light ? 'Light moves through the letters.' : 'The title is a plain gradient in your colors.'}
        />
      </div>

      {look.light && (
        <>
          <div className={`${CELL} panel-swap flex flex-col gap-4`}>
            {SLIDERS.map(({ key, label, low, high }) => (
              <div key={key} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <label htmlFor={`${id}-${key}`} className="flex-1 text-sm text-slate-100 sm:w-32 sm:flex-none">
                  {label}
                </label>
                <span className="flex w-full items-center gap-3 text-xs text-slate-400 sm:w-auto sm:flex-1">
                  <span aria-hidden="true" className="w-9">
                    {low}
                  </span>
                  <input
                    id={`${id}-${key}`}
                    type="range"
                    min={0}
                    max={100}
                    value={look[key]}
                    onChange={(e) => change({ [key]: Number(e.target.value) })}
                    className="h-6 min-w-0 flex-1 cursor-pointer accent-emerald-400"
                  />
                  <span aria-hidden="true" className="w-10">
                    {high}
                  </span>
                </span>
              </div>
            ))}
            <p className="hidden text-xs text-amber-300 motion-reduce:block">
              Your device asks for less movement, so the title stands still.
            </p>
          </div>
          <div className="px-5 sm:px-8 py-1">
            <Toggle
              checked={look.shimmerOnHover}
              onChange={(shimmerOnHover) => change({ shimmerOnHover })}
              label="Shimmer on hover or tap"
              description={
                look.shimmerOnHover
                  ? 'The shimmer crosses once when the page opens. After that it follows your mouse over the title, or crosses when you tap.'
                  : 'The shimmer crosses the title by itself.'
              }
            />
          </div>
          <div className="px-5 sm:px-8 py-1">
            <Toggle
              checked={look.pointer}
              onChange={(pointer) => change({ pointer })}
              label="Follow the pointer"
              description="A second light follows your mouse near the title."
            />
          </div>
        </>
      )}

      {!isDefaultLook(look) && (
        <div className={`${CELL} text-center`}>
          <button onClick={() => onChange(DEFAULT_TITLE_LOOK)} className={button('quiet')}>
            Back to the original title
          </button>
        </div>
      )}
    </Group>
  );
};

export default TitleSettings;
