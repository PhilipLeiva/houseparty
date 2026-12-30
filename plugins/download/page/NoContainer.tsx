import React from 'react';

/** Under the command when there is no container to run it in. */
const NoContainer: React.FC = () => (
  <div className="px-5 sm:px-8 pb-6 text-center text-sm text-slate-400">
    <p>
      <span className="text-slate-200">This page only builds the command.</span> Paste it into your own terminal, with{' '}
      <span className="font-mono">yt-dlp</span> and <span className="font-mono">ffmpeg</span> installed (see Help).
    </p>
    <p className="mt-1 text-xs text-slate-500">
      For one-click downloads with nothing to install, run HouseParty in Docker. See the README.
    </p>
  </div>
);

export default NoContainer;
