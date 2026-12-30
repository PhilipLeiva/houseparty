import React, { useEffect, useRef } from 'react';
import { lightTitle } from '../lib/titleLight';
import type { TitleLook } from '../lib/titleLook';

/** The app's name in the look chosen in Settings: real text with a gradient, and the light of lib/titleLight.ts over it. */
const LitTitle: React.FC<{ look: TitleLook; className?: string }> = ({ look, className = '' }) => {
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
  return (
    // The gradient is only drawn inside the box: the padding makes room for the tail of the y.
    <span
      ref={text}
      style={{ '--title-gradient': `linear-gradient(to right, ${look.colors.join(', ')})` } as React.CSSProperties}
      className={`relative block w-fit cursor-default pb-2 bg-clip-text text-transparent bg-(image:--title-gradient) data-lit:bg-none ${className}`}
    >
      HouseParty
    </span>
  );
};

export default LitTitle;
