"use client";

import { useRef, useState } from "react";
import { useUnsaved } from "../../_components/unsaved";

/** Guards the one form inside it: once something is typed, leaving the page asks first. The form keeps its own buttons. */
export function UnsavedForm({ children, className }: { children: React.ReactNode; className?: string }) {
  const form = useRef<HTMLFormElement | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty, form);
  const changed = (event: React.SyntheticEvent) => {
    if (!(event.target instanceof Element)) return;
    const owner = event.target.closest("form");
    // A dialog opened from the form renders elsewhere in the page: React bubbles its events here, the DOM does not.
    if (!owner || !event.currentTarget.contains(owner)) return;
    form.current = owner;
    setDirty(true);
  };
  return (
    <div onInput={changed} onChange={changed} className={className}>
      {children}
    </div>
  );
}
