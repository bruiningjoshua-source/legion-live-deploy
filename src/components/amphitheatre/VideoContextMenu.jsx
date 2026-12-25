import React from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { MoreVertical } from 'lucide-react';

export default function VideoContextMenu({ title, actions }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`More options for ${title}`} className="shrink-0 w-7 h-7 flex items-center justify-center text-white/60 hover:text-white">
          <MoreVertical className="w-4 h-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48 bg-[#1a1a1e] border-white/10 text-white">
        {actions.map(({ label, onSelect, disabled }) => (
          <DropdownMenuItem key={label} onSelect={onSelect} disabled={disabled} className="cursor-pointer">
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
