// The page part of the title font plugin: a menu in Settings to try Google Fonts on the title. For choosing a font while the
// app is being designed, not for everyone.
import { useEffect, useMemo, useState } from 'react';
import { HiLanguage } from 'react-icons/hi2';
import Group from '../../../components/Group';
import { CELL } from '../../../components/ui';
import type { PageHost, PagePlugin, PluginPage, TitleFont } from '../../../lib/pagePlugin';
import { readChoice, readFavorites, readSize, readSpacing, SIZES, SPACINGS } from '../lib/fonts';
import FontPicker from './FontPicker';
import { loadFont, message } from './load';

const usePage = ({ health, settings, saveSettings }: PageHost): PluginPage => {
  const server = Boolean(health?.ok && health.loggedIn);
  const choice = readChoice(settings);
  const { name, weight } = choice ?? {};
  const size = readSize(settings);
  const spacing = readSpacing(settings);
  const favorites = readFavorites(settings);
  const save = (part: object) => saveSettings((old) => ({ ...(old as object | undefined), ...part }));
  const [font, setFont] = useState<TitleFont>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!server || !name || !weight) return;
    let current = true;
    loadFont({ name, weight }).then(
      (next) => {
        if (!current) return;
        setFont(next); // until then the one before it stays
        setError('');
      },
      (e: unknown) => {
        if (!current) return;
        setFont(undefined);
        setError(`${name}: ${message(e)}`);
      },
    );
    return () => {
      current = false;
    };
  }, [server, name, weight]);

  const shown = name ? font : undefined;
  const titleFont = useMemo(
    () =>
      shown || size !== SIZES.usual || spacing !== SPACINGS.usual ? { ...shown, size: size / 100, spacing: spacing / 100 } : undefined,
    [shown, size, spacing],
  );

  return {
    Icon: HiLanguage,
    titleFont,
    settings: {
      summary: choice?.name ?? 'Try Google Fonts',
      content: server ? (
        <FontPicker
          choice={choice}
          error={choice ? error : ''}
          onChange={(next) => save({ font: next ?? null })}
          size={size}
          onSize={(next) => save({ size: next })}
          spacing={spacing}
          onSpacing={(next) => save({ spacing: next })}
          favorites={favorites}
          onFavorite={(font) =>
            // From what is stored now, so that two quick presses both count.
            saveSettings((old) => {
              const stars = readFavorites(old);
              return {
                ...(old as object | undefined),
                favorites: stars.includes(font) ? stars.filter((f) => f !== font) : [...stars, font],
              };
            })
          }
        />
      ) : (
        <p className="px-1 text-sm text-slate-400">Trying fonts needs the container, signed in.</p>
      ),
    },
    help: {
      summary: 'Try Google Fonts on the title',
      content: (
        <Group title="How it works">
          <div className={`${CELL} space-y-2 text-sm text-slate-300`}>
            <p>Pick a font in Settings, Title font. The title at the top changes at once, and the choice is kept in this browser.</p>
            <p>With a font picked, the up and down arrow keys go through the list.</p>
            <p>The star keeps a font as a favorite. Press Favorites to list only those, and compare them with the arrow keys.</p>
            <p>Your container fetches the fonts from Google. Google sees the address of your container, not who opens this page.</p>
          </div>
        </Group>
      ),
    },
  };
};

const titleFontPage: PagePlugin = { id: 'title-font', name: 'Title font', usePage };
export default titleFontPage;
