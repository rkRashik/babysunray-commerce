"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useSelection } from "../../_components/use-selection";
import { type BulkState, bulkOrdersAction } from "../actions";

// The bulk bar under the order list. Row checkboxes (class `of-check`, form `orders-bulk`, `data-step` = the step that row can
// take) live in the server-rendered table; this bar counts the ticked ones and offers the one step they share, after a
// question in the page. Each order is then changed on its own on the server, with the version this page showed, and every
// result is listed.

const STEPS = {
  pack: { button: (n: number) => `Mark ${n} packed`, ask: (n: number) => `Mark ${n} order${n === 1 ? "" : "s"} as packed?`, detail: "Each is checked again on the server; one that changed since this page loaded is not touched." },
  dispatch: {
    button: (n: number) => `Dispatch ${n} order${n === 1 ? "" : "s"}`,
    ask: (n: number) => `Dispatch ${n} order${n === 1 ? "" : "s"}?`,
    detail: "Their stock is deducted and they can no longer be cancelled. This is not undone in bulk.",
  },
} as const;
type Step = keyof typeof STEPS;

export function BulkBar({ batch }: { batch: string }) {
  const [state, action, pending] = useActionState<BulkState, FormData>(bulkOrdersAction, {});
  const { picked, reset } = useSelection("orders-bulk");
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const confirmed = useRef(false);

  // After an answer, untick everything: the rows that changed have new versions and may have left this list.
  useEffect(() => {
    if (state.results) reset();
  }, [state.results, reset]);

  const step = picked.steps.length === 1 && picked.steps[0] in STEPS ? (picked.steps[0] as Step) : null;
  const failed = state.results?.filter((r) => !r.ok).length ?? 0;

  return (
    <div className="sticky bottom-[calc(var(--ad-bar-h,4rem)+0.75rem)] z-20 space-y-3 empty:hidden lg:bottom-4">
      {picked.count > 0 ? (
        <form
          ref={form}
          id="orders-bulk"
          action={action}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary bg-card px-4 py-3 shadow-pop"
          onSubmit={(event) => {
            if (step && !confirmed.current) {
              event.preventDefault();
              setAsking(true);
            }
            confirmed.current = false;
          }}
        >
          <input type="hidden" name="batch" value={batch} />
          {step ? <input type="hidden" name="bulkAction" value={step} /> : null}
          <p className="text-sm font-semibold" role="status">
            {picked.count} selected
            {step ? null : <span className="font-normal text-muted-foreground"> · they need different steps. Pick a queue such as To pack, then select.</span>}
          </p>
          <Button type="submit" disabled={!step || pending}>
            {pending ? "Working…" : step ? STEPS[step].button(picked.count) : "Choose orders with the same step"}
          </Button>
          {step ? (
            <AlertDialog open={asking} onOpenChange={setAsking}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{STEPS[step].ask(picked.count)}</AlertDialogTitle>
                  <AlertDialogDescription>{STEPS[step].detail}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    data-testid="confirm-accept"
                    onClick={() => {
                      confirmed.current = true;
                      form.current?.requestSubmit();
                    }}
                  >
                    {STEPS[step].button(picked.count)}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </form>
      ) : (
        <form id="orders-bulk" action={action} className="hidden">
          <input type="hidden" name="batch" value={batch} />
        </form>
      )}
      {state.error ? (
        <p role="alert" className="rounded-xl bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
          {state.error}
        </p>
      ) : null}
      {state.results ? (
        <section aria-label="Bulk result" className="space-y-2 rounded-xl border bg-card p-4 shadow-panel">
          <p role="status" className="text-sm font-semibold">
            {failed === 0 ? `All ${state.results.length} orders updated.` : `${state.results.length - failed} updated, ${failed} not updated.`}
          </p>
          <ul className="divide-y text-sm">
            {state.results.map((r) => (
              <li key={r.orderId} className="flex items-start gap-2 py-1.5" data-ok={r.ok}>
                {r.ok ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />}
                <span>
                  <Link href={`/admin/orders/${r.orderId}`} className="font-medium underline underline-offset-2">
                    {r.number === null ? "Order" : `ORD-${String(r.number).padStart(6, "0")}`}
                  </Link>
                  : {r.message}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
