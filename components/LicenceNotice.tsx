import React from 'react';
import { HiScale } from 'react-icons/hi2';

/** Shown where a show is started or planned, and during it. The reasons are in docs/POSITIONING.md. */
const LicenceNotice: React.FC = () => (
  <div
    role="note"
    aria-label="Music licences"
    className="flex items-start gap-3 border-t border-white/10 px-5 sm:px-8 py-4 text-xs text-slate-400"
  >
    <HiScale aria-hidden="true" className="mt-0.5 w-4 h-4 shrink-0 text-amber-300" />
    <p>
      <strong className="font-semibold text-slate-200">You are the broadcaster, so music licences are up to you.</strong> Playing music to
      other people can need a licence, even through a private link, and HouseParty does not include one. Only broadcast what you have the
      right to share, send the link only to people you invite, and do not post or list it publicly.
    </p>
  </div>
);

export default LicenceNotice;
