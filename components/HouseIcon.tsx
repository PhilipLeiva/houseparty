import React from 'react';

/**
 * The house of the favicon (public/favicon.svg) in one colour, to stand beside the other icons. A gap is left under the roof,
 * which has its own colour there, and the door and windows are holes.
 */
const HouseIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg viewBox="4 4 56 56" fill="currentColor" {...props}>
    <path d="M43 12h7v12h-7z" />
    <path fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" d="M8 32 32 12l24 20" />
    <path
      fillRule="evenodd"
      d="M13 36 32 20l19 16v17a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2zM26 55V42a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v13zM17 36h7v8h-7zm23 0h7v8h-7z"
    />
  </svg>
);

export default HouseIcon;
