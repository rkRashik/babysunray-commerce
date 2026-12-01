"use client";

import { createContext, useContext, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// Overlays (dialogs, sheets, menus, tooltips) render inside the Admin root rather than <body>, so they inherit the scoped
// `.ad` tokens and the self-hosted font variables. Outside an AdminRoot they fall back to <body>.
const PortalContainer = createContext<HTMLElement | null>(null);

export const usePortalContainer = () => useContext(PortalContainer) ?? undefined;

type AutoFocus = { onOpenAutoFocus?: (event: Event) => void; onCloseAutoFocus?: (event: Event) => void };

/** Returns focus to what opened an overlay. Radix does this for its own Trigger only; most of ours are opened by state. */
export function useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus }: AutoFocus) {
  const opener = useRef<Element | null>(null);
  return {
    onOpenAutoFocus: (event: Event) => {
      opener.current = document.activeElement;
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);
      const el = opener.current;
      if (event.defaultPrevented || !(el instanceof HTMLElement) || el === document.body || !el.isConnected) return;
      event.preventDefault();
      el.focus();
    },
  };
}

/** The Admin root element: design tokens, fonts and the container every overlay renders into. */
export function AdminRoot({ className, children }: { className?: string; children: React.ReactNode }) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setRoot} className={cn("ad", className)}>
      <PortalContainer.Provider value={root}>{children}</PortalContainer.Provider>
    </div>
  );
}
