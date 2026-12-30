import React from 'react';

/** The bar of a running download; without a percentage it only shows that something is going on. */
const RunProgress: React.FC<{ percent?: number }> = ({ percent }) => (
  <progress
    value={percent}
    max={100}
    aria-label="Download progress"
    className="block w-full h-1.5 overflow-hidden rounded-full appearance-none [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:bg-emerald-300 [&::-webkit-progress-value]:transition-all [&::-moz-progress-bar]:bg-emerald-300"
  />
);

export default RunProgress;
