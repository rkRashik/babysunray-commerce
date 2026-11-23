"use client";

import { CheckCircle2, X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { Toaster as Sonner, toast } from "sonner";

const PHONE = "(max-width: 639px)";
const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** The one place toasts appear: bottom right above the sticky save bars on a desktop; under the top bar on a phone. */
export function Toaster() {
  const isPhone = useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches, () => false);
  return <Sonner position={isPhone ? "top-center" : "bottom-right"} offset={{ bottom: 96, right: 24 }} mobileOffset={{ top: 64, left: 12, right: 12 }} gap={8} containerAriaLabel="Notifications" />;
}

/**
 * A confirmation of something the server has already done (the page's `done` notice). It is a status message (announced
 * politely, never moving focus), stays long enough to read, pauses while hovered, and can be dismissed.
 */
export function SavedNotice({ message, id }: { message: string; id: string }) {
  // One slot for notices: a new one replaces the last instead of stacking (`id` only re-runs this for a new answer).
  useEffect(() => {
    // After the Toaster has subscribed (it mounts in the same commit); the id keeps a re-render from showing it twice.
    const timer = setTimeout(
      () => {
        toast.custom(
          (t) => (
            <div role="status" className="flex w-full items-start gap-3 rounded-xl border bg-card py-3 pr-2 pl-3.5 text-sm text-card-foreground shadow-pop sm:w-[22rem]">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-success" />
              <p className="min-w-0 flex-1 leading-snug font-semibold">{message}</p>
              <button type="button" aria-label="Dismiss" onClick={() => toast.dismiss(t)} className="ad-press -my-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          ),
          { id: "admin-notice", duration: 8000 },
        );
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
