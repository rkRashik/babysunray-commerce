"use client";

import { CircleAlert, PackagePlus, RefreshCw } from "lucide-react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { showSaved } from "@/components/ui/sonner";
import { receiveSizeAction, recordedKeysAction } from "../size-actions";
import { answerWithin, NO_ANSWER, pendingStore, plainNumber, receiptKeyFor, units } from "./size-values";

export type ReceiveTarget = { sku: string; label: string; product: string; productLang?: string; onHand: number; first: boolean };
type Pending = { key: string; quantity: string; note: string };
type Phase = { at: "edit" } | { at: "sending" } | { at: "unknown"; timedOut: boolean; note?: string };

/** A receipt's outcome became unknown: the page behind the panel stops showing its balance. */
const UNKNOWN = "ad:receipt-unknown";
const PHONE = "(max-width: 639px)";
const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
/** Side panels come from the right, and from the bottom on a phone. */
export const useSheetSide = (): "right" | "bottom" => (useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches, () => false) ? "bottom" : "right");

/** The SKUs with a receipt sent from this browser tab whose outcome is not known; read again whenever the panel opens or closes. */
export function useUnconfirmedReceipts(userId: string, skus: string[], open: unknown): string[] {
  const [unconfirmed, setUnconfirmed] = useState<string[]>([]);
  const list = skus.join(" ");
  useEffect(() => {
    const read = () => setUnconfirmed(list.split(" ").filter((sku) => sku && pendingStore.read(receiptKeyFor(userId, sku))));
    const frame = requestAnimationFrame(read);
    window.addEventListener(UNKNOWN, read);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(UNKNOWN, read);
    };
  }, [list, userId, open]);
  return unconfirmed;
}

/**
 * Receiving stock for one size, as a ledger receipt. The receipt's key is made when the panel opens and kept until its outcome
 * is known, through a lost answer and through a reload, so the same receipt is never counted twice.
 */
export function ReceiveSheet({ target, userId, onClose }: { target: ReceiveTarget | null; userId: string; onClose: () => void }) {
  const side = useSheetSide();
  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side={side}>
        {target ? (
          <>
            <SheetHeader>
              <SheetTitle>{target.first ? "Receive first stock" : "Receive stock"}</SheetTitle>
              <SheetDescription>
                <span lang={target.productLang}>{target.product}</span>, {target.label}
              </SheetDescription>
            </SheetHeader>
            <ReceiveForm key={target.sku} target={target} userId={userId} onClose={onClose} />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function ReceiveForm({ target, userId, onClose }: { target: ReceiveTarget; userId: string; onClose: () => void }) {
  const router = useRouter();
  const storeKey = receiptKeyFor(userId, target.sku);
  const id = useId();
  const [kept] = useState(() => pendingStore.read<Pending>(storeKey));
  const key = useRef(kept?.key ?? crypto.randomUUID());
  const [quantity, setQuantity] = useState(kept?.quantity ?? "");
  const [note, setNote] = useState(kept?.note ?? (target.first ? "Opening stock" : ""));
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>(kept ? { at: "unknown", timedOut: false } : { at: "edit" });
  const input = useRef<HTMLInputElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const n = units(quantity);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  const locked = phase.at !== "edit";
  useEffect(() => {
    if (phase.at !== "unknown") return;
    alert.current?.focus();
    window.dispatchEvent(new Event(UNKNOWN));
  }, [phase]);

  function recorded(count: string) {
    pendingStore.clear(storeKey);
    showSaved(`Received ${count} × ${target.label}`);
    // The panel may have been closed while the answer was on its way.
    if (mounted.current) onClose();
    router.refresh();
  }
  async function send() {
    const request: Pending = { key: key.current, quantity: plainNumber(quantity), note: note.trim() };
    pendingStore.write(storeKey, request);
    setError(null);
    setPhase({ at: "sending" });
    try {
      const answer = await answerWithin(receiveSizeAction({ ...request, sku: target.sku }));
      if (answer === NO_ANSWER) return setPhase({ at: "unknown", timedOut: true });
      if (answer.status === "recorded") return recorded(request.quantity);
      if (answer.status === "unknown") return setPhase({ at: "unknown", timedOut: false });
      // Refused: the server says nothing was recorded, so the receipt can be corrected under the same key.
      pendingStore.clear(storeKey);
      setPhase({ at: "edit" });
      setError(answer.message);
      requestAnimationFrame(() => input.current?.focus());
    } catch (e) {
      unstable_rethrow(e);
      setPhase({ at: "unknown", timedOut: false });
    }
  }
  async function check() {
    if (phase.at === "unknown" && phase.timedOut) return location.reload();
    try {
      const answer = await answerWithin(recordedKeysAction([key.current]));
      if (answer === NO_ANSWER) return setPhase({ at: "unknown", timedOut: true });
      if (answer.recorded.includes(key.current)) return recorded(plainNumber(quantity));
      setPhase({ at: "unknown", timedOut: false, note: "It is not recorded so far. Record it again: if the first attempt still arrives, it counts once." });
    } catch (e) {
      unstable_rethrow(e);
      setPhase({ at: "unknown", timedOut: false, note: "The server cannot be reached right now. Try again in a moment." });
    }
  }

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      data-keeps-unsaved=""
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (locked) return;
        if (n === "empty" || n === "invalid" || n < 1) {
          setError(n === 0 ? "A receipt needs at least 1 piece" : "Enter whole pieces, 1 or more");
          input.current?.focus();
          return;
        }
        void send();
      }}
    >
      <SheetBody className="space-y-5">
        {phase.at === "unknown" ? (
          <div ref={alert} role="alert" tabIndex={-1} className="space-y-3 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning" data-testid="receipt-unknown">
            <p className="flex gap-2 font-semibold">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              We could not confirm whether this receipt of {plainNumber(quantity)} was recorded.
            </p>
            {phase.note ? <p>{phase.note}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => void check()}>
                <RefreshCw aria-hidden="true" />
                Check what was recorded
              </Button>
              {phase.note ? (
                <Button type="button" onClick={() => void send()}>
                  Record it again
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        <dl className="grid grid-cols-2 divide-x rounded-lg border">
          <div className="px-3.5 py-2.5">
            <dt className="text-xs text-muted-foreground">On hand now</dt>
            <dd className="text-xl font-semibold tabular-nums">{phase.at === "unknown" ? "–" : target.onHand}</dd>
          </div>
          <div className="px-3.5 py-2.5">
            <dt className="text-xs text-muted-foreground">After this receipt</dt>
            <dd className="text-xl font-semibold tabular-nums">{phase.at !== "unknown" && typeof n === "number" && n > 0 ? target.onHand + n : "–"}</dd>
          </div>
        </dl>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-q`} className="block">
            Pieces received
          </Label>
          <Input
            ref={input}
            id={`${id}-q`}
            inputMode="numeric"
            autoComplete="off"
            value={quantity}
            disabled={locked}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-e` : undefined}
            onChange={(e) => {
              setQuantity(e.target.value);
              setError(null);
            }}
          />
          {error ? (
            <p id={`${id}-e`} role="alert" className="text-[0.8125rem] font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-n`} className="block">
            Note
          </Label>
          <Input id={`${id}-n`} maxLength={500} value={note} disabled={locked} onChange={(e) => setNote(e.target.value)} aria-describedby={`${id}-h`} />
          <p id={`${id}-h`} className="text-[0.8125rem] text-muted-foreground">
            Optional, kept with the receipt
          </p>
        </div>
        <p className="font-mono text-xs break-all text-muted-foreground">{target.sku}</p>
      </SheetBody>
      <div className="flex justify-end gap-2 border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
        <SheetClose asChild>
          <Button type="button" variant="outline" disabled={phase.at === "sending"}>
            {phase.at === "unknown" ? "Close" : "Cancel"}
          </Button>
        </SheetClose>
        {phase.at === "unknown" ? null : (
          <Button type="submit" disabled={phase.at === "sending"} aria-disabled={phase.at === "sending"}>
            <PackagePlus aria-hidden="true" />
            {phase.at === "sending" ? "Recording…" : "Record receipt"}
          </Button>
        )}
      </div>
    </form>
  );
}
