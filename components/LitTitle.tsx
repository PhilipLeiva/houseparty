import React, { useEffect, useRef } from 'react';
import { lightTitle } from '../lib/titleLight';
import type { TitleFont } from '../lib/pagePlugin';
import { TITLE, type TitleLook } from '../lib/titleLook';

/** Between the letters, in em: the same as `tracking-tight`. */
const SPACING = -0.025;

/** The app's name in the look chosen in Settings: real text with a gradient, and the light of lib/titleLight.ts over it. */
const LitTitle: React.FC<{ look: TitleLook; font?: TitleFont; className?: string }> = ({ look, font, className = '' }) => {
  const text = useRef<HTMLSpanElement>(null);
  const light = useRef<ReturnType<typeof lightTitle>>(null);
  const { light: on } = look;
  useEffect(() => {
    if (!on) return;
    const lit = lightTitle(text.current!);
    light.current = lit;
    return () => {
      light.current = null;
      lit?.stop();
    };
  }, [on]);
  // After the one above, so that a light just made gets its look too.
  useEffect(() => light.current?.set(look), [look]);
  // The letters may change without a change of size, which it would see by itself.
  useEffect(() => light.current?.measure(), [font]);
  return (
    // The gradient is only drawn inside the box: the padding makes room for the tail of the y.
    <span
      ref={text}
      style={
        {
          '--title-gradient': `linear-gradient(to right, ${look.colors.join(', ')})`,
          fontFamily: font?.family,
          fontWeight: font?.weight,
          fontSize: font?.size && `${font.size}em`,
          letterSpacing: `${SPACING + (font?.spacing ?? 0)}em`,
          // The space after the last letter counts as part of it: moved by half of that, a centered title looks centered.
          '--title-nudge': `${(font?.spacing ?? 0) / 2}em`,
        } as React.CSSProperties
      }
      className={`relative block w-fit cursor-default font-title pb-2 bg-clip-text text-transparent bg-(image:--title-gradient) data-lit:bg-none ${className}`}
    >
      {TITLE}
    </span>
  );
};

export default LitTitle;
