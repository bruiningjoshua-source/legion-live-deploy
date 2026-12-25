import React from 'react';
import { Armchair, Palette, Sparkles, Wand2, Monitor, Ghost, ImageIcon } from 'lucide-react';

// Gamification tools exported so GoLive can open them
export const GAMIFICATION_TOOLS = ['spin', 'lottery', 'challenge', 'goal'];

const TOOLS = [
  { id: 'seats',    icon: Armchair, label: 'Seats' },
  { id: 'theme',    icon: Palette,  label: 'Theme' },
  { id: 'beauty',   icon: Sparkles, label: 'Beauty' },
  { id: 'magic',    icon: Wand2,    label: 'Magic' },
  { id: 'vtuber',   icon: Ghost,    label: 'VTuber' },
  { id: 'backdrop', icon: ImageIcon, label: 'Backdrop' },
  { id: 'obs',      icon: Monitor,  label: 'OBS' },
];

export default function GoLiveToolbar({ activeTool, onToolSelect, audioOnly, showSeats, disabled }) {
  const tools = TOOLS.filter(tool => (tool.id !== 'seats' || showSeats) && (!audioOnly || ['theme', 'obs'].includes(tool.id)));
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(60px,1fr))] gap-1.5">
      {tools.map(tool => {
        const Icon = tool.icon;
        const active = activeTool === tool.id;
        return (
          <button
            key={tool.id}
            type="button"
            disabled={disabled}
            aria-expanded={tool.id === 'seats' || tool.id === 'magic' ? active : undefined}
            aria-controls={tool.id === 'seats' && active ? 'studio-panel-seats' : undefined}
            onClick={() => onToolSelect(active ? null : tool.id)}
            className={`flex min-h-12 items-center justify-center gap-1.5 rounded-lg border px-1 text-[10px] font-semibold transition-colors ${active ? 'border-amber-300/50 bg-amber-300/10 text-amber-200' : 'border-white/10 bg-white/5 text-white/75 hover:bg-white/10'}`}
          >
            <Icon className="size-3.5 shrink-0" />
            {tool.label}
          </button>
        );
      })}
    </div>
  );
}
