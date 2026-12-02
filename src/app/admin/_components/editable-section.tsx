"use client";

import { Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CancelEdit } from "./action-form";

const LEAVE = "Leave this page? Your changes have not been saved.";
const DISCARD = "Discard your changes? Nothing you changed here will be saved.";

/**
 * A settings card that shows the saved values as text and becomes a form only after "Edit" (stable settings that are
 * rarely changed: store details, delivery charges). The edit form is an ActionForm: its idempotency key, version check
 * and error handling are unchanged; it shows Cancel beside its submit button. Once something is typed, leaving the page
 * or cancelling asks first. The page gives this a `key` that changes when the record's version changes, so a successful
 * save (which reloads the page with the new version) shows the saved values again.
 */
export function EditableSection({ title, editLabel, view, children }: { title: string; editLabel: string; view: React.ReactNode; children: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const id = `section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  useLeaveGuard(editing && dirty);

  useEffect(() => {
    if (editing) body.current?.querySelector<HTMLElement>("input:not([type=hidden]), textarea, select")?.focus();
    else if (restoreFocus.current) editButton.current?.focus();
    restoreFocus.current = false;
  }, [editing]);

  function cancel() {
    if (dirty && !window.confirm(DISCARD)) return;
    restoreFocus.current = true;
    setDirty(false);
    setEditing(false);
  }

  return (
    <section aria-labelledby={id} className="min-w-0 rounded-xl border bg-card shadow-panel" data-editing={editing ? "true" : undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <h2 id={id} className="scroll-mt-20 text-[0.9375rem] font-semibold">
          {title}
        </h2>
        {editing ? (
          <Badge tone="tape">Editing</Badge>
        ) : (
          <Button ref={editButton} type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            {editLabel}
          </Button>
        )}
      </div>
      <div className="space-y-4 border-t px-5 py-4">
        {editing ? (
          <div ref={body} onInput={() => setDirty(true)}>
            <CancelEdit.Provider value={cancel}>{children}</CancelEdit.Provider>
          </div>
        ) : (
          view
        )}
      </div>
    </section>
  );
}

/** While `active`, closing or reloading the tab and following a link on the page ask before the typed changes are lost. */
export function useLeaveGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // Capture phase on the document runs before Next.js handles the link, so a refusal stops the navigation.
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.getAttribute("target") === "_blank") return;
      // A jump within this page (#section-…) loses nothing.
      const to = new URL((link as HTMLAnchorElement).href, location.href);
      if (to.hash && to.pathname === location.pathname && to.search === location.search) return;
      if (!window.confirm(LEAVE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [active]);
}
