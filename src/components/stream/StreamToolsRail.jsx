import React, { useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

export function StreamToolButton({ icon: Icon, children, ...props }) {
  return (
    <button type="button"
      className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-stone-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-300 aria-expanded:bg-amber-300/15 aria-expanded:text-amber-200 aria-pressed:bg-amber-300/15 aria-pressed:text-amber-200"
      {...props}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </button>
  );
}

export default function StreamToolsRail({ children, className, enabled = true }) {
  const [toolTarget, setToolTarget] = useState(null);

  return (
    <>
      {enabled && (
        <Collapsible className={`pointer-events-none absolute z-30 flex w-36 max-w-[calc(100%_-_1.5rem)] flex-col items-start gap-1.5 ${className}`}>
          <CollapsibleTrigger className="group pointer-events-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/15 bg-[#161513]/95 px-3 text-xs font-semibold text-amber-100 shadow-lg hover:bg-[#29251f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            Tools
            <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
          </CollapsibleTrigger>
          <CollapsibleContent forceMount className="pointer-events-auto min-h-0 w-full overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-[#161513]/95 p-1 shadow-lg data-[state=closed]:hidden">
            <div ref={setToolTarget} className="grid gap-1" />
          </CollapsibleContent>
        </Collapsible>
      )}
      {children(enabled ? toolTarget : null)}
    </>
  );
}
