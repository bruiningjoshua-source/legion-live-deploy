import React from 'react';

const MODES = [
  { id: 'solo',        label: 'Solo' },
  { id: 'audio_live',  label: 'Audio' },
  { id: 'multi_guest', label: 'Multi' },
  { id: 'pk_battle',   label: 'PK' },
  { id: 'game_live',   label: 'Game' },
];

export default function GoLiveStreamModeSelector({ streamType, onStreamTypeChange, disabled }) {
  return (
    <div role="group" aria-label="Stream mode" className="grid grid-cols-5 gap-1 rounded-xl border border-white/10 bg-black/25 p-1">
      {MODES.map(mode => {
        const active = streamType === mode.id;
        return (
          <button
            key={mode.id}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onStreamTypeChange(mode.id)}
            className={`min-h-10 rounded-lg text-xs font-semibold transition-colors ${active ? 'bg-white/15 text-white' : 'text-white/65 hover:bg-white/10'}`}
          >
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}
