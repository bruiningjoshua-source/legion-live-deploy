import React from 'react';
import { Gamepad2, Monitor } from 'lucide-react';

export default function GameLiveToolbar({ onSelectGame, onOpenOBS, disabled }) {
  const button = 'flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2 text-xs font-semibold text-white/80 hover:bg-white/10 disabled:opacity-40';
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={onSelectGame} disabled={disabled} className={button}>
        <Gamepad2 className="size-4" /> Select a game
      </button>
      <button type="button" onClick={onOpenOBS} disabled={disabled} className={button}>
        <Monitor className="size-4" /> Set up OBS
      </button>
    </div>
  );
}
