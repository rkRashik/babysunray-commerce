"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { Button } from "@/components/ui/button";

/** Re-reads the page's figures from the server without a full reload (scroll position and open forms stay). */
export function RefreshButton({ label = "Refresh", quiet = false }: { label?: string; quiet?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant={quiet ? "ghost" : "outline"} size="sm" onClick={() => start(() => router.refresh())} disabled={pending} aria-live="polite">
      <RefreshCw aria-hidden="true" className={pending ? "animate-spin motion-reduce:animate-none" : undefined} />
      {pending ? "Refreshing…" : label}
    </Button>
  );
}

const EVERY_MS = 5 * 60_000;

/** Someone is in the middle of something: a menu, dialog or panel is open, or a field has the focus. */
const busy = () => Boolean(document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') || document.activeElement?.matches("input, select, textarea"));

/**
 * Re-reads the page's figures every five minutes while the tab is visible and nobody is in the middle of something, and once
 * on return to a tab left for longer. Reads only (router.refresh re-renders the server component); never submits anything.
 */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      last = Date.now();
      router.refresh();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !busy()) refresh();
    }, EVERY_MS);
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() - last >= EVERY_MS) refresh();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [router]);
  return null;
}
