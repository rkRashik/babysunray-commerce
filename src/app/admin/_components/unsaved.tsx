"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

// Unsaved changes on a page with one or more forms: the header's Save and Discard for the section's form, and one question
// before anything that would lose what was typed: a link, the browser's Back, the command menu, another form on the page.
// Closing or reloading the tab asks through the browser.

/** A section's form as the page header needs it. */
type HeaderForm = { formId: string; dirty: boolean; pending: boolean; discard: () => void; /** Something was sent and its outcome is not known. */ unconfirmed?: boolean };
type Host = {
  header: HeaderForm | null;
  setHeader: (form: HeaderForm | null) => void;
  /** Marks a form (by a stable token) as holding unsaved changes, or not. */
  mark: (token: object, dirty: boolean, form?: HTMLFormElement | null) => void;
};
const HostContext = createContext<Host | null>(null);

/** The Navigation API, where the browser has it (not yet in every TypeScript DOM library). */
type Traversal = Event & { navigationType: string; destination: { key: string } };
type NavigationApi = EventTarget & { traverseTo: (key: string) => unknown };

export function UnsavedProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const forms = useRef(new Map<object, HTMLFormElement | null>());
  const [dirty, setDirty] = useState(false);
  const [header, setHeader] = useState<HeaderForm | null>(null);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const passing = useRef(false);

  const mark = useCallback((token: object, isDirty: boolean, form?: HTMLFormElement | null) => {
    if (isDirty) forms.current.set(token, form ?? null);
    else forms.current.delete(token);
    setDirty(forms.current.size > 0);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const ask = (go: () => void) => setLeave(() => go);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!passing.current) event.preventDefault();
    };
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || passing.current || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === "_blank") return;
      const to = new URL(link.href, location.href);
      if (to.pathname === location.pathname && to.search === location.search) return;
      event.preventDefault();
      event.stopPropagation();
      ask(() => router.push(to.pathname + to.search + to.hash));
    };
    const submit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || passing.current || form.dataset.keepsUnsaved !== undefined) return;
      if ([...forms.current.values()].includes(form)) {
        // Its own save. A plain upload form leaves the page to send it: the browser does not ask about that.
        if (forms.current.size === 1) {
          passing.current = true;
          setTimeout(() => (passing.current = false), 1000);
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const submitter = event.submitter;
      ask(() => form.requestSubmit(submitter instanceof HTMLButtonElement && submitter.isConnected ? submitter : null));
    };
    const command = (event: Event) => {
      event.preventDefault();
      const href = (event as CustomEvent<string>).detail;
      ask(() => router.push(href));
    };
    const navigation = (window as unknown as { navigation?: NavigationApi }).navigation;
    const traverse = (event: Event) => {
      const { navigationType, destination } = event as Traversal;
      if (navigationType !== "traverse" || !event.cancelable || passing.current) return;
      event.preventDefault();
      ask(() => void navigation?.traverseTo(destination.key));
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit, true);
    window.addEventListener("ad:leave", command);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
      document.removeEventListener("submit", submit, true);
      window.removeEventListener("ad:leave", command);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, [dirty, router]);

  const host = useMemo(() => ({ header, setHeader, mark }), [header, mark]);
  return (
    <HostContext.Provider value={host}>
      {children}
      <AlertDialog open={leave !== null} onOpenChange={(open) => !open && setLeave(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>The changes you made on this page have not been saved. If you leave now, they are lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              destructive
              onClick={() => {
                const go = leave;
                setLeave(null);
                passing.current = true;
                header?.discard();
                forms.current.clear();
                setDirty(false);
                // After this commit has removed the listeners; the next change on the page is guarded again.
                setTimeout(() => {
                  go?.();
                  passing.current = false;
                });
              }}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </HostContext.Provider>
  );
}

/** Marks a form as unsaved while `dirty`; without a provider it does nothing. */
export function useUnsaved(dirty: boolean, form?: React.RefObject<HTMLFormElement | null>) {
  const mark = useContext(HostContext)?.mark;
  const token = useRef({});
  useEffect(() => {
    const own = token.current;
    mark?.(own, dirty, form?.current);
    return () => mark?.(own, false);
  }, [mark, dirty, form]);
}

/** Gives the page header this section's Save and Discard (the form is found by its id). */
export function useHeaderForm({ formId, dirty, pending, discard, unconfirmed }: HeaderForm) {
  const setHeader = useContext(HostContext)?.setHeader;
  const latest = useRef(discard);
  useEffect(() => {
    latest.current = discard;
  });
  useEffect(() => {
    setHeader?.({ formId, dirty, pending, unconfirmed, discard: () => latest.current() });
  }, [setHeader, formId, dirty, pending, unconfirmed]);
  useEffect(() => () => setHeader?.(null), [setHeader]);
}

/** In the page header: what is unsaved, Discard and Save. Nothing while the section has no form. */
export function HeaderSave() {
  const header = useContext(HostContext)?.header;
  if (!header) return null;
  const { dirty, pending, formId, discard, unconfirmed } = header;
  return (
    <div className="flex items-center gap-2 max-sm:has-[button]:w-full" data-testid="header-save">
      <span aria-live="polite" className="flex items-center gap-1.5 text-[0.8125rem] whitespace-nowrap text-muted-foreground data-[dirty]:font-semibold data-[dirty]:text-warning max-sm:mr-auto" data-dirty={dirty || unconfirmed || undefined}>
        {dirty || unconfirmed ? <span aria-hidden="true" className="size-2 rounded-full bg-tape" /> : null}
        {dirty ? "Unsaved changes" : unconfirmed ? "Not confirmed" : "All changes saved"}
      </span>
      {dirty ? (
        <>
          <Button type="button" variant="outline" onClick={discard} disabled={pending}>
            Discard
          </Button>
          <Button type="submit" form={formId} disabled={pending} aria-disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </>
      ) : null}
    </div>
  );
}
