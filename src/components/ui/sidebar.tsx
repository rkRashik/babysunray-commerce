"use client";

import { PanelLeft } from "lucide-react";
import { Slot } from "radix-ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

// The Admin's navigation column (shadcn/ui Sidebar, trimmed to what Admin uses). On a desktop it is a fixed column that
// collapses to icons (remembered in a cookie, Ctrl/⌘+B toggles it); below the lg breakpoint it is a sheet from the left,
// opened from the phone's bottom bar.

export const SIDEBAR_COOKIE = "ad_sidebar";
const DESKTOP = "(min-width: 1024px)";

type SidebarState = { expanded: boolean; toggle: () => void; mobileOpen: boolean; setMobileOpen: (open: boolean) => void; isMobile: boolean };
const SidebarContext = createContext<SidebarState | null>(null);

export function useSidebar(): SidebarState {
  const context = useContext(SidebarContext);
  if (!context) throw new Error("useSidebar must be used inside SidebarProvider.");
  return context;
}

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

export function SidebarProvider({ defaultExpanded, children }: { defaultExpanded: boolean; children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [mobileOpen, setMobileOpen] = useState(false);
  // Desktop layout in the server HTML; the real width once the page runs.
  const isMobile = useSyncExternalStore(subscribe, () => !window.matchMedia(DESKTOP).matches, () => false);

  const toggle = useCallback(() => {
    if (isMobile) return setMobileOpen((open) => !open);
    setExpanded((value) => {
      document.cookie = `${SIDEBAR_COOKIE}=${value ? "collapsed" : "expanded"}; path=/admin; max-age=31536000; samesite=lax`;
      return !value;
    });
  }, [isMobile]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "b" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const value = useMemo(() => ({ expanded, toggle, mobileOpen, setMobileOpen, isMobile }), [expanded, toggle, mobileOpen, isMobile]);
  return (
    <SidebarContext.Provider value={value}>
      <div data-sidebar={expanded ? "expanded" : "collapsed"} className="group/shell flex min-h-svh w-full" style={{ "--sb-w": "15.5rem", "--sb-w-icon": "4rem" } as React.CSSProperties}>
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

/** The column on a desktop; the same content in a sheet on a phone (`title` names the sheet for assistive technology). */
export function Sidebar({ title, description, className, children }: { title: string; description?: string; className?: string; children: React.ReactNode }) {
  const { isMobile, mobileOpen, setMobileOpen } = useSidebar();
  return (
    <>
      <div aria-hidden="true" className="hidden w-(--sb-w) shrink-0 bg-sidebar transition-[width] duration-200 ease-snappy group-data-[sidebar=collapsed]/shell:w-(--sb-w-icon) motion-reduce:transition-none lg:block" />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden w-(--sb-w) flex-col overflow-hidden bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-snappy group-data-[sidebar=collapsed]/shell:w-(--sb-w-icon) motion-reduce:transition-none lg:flex",
          className,
        )}
      >
        {children}
      </aside>
      {isMobile ? (
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="left"
            data-testid="admin-menu"
            onCloseAutoFocus={(event) => {
              const opener = document.querySelector<HTMLElement>('[data-testid="admin-menu-button"]');
              if (opener) {
                event.preventDefault();
                opener.focus();
              }
            }}
            className="w-[min(19rem,86vw)] border-r-0 bg-sidebar text-sidebar-foreground [&>button]:text-sidebar-muted [&>button:hover]:bg-sidebar-accent [&>button:hover]:text-white">
            <SheetTitle className="sr-only">{title}</SheetTitle>
            {description ? <SheetDescription className="sr-only">{description}</SheetDescription> : null}
            <div className="flex min-h-0 flex-1 flex-col" data-mobile="true">
              {children}
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  );
}

export function SidebarTrigger({ className, ...props }: React.ComponentProps<"button">) {
  const { toggle, expanded } = useSidebar();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={expanded ? "Collapse the menu" : "Expand the menu"}
      aria-keyshortcuts="Control+B"
      className={cn("ad-press inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground lg:size-9", className)}
      {...props}
    >
      <PanelLeft aria-hidden="true" className="size-4.5" />
    </button>
  );
}

export function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex shrink-0 flex-col gap-2 p-3", className)} {...props} />;
}

export function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto px-3 pb-3 [scrollbar-color:#5a4c42_transparent]", className)} {...props} />;
}

export function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex shrink-0 flex-col gap-1 border-t border-sidebar-border p-3", className)} {...props} />;
}

export function SidebarGroupLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex h-8 shrink-0 items-center px-2.5 text-xs font-semibold text-sidebar-muted transition-opacity duration-150 group-data-[sidebar=collapsed]/shell:lg:pointer-events-none group-data-[sidebar=collapsed]/shell:lg:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul className={cn("flex flex-col gap-0.5", className)} {...props} />;
}

/**
 * A navigation link. The current page has a short amber tick at its left edge (the tape's mark) and a raised ground. When
 * the column is collapsed to icons, the label moves into a tooltip and stays the link's accessible name.
 */
export function SidebarMenuButton({ asChild = false, isActive = false, label, icon, className, children, ...props }: React.ComponentProps<"a"> & { asChild?: boolean; isActive?: boolean; label: string; icon: React.ReactNode }) {
  const { expanded, isMobile } = useSidebar();
  const Comp = asChild ? Slot.Root : "a";
  const button = (
    <Comp
      data-active={isActive || undefined}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "relative flex h-11 min-w-0 items-center gap-3 overflow-hidden rounded-lg px-2.5 text-[0.875rem] font-medium text-sidebar-foreground/90 no-underline transition-colors duration-150 hover:bg-sidebar-accent hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sidebar-ring focus-visible:outline-solid lg:h-9",
        "data-[active]:bg-sidebar-accent data-[active]:font-semibold data-[active]:text-white data-[active]:before:absolute data-[active]:before:top-1/2 data-[active]:before:-left-3 data-[active]:before:h-4 data-[active]:before:w-[3px] data-[active]:before:-translate-y-1/2 data-[active]:before:rounded-r-sm data-[active]:before:bg-tape",
        "[&>svg]:size-[1.125rem] [&>svg]:shrink-0 [&>svg]:text-sidebar-muted data-[active]:[&>svg]:text-tape",
        className,
      )}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {icon}
          <span className="truncate">{label}</span>
        </>
      )}
    </Comp>
  );
  if (expanded || isMobile) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** The main area beside the column. */
export function SidebarInset({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex min-w-0 flex-1 flex-col", className)} {...props} />;
}
