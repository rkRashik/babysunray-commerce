"use client";

import { createContext, useContext, useState } from "react";
import { cn } from "@/lib/utils";

// Overlays (dialogs, sheets, menus, tooltips) render inside the Admin root rather than <body>, so they inherit the scoped
// `.ad` tokens and the self-hosted font variables. Outside an AdminRoot they fall back to <body>.
const PortalContainer = createContext<HTMLElement | null>(null);

export const usePortalContainer = () => useContext(PortalContainer) ?? undefined;

/** The Admin root element: design tokens, fonts and the container every overlay renders into. */
export function AdminRoot({ className, children }: { className?: string; children: React.ReactNode }) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setRoot} className={cn("ad", className)}>
      <PortalContainer.Provider value={root}>{children}</PortalContainer.Provider>
    </div>
  );
}
