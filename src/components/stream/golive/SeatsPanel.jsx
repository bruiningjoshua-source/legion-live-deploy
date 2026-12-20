import React from 'react';
import { X, Armchair } from 'lucide-react';

import { PANEL_SEAT_PRESETS } from '@/lib/panel-seats.mjs';

export default function SeatsPanel({ seats, onSeatsChange, onClose, disabled }) {
  return (
    <section id="studio-panel-seats" aria-labelledby="studio-panel-seats-label" className="mt-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h4 id="studio-panel-seats-label" className="text-xs font-semibold text-white">Panel seat count</h4>
          <p className="text-xs text-white/60">Includes your host seat</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close seat settings"
          className="grid size-9 shrink-0 place-items-center rounded-lg text-white/75 hover:bg-white/10 focus-visible:outline focus-visible:outline-amber-300">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {PANEL_SEAT_PRESETS.map(count => {
          const active = seats === count;
          return (
            <button
              key={count}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              onClick={() => onSeatsChange(count)}
              className={`flex min-h-11 items-center justify-center gap-1 rounded-lg border px-1 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-amber-300 disabled:opacity-60 ${
                active
                  ? 'border-amber-300/50 bg-amber-300/10 text-amber-200'
                  : 'border-white/15 text-white/75 hover:bg-white/10'
              }`}
            >
              <Armchair className="size-3.5" aria-hidden="true" />
              {count}
            </button>
          );
        })}
      </div>
    </section>
  );
}
