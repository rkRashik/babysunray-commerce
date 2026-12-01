"use client";

import { ChevronDown, CornerDownLeft, KeyRound, LogOut, Menu, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SidebarGroupLabel, useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { useSignOut } from "./auth-forms";

/**
 * A group of navigation links. Groups used now and then (`collapsible`) fold on a desktop unless the current page is in
 * them, so the daily groups fit a laptop screen; on a phone, and when the column shows icons only, every link is shown.
 */
export function NavGroup({ label, collapsible = false, containsCurrent, children }: { label: string; collapsible?: boolean; containsCurrent: boolean; children: React.ReactNode }) {
  const { expanded, isMobile } = useSidebar();
  const [open, setOpen] = useState(containsCurrent);
  const id = useId();
  const shown = !collapsible || open || isMobile || !expanded;
  return (
    <li className="pt-3 first:pt-0">
      {collapsible && expanded && !isMobile ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="flex h-8 w-full cursor-pointer items-center justify-between rounded-md px-2.5 text-xs font-medium text-sidebar-muted hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sidebar-ring focus-visible:outline-solid"
        >
          {label}
          <ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform duration-200 ease-snappy", open && "rotate-180")} />
        </button>
      ) : (
        <SidebarGroupLabel>{label}</SidebarGroupLabel>
      )}
      <div id={id} hidden={!shown}>
        {children}
      </div>
    </li>
  );
}

/** The phone's "Menu" in the bottom bar: opens every page in the sidebar sheet. */
export function MobileMenuButton({ highlighted }: { highlighted: boolean }) {
  const { setMobileOpen } = useSidebar();
  return (
    <button type="button" onClick={() => setMobileOpen(true)} aria-current={highlighted ? "page" : undefined} data-testid="admin-menu-button" className="ad-tab">
      <Menu aria-hidden="true" />
      <span>Menu</span>
    </button>
  );
}

export type CommandPage = { label: string; href: string; group: string };

/**
 * Go anywhere with the keyboard (Ctrl/⌘+K or the search button): pages the role may open, and a product search. Order
 * searches stay on the Orders page, where names and phone numbers never enter the address bar. No open or close
 * animation: it is opened many times a day from the keyboard.
 */
export function CommandMenu({ pages, canSearchProducts }: { pages: CommandPage[]; canSearchProducts: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found: CommandPage[] = pages.filter((p) => !q || p.label.toLowerCase().includes(q) || p.group.toLowerCase().includes(q));
    if (q && canSearchProducts) found.unshift({ label: `Search products for “${query.trim()}”`, href: `/admin?q=${encodeURIComponent(query.trim())}`, group: "Search" });
    return found;
  }, [pages, query, canSearchProducts]);

  function go(href: string) {
    setOpen(false);
    setQuery("");
    // A page with unsaved changes may answer by asking first (unsaved.tsx).
    if (window.dispatchEvent(new CustomEvent("ad:leave", { cancelable: true, detail: href }))) router.push(href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % Math.max(options.length, 1);
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && options[active]) {
      event.preventDefault();
      go(options[active].href);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K"
        className="ad-press flex h-9 items-center gap-2 rounded-lg border border-[#d6d0c6] bg-card px-2.5 text-sm text-muted-foreground shadow-panel hover:border-input hover:text-foreground max-sm:size-11 max-sm:justify-center max-sm:border-transparent max-sm:bg-transparent max-sm:shadow-none sm:w-56 xl:w-72"
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span className="max-sm:sr-only">Search or go to…</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 font-sans text-[0.6875rem] font-semibold text-muted-foreground sm:inline">Ctrl K</kbd>
      </button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setQuery("");
        }}
      >
        <DialogContent animate={false} showClose={false} className="top-[12vh] max-w-xl translate-y-0 gap-0 p-0 sm:p-0">
          <DialogTitle className="sr-only">Search or go to a page</DialogTitle>
          <DialogDescription className="sr-only">Type to filter; use the arrow keys and Enter to open.</DialogDescription>
          <div className="flex items-center gap-2.5 border-b px-4">
            <Search aria-hidden="true" className="size-4.5 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={`${id}-list`}
              aria-activedescendant={options[active] ? `${id}-${active}` : undefined}
              aria-label="Search or go to"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder={canSearchProducts ? "Find a page, or type a product name" : "Find a page"}
              className="h-13 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#8a7f75]"
            />
            <kbd className="rounded border bg-muted px-1.5 text-[0.6875rem] font-semibold text-muted-foreground">Esc</kbd>
          </div>
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Results" className="max-h-[min(60vh,26rem)] overflow-y-auto p-1.5">
            {options.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing matches “{query}”.</li> : null}
            {options.map((o, i) => (
              <li
                key={o.href + o.label}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => go(o.href)}
                className="flex h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm aria-selected:bg-accent"
              >
                <span className="min-w-0 flex-1 truncate font-medium">{o.label}</span>
                <span className="text-xs text-muted-foreground">{o.group}</span>
                {i === active ? <CornerDownLeft aria-hidden="true" className="size-3.5 text-muted-foreground" /> : null}
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The signed-in person: name and role, their account security, and signing out. */
export function UserMenu({ name, role }: { name: string; role: string }) {
  const { signOut, pending } = useSignOut();
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="ad-press flex h-11 cursor-pointer items-center gap-2 rounded-lg pr-1 pl-1 hover:bg-accent lg:h-10 lg:pr-2">
        {/* The visible name and role stay part of the accessible name (WCAG 2.5.3); on a phone they are read but not shown. */}
        <span className="sr-only">Account menu: </span>
        <span aria-hidden="true" className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
          {initials}
        </span>
        <span className="sr-only text-left leading-tight lg:not-sr-only lg:block">
          <span className="block max-w-36 truncate text-[0.8125rem] font-semibold">{name}</span>
          <span className="block text-xs text-muted-foreground">{role}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>
          <span className="block font-semibold">{name}</span>
          <span className="block text-xs text-muted-foreground">{role}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/admin/settings/security">
            <KeyRound aria-hidden="true" />
            Account security
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={pending}
          onSelect={(event) => {
            event.preventDefault();
            void signOut();
          }}
        >
          <LogOut aria-hidden="true" />
          {pending ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
