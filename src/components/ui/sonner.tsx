"use client";

import { CheckCircle2, X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { Toaster as Sonner, toast } from "sonner";

const WIDE = "(min-width: 1024px)";
const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/**
 * The one place toasts appear, never over the work: the foot of the navigation column on a desktop (as wide as the column),
 * above the bottom bar on smaller screens. Save controls are at the top of a page, and errors are never only a toast.
 */
export function Toaster() {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => true);
  return (
    <Sonner
      position={wide ? "bottom-left" : "bottom-center"}
      offset={wide ? { bottom: 12, left: 12 } : { bottom: 88 }}
      mobileOffset={{ bottom: 88, left: 12, right: 12 }}
      // Under dialogs and panels (z-50), whose buttons it must never cover.
      style={{ zIndex: 45, ...(wide ? { "--width": "14rem" } : {}) } as React.CSSProperties}
      gap={8}
      containerAriaLabel="Notifications"
    />
  );
}

// Whether the page has a `done` notice, and whether its next re-run is only a client component reading the page again after a
// notice of its own: the router keeps the old `done` in that request, and the old notice must not replace the new one.
let mounted = false;
let refreshing = false;

/** A confirmation of something the server has already done, shown by a client component that then refreshes the page. */
export function showSaved(message: string) {
  refreshing = mounted;
  show(message);
}

/** One slot, announced politely, never moving focus. */
function show(message: string) {
  toast.custom(
    (t) => (
      <div role="status" className="flex w-full items-start gap-2.5 rounded-xl border bg-card py-3 pr-1.5 pl-3.5 text-sm text-card-foreground shadow-pop sm:w-[22rem] lg:w-full">
        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-success" />
        <p className="min-w-0 flex-1 leading-snug font-semibold">{message}</p>
        <button type="button" aria-label="Dismiss" onClick={() => toast.dismiss(t)} className="ad-press -my-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    ),
    { id: "admin-notice", duration: 8000 },
  );
}

/** The page's `done` notice, shown once: it stays long enough to read, pauses while hovered, and can be dismissed. */
export function SavedNotice({ message, id }: { message: string; id: string }) {
  // One slot for notices: a new one replaces the last instead of stacking (`id` only re-runs this for a new answer).
  useEffect(() => {
    mounted = true;
    return () => {
      mounted = refreshing = false;
    };
  }, []);
  useEffect(() => {
    const old = refreshing;
    refreshing = false;
    // After the Toaster has subscribed (it mounts in the same commit); the id keeps a re-render from showing it twice.
    const timer = setTimeout(
      () => {
        if (!old) show(message);
        const url = new URL(window.location.href);
        if (url.searchParams.has("done")) {
          url.searchParams.delete("done");
          window.history.replaceState(window.history.state, "", url);
        }
      },
      0,
    );
    return () => clearTimeout(timer);
  }, [message, id]);
  return null;
}
