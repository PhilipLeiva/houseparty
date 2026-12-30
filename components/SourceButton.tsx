import React, { useEffect, useRef, type ComponentType, type SVGProps } from 'react';
import type { LibrarySource } from '../lib/pagePlugin';
import { button } from './ui';

export interface ShownSource extends LibrarySource {
  /** The id of its plugin. */
  id: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** Opens a plugin's way to put files in the library. On a phone only the icon, as there is no room for the word. */
const SourceButton: React.FC<{ source: ShownSource }> = ({ source: { label, Icon, open, toggle } }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  // What was pressed to close it went away with it, so the keyboard focus comes back here.
  useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  return (
    <button
      ref={ref}
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-label={label}
      title={label}
      className={button('secondary', 'md')}
    >
      <Icon aria-hidden="true" className="w-4 h-4" /> <span className="hidden sm:inline">{label}</span>
    </button>
  );
};

export default SourceButton;
