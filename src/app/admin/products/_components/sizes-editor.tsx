"use client";

import { CircleAlert, Minus, PackagePlus, Pencil, Plus, RefreshCw, X } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, inputClass, Label, NativeSelect } from "@/components/ui/input";
import { showSaved } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { useHeaderForm, useUnsaved } from "../../_components/unsaved";
import { recordedKeysAction, saveSizesAction } from "../size-actions";
import { EditSizeSheet, type EditableSize } from "./edit-size-sheet";
import { ReceiveSheet, type ReceiveTarget, useUnconfirmedReceipts } from "./receive-sheet";
import { answerWithin, newRow, NO_ANSWER, NO_SIZE, OTHER_SIZE, pendingStore, type Row, rowErrors, type RowErrors, sizeOf, sizesKey, skuOf, toRequest, units } from "./size-values";

export type SavedSizeRow = EditableSize & { price: string; onHand: number; available: number; neverStocked: boolean };

type Props = {
  productId: string;
  productTitle: string;
  productLang?: string;
  /** The SKU suggestion's beginning (the product's web address). */
  stem: string;
  draft: boolean;
  userId: string;
  canWrite: boolean;
  canReceive: boolean;
  saved: SavedSizeRow[];
  sizes: string[];
  colours: string[];
};
type Phase = { at: "edit" } | { at: "confirm" } | { at: "sending" } | { at: "unknown"; timedOut: boolean; checked?: "none" | "some" | "offline"; recorded?: string[] };

const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;
const sizes = (n: number) => `${n} ${n === 1 ? "size" : "sizes"}`;
export const sizeLabel = (v: { size: string | null; colour: string | null }) => [v.size || "No size", v.colour].filter(Boolean).join(", ");

/** The columns on a wide surface; on a phone each row is a card of labelled fields. */
const ROW = "grid gap-x-3 gap-y-2 border-t px-4 py-3 md:grid-cols-[8.25rem_minmax(5rem,1fr)_7.25rem_8.5rem_9.5rem] md:px-5";

/**
 * A product's sizes: saved ones (one SKU each, with its stock and what can be done with it) and new rows with a price and, for
 * those who may receive it, a starting stock. Saving sends every new row in one request: each SKU and each opening receipt is
 * its own record on the server, kept together or not at all. Each row keeps its keys through every retry.
 */
export function SizesEditor({ productId, productTitle, productLang, stem, draft, userId, canWrite, canReceive, saved, sizes: sizeChoices, colours }: Props) {
  const router = useRouter();
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const storeKey = sizesKey(userId, productId);
  const [rows, setRows] = useState<Row[]>([]);
  const [phase, setPhase] = useState<Phase>({ at: "edit" });
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<{ row: number | null; field: keyof RowErrors | null; message: string; earlier?: true } | null>(null);
  const [receive, setReceive] = useState<ReceiveTarget | null>(null);
  const [edit, setEdit] = useState<{ id: string; version: number } | null>(null);
  const unconfirmed = useUnconfirmedReceipts(userId, saved.map((v) => v.sku), receive);
  const [quick, setQuick] = useState({ open: saved.length === 0, picked: [] as string[], colour: "", price: "", error: "" });
  const adding = canWrite && draft;
  const locked = phase.at === "sending" || phase.at === "unknown";
  // Until an outcome is known, no total on this page may be presented as the balance.
  const uncertain = phase.at === "unknown" || unconfirmed.length > 0;
  const errors = rows.map((_, i) => rowErrors(rows, i, saved, stem, canReceive));
  const bad = errors.filter((e) => Object.keys(e).length > 0).length;
  const newUnits = canReceive ? rows.reduce((n, r) => n + (typeof units(r.quantity) === "number" ? (units(r.quantity) as number) : 0), 0) : 0;
  const onHand = saved.reduce((n, v) => n + v.onHand, 0);
  const reserved = saved.reduce((n, v) => n + v.reserved, 0);
  const available = saved.reduce((n, v) => n + (v.status === "active" ? v.available : 0), 0);
  const editing = edit ? (saved.find((v) => v.id === edit.id && v.version === edit.version) ?? null) : null;

  // A save whose answer never came, kept through a reload: shown as not confirmed, with the same keys. Read after the first
  // paint, so the server's page and the browser's first one agree.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const kept = pendingStore.read<Row[]>(storeKey);
      if (kept?.length) {
        setRows(kept);
        setPhase({ at: "unknown", timedOut: false });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [storeKey]);
  useEffect(() => {
    if (phase.at === "unknown" || refused) summary.current?.focus();
  }, [phase.at, refused]);

  function reset() {
    setRows([]);
    setTried(false);
    setRefused(null);
    setPhase({ at: "edit" });
  }
  const dirty = rows.length > 0 && phase.at !== "unknown";
  useUnsaved(dirty, form);
  useHeaderForm({ formId, dirty, pending: phase.at === "sending", unconfirmed: uncertain, discard: reset });

  const change = (i: number, patch: Partial<Row>) => {
    setRefused(null);
    setRows((current) => current.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };
  function add(row: Row) {
    setRows((current) => [...current, row]);
    requestAnimationFrame(() => document.getElementById(`${row.variantKey}-size`)?.focus());
  }

  function finished(count: number, received: number) {
    pendingStore.clear(storeKey);
    reset();
    setQuick((q) => ({ ...q, open: false }));
    showSaved(received ? `${sizes(count)} saved, ${pieces(received)} received` : canReceive ? `${sizes(count)} saved` : `${sizes(count)} saved, no stock recorded`);
    router.refresh();
  }
  async function send() {
    pendingStore.write(storeKey, rows);
    setRefused(null);
    setPhase({ at: "sending" });
    try {
      const answer = await answerWithin(saveSizesAction({ productId, rows: rows.map((r) => toRequest(r, stem, canReceive)) }));
      if (answer === NO_ANSWER) return setPhase({ at: "unknown", timedOut: true });
      if (answer.status === "saved") return finished(answer.saved.length, answer.saved.reduce((n, s) => n + s.received, 0));
      if (answer.status === "unknown") return setPhase({ at: "unknown", timedOut: false });
      // Refused: the server says nothing of it was saved, so the rows can be corrected under the same keys.
      pendingStore.clear(storeKey);
      setPhase({ at: "edit" });
      setRefused(answer);
    } catch (e) {
      unstable_rethrow(e);
      setPhase({ at: "unknown", timedOut: false });
    }
  }
  async function check() {
    if (phase.at === "unknown" && phase.timedOut) return location.reload();
    const sent = rows.map((r) => toRequest(r, stem, canReceive));
    const needed = sent.flatMap((r) => [r.variantKey, ...(Number(r.quantity) > 0 ? [r.receiptKey] : [])]);
    try {
      const answer = await answerWithin(recordedKeysAction(needed));
      if (answer === NO_ANSWER) return setPhase({ at: "unknown", timedOut: true });
      const { recorded } = answer;
      if (recorded.length === needed.length) return finished(rows.length, newUnits);
      setPhase({ at: "unknown", timedOut: false, checked: recorded.length ? "some" : "none", recorded });
    } catch (e) {
      unstable_rethrow(e);
      setPhase({ at: "unknown", timedOut: false, checked: "offline" });
    }
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (locked || rows.length === 0) return;
    setTried(true);
    if (bad) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (newUnits > 0) setPhase({ at: "confirm" });
    else void send();
  }
  function addPicked() {
    if (!quick.picked.length) return setQuick({ ...quick, error: "Pick at least one size" });
    setRows((current) => [...current, ...quick.picked.map((choice) => newRow({ choice, colour: quick.colour, price: quick.price }))]);
    setQuick({ ...quick, picked: [], error: "" });
  }

  return (
    <div className="space-y-5" data-unconfirmed={uncertain || undefined}>
      {canWrite && !canReceive && draft ? <p className="rounded-lg bg-muted px-4 py-2.5 text-[0.8125rem]">You add sizes without stock. The Owner, a Store Manager or Inventory Staff receive it.</p> : null}
      {!canWrite ? <p className="rounded-lg bg-muted px-4 py-2.5 text-[0.8125rem]">{canReceive ? "You can receive stock. Sizes and prices are changed by the Owner, a Store Manager or Catalogue Staff." : "Sizes, prices and stock are read only for your role."}</p> : null}

      <form ref={form} id={formId} onSubmit={submit} noValidate className="space-y-3">
        {phase.at === "unknown" ? (
          <Unknown ref={summary} phase={phase} rows={rows} stem={stem} canReceive={canReceive} onCheck={check} onSend={send} onEdit={() => { pendingStore.clear(storeKey); setPhase({ at: "edit" }); }} />
        ) : refused || (tried && bad > 0) ? (
          <div ref={summary} role="alert" tabIndex={-1} className="flex gap-2 rounded-lg border border-[#efc6bd] bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{refused ? `${refused.earlier ? "" : "Nothing was saved. "}${refused.row === null ? "" : `New row ${refused.row + 1}: `}${refused.message}` : bad === 1 ? "1 new row needs attention" : `${bad} new rows need attention`}</span>
          </div>
        ) : null}

        <section aria-label="Sizes and stock" className="overflow-hidden rounded-xl border bg-card">
          <div role="table" aria-label="Sizes, prices and stock">
            <div role="row" className="hidden gap-x-3 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[8.25rem_minmax(5rem,1fr)_7.25rem_8.5rem_9.5rem]">
              <span role="columnheader">Size</span>
              <span role="columnheader">Colour</span>
              <span role="columnheader" className="text-right">
                Price
              </span>
              <span role="columnheader" className="text-right">
                Stock
              </span>
              <span role="columnheader">
                <span className="sr-only">Actions</span>
              </span>
              <span role="columnheader" className="sr-only">
                SKU
              </span>
            </div>

            {saved.map((v) => {
              const off = v.status !== "active";
              const pending = unconfirmed.includes(v.sku);
              return (
                <div key={v.id} role="row" data-variant={v.sku} data-status={v.status} className={cn(ROW, "grid-cols-2 items-center", off && "text-muted-foreground")}>
                  <span role="cell" className="font-semibold break-words">
                    {v.size ?? "No size"}
                  </span>
                  <span role="cell" className="text-sm break-words max-md:order-3">
                    {v.colour ?? <span className="text-muted-foreground">No colour</span>}
                  </span>
                  <span role="cell" className="text-right text-sm whitespace-nowrap tabular-nums max-md:order-4">
                    {v.price}
                  </span>
                  <span role="cell" className="text-right text-sm tabular-nums">
                    {pending ? (
                      <Badge tone="warning">Not confirmed</Badge>
                    ) : (
                      <>
                        <span className={cn("block font-semibold", !draft && !off && v.available === 0 && "text-destructive")}>{v.onHand} on hand</span>
                        <span className="block text-xs text-muted-foreground">{off ? "Deactivated" : v.neverStocked ? "Never stocked" : `${v.available} available${v.reserved ? `, ${v.reserved} reserved` : ""}`}</span>
                      </>
                    )}
                  </span>
                  <span role="cell" className="flex items-center justify-end gap-1 max-md:order-6">
                    {canReceive && !off ? (
                      <Button
                        type="button"
                        variant={pending ? "default" : "outline"}
                        size="sm"
                        aria-label={`${pending ? "Check the receipt for" : "Receive stock for"} ${sizeLabel(v)}`}
                        onClick={() => setReceive({ sku: v.sku, label: sizeLabel(v), product: productTitle, productLang, onHand: v.onHand, first: v.neverStocked })}
                      >
                        {pending ? <RefreshCw aria-hidden="true" /> : <PackagePlus aria-hidden="true" />}
                        {pending ? "Check" : "Receive"}
                      </Button>
                    ) : null}
                    {canWrite && !off ? (
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`${draft ? "Edit" : "Manage"} ${sizeLabel(v)}`} onClick={() => setEdit({ id: v.id, version: v.version })}>
                        <Pencil aria-hidden="true" />
                      </Button>
                    ) : null}
                  </span>
                  <span role="cell" className="min-w-0 text-xs text-muted-foreground max-md:order-5 md:col-span-5">
                    SKU{" "}
                    <Link href={`/admin/skus/${encodeURIComponent(v.sku)}`} aria-label={`Stock of ${v.sku}`} className="inline-flex min-h-11 items-center font-mono [overflow-wrap:anywhere] text-foreground lg:min-h-6">
                      {v.sku}
                    </Link>
                  </span>
                </div>
              );
            })}

            {rows.map((r, i) => (
              <NewSizeRow
                key={r.variantKey}
                row={r}
                index={i}
                errors={{ ...(locked ? {} : tried ? errors[i] : { duplicate: errors[i].duplicate, colour: errors[i].colour }), ...(refused?.row === i ? { [refused.field ?? "duplicate"]: refused.message } : {}) }}
                stem={stem}
                canReceive={canReceive}
                locked={locked}
                sizeChoices={sizeChoices}
                listId={`${formId}-colours`}
                onChange={(patch) => change(i, patch)}
                onRemove={() => setRows((current) => current.filter((x) => x.variantKey !== r.variantKey))}
              />
            ))}
          </div>
          {!saved.length && !rows.length ? <p className="border-t px-5 py-5 text-sm text-muted-foreground">{adding ? "No sizes yet. Pick several below, or add one row at a time." : "No sizes yet"}</p> : null}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t bg-background/60 px-4 py-3 md:px-5">
            {adding ? (
              <span className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" disabled={locked} onClick={() => add(newRow({ colour: rows.at(-1)?.colour ?? "", price: rows.at(-1)?.price ?? "" }))}>
                  <Plus aria-hidden="true" />
                  Add a row
                </Button>
                {quick.open ? null : (
                  <Button type="button" variant="ghost" size="sm" disabled={locked} onClick={() => setQuick({ ...quick, open: true })}>
                    Add several sizes
                  </Button>
                )}
              </span>
            ) : null}
            <p className="ml-auto flex flex-wrap gap-x-5 text-sm text-muted-foreground tabular-nums" aria-live="polite" data-testid="stock-totals">
              {uncertain ? (
                <span className="font-semibold text-warning">On hand not confirmed</span>
              ) : (
                <>
                  {rows.length && canReceive ? (
                    <span>
                      New stock <b className="text-base font-semibold text-foreground">{newUnits}</b>
                    </span>
                  ) : null}
                  <span>
                    {rows.length && canReceive ? "On hand after saving" : "On hand"} <b className="text-base font-semibold text-foreground">{onHand + newUnits}</b>
                  </span>
                  {rows.length === 0 && saved.length ? (
                    <>
                      <span>
                        Reserved <b className="text-base font-semibold text-foreground">{reserved}</b>
                      </span>
                      <span>
                        Available <b className="text-base font-semibold text-foreground">{available}</b>
                      </span>
                    </>
                  ) : null}
                </>
              )}
            </p>
          </div>
        </section>
        <datalist id={`${formId}-colours`}>
          {colours.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </form>

      {adding && quick.open && phase.at !== "unknown" ? (
        <section aria-labelledby={`${formId}-quick`} className="space-y-4 rounded-xl border bg-card p-5">
          <h3 id={`${formId}-quick`} className="text-[0.9375rem] font-semibold">
            Add several sizes at once
          </h3>
          <fieldset disabled={locked} aria-describedby={quick.error ? `${formId}-quick-e` : undefined}>
            <legend className="sr-only">Sizes</legend>
            <div className="flex flex-wrap gap-2">
              {[...sizeChoices, NO_SIZE].map((choice) => (
                <label key={choice} className="flex min-h-11 cursor-pointer items-center rounded-lg border border-input bg-card px-3.5 text-sm font-medium transition-colors duration-150 hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring lg:min-h-9">
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={quick.picked.includes(choice)}
                    onChange={() => setQuick({ ...quick, error: "", picked: quick.picked.includes(choice) ? quick.picked.filter((x) => x !== choice) : [...quick.picked, choice] })}
                  />
                  {choice === NO_SIZE ? "No size" : choice}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto]">
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-qc`} className="block">
                Colour
              </Label>
              <Input id={`${formId}-qc`} list={`${formId}-colours`} maxLength={64} autoComplete="off" placeholder="No colour" value={quick.colour} onChange={(e) => setQuick({ ...quick, colour: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-qp`} className="block">
                Price for each
              </Label>
              <TakaInput id={`${formId}-qp`} value={quick.price} onChange={(price) => setQuick({ ...quick, price })} />
            </div>
            <Button type="button" variant="outline" disabled={locked} onClick={addPicked}>
              {quick.picked.length > 1 ? `Add ${quick.picked.length} rows` : quick.picked.length ? "Add 1 row" : "Add rows"}
            </Button>
          </div>
          {quick.error ? (
            <p id={`${formId}-quick-e`} role="alert" className="text-[0.8125rem] font-medium text-destructive">
              {quick.error}
            </p>
          ) : null}
        </section>
      ) : null}

      <AlertDialog open={phase.at === "confirm"} onOpenChange={(open) => !open && setPhase((p) => (p.at === "confirm" ? { at: "edit" } : p))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Save {sizes(rows.length)} and receive {pieces(newUnits)}?
            </AlertDialogTitle>
            <AlertDialogDescription>Each size becomes its own SKU, and its starting stock is recorded as a receipt in the stock history. A SKU cannot be changed later.</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-[40dvh] divide-y overflow-y-auto rounded-lg border text-sm" data-testid="confirm-sizes">
            {rows.map((r) => {
              const n = units(r.quantity);
              return (
                <li key={r.variantKey} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2">
                  <span className="min-w-0">
                    {sizeLabel({ size: sizeOf(r), colour: r.colour.trim() })}
                    <span className="block font-mono text-xs break-all text-muted-foreground">{skuOf(r, stem)}</span>
                  </span>
                  <span className="text-right font-semibold whitespace-nowrap tabular-nums">{typeof n === "number" && n > 0 ? `+${n}` : "0, no receipt"}</span>
                </li>
              );
            })}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction data-testid="confirm-accept" onClick={() => void send()}>
              Save and receive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ReceiveSheet target={receive} userId={userId} onClose={() => setReceive(null)} />
      <EditSizeSheet size={editing} draft={draft} product={productTitle} productLang={productLang} onClose={() => setEdit(null)} />
    </div>
  );
}

function Unknown({
  ref,
  phase,
  rows,
  stem,
  canReceive,
  onCheck,
  onSend,
  onEdit,
}: {
  ref: React.Ref<HTMLDivElement>;
  phase: Extract<Phase, { at: "unknown" }>;
  rows: Row[];
  stem: string;
  canReceive: boolean;
  onCheck: () => void;
  onSend: () => void;
  onEdit: () => void;
}) {
  const recorded = new Set(phase.recorded);
  return (
    <div ref={ref} role="alert" tabIndex={-1} className="space-y-3 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning" data-testid="sizes-unknown">
      <p className="flex gap-2 font-semibold">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        We could not confirm whether these {rows.length === 1 ? "changes" : `${rows.length} sizes`} were saved.
      </p>
      {phase.checked === "none" ? <p>Nothing of it is recorded so far. Save it again: if the first attempt still arrives, it counts once.</p> : null}
      {phase.checked === "offline" ? <p>The server cannot be reached right now. Try again in a moment.</p> : null}
      {phase.checked === "some" ? (
        <>
          <p>Part of it is recorded. Saving again finishes the rest; what is recorded is not repeated.</p>
          <ul className="list-disc pl-5">
            {rows.map((r) => (
              <li key={r.variantKey}>
                {sizeLabel({ size: sizeOf(r), colour: r.colour.trim() })} ({skuOf(r, stem)}): SKU {recorded.has(r.variantKey) ? "recorded" : "not recorded"}
                {canReceive && Number(units(r.quantity)) > 0 ? `, receipt of ${units(r.quantity)} ${recorded.has(r.receiptKey) ? "recorded" : "not recorded"}` : ""}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={onCheck}>
          <RefreshCw aria-hidden="true" />
          Check what was saved
        </Button>
        {phase.checked === "none" || phase.checked === "some" ? (
          <Button type="button" onClick={onSend}>
            Save again
          </Button>
        ) : null}
        {phase.checked === "none" ? (
          <Button type="button" variant="ghost" onClick={onEdit}>
            Change the rows
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function TakaInput({ value, onChange, className, ...props }: Omit<React.ComponentProps<"input">, "onChange" | "value"> & { value: string; onChange: (value: string) => void }) {
  return (
    <span className="relative block">
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
        ৳
      </span>
      <Input inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className={cn("pl-7 text-right tabular-nums", className)} {...props} />
    </span>
  );
}

function NewSizeRow({
  row: r,
  index,
  errors,
  stem,
  canReceive,
  locked,
  sizeChoices,
  listId,
  onChange,
  onRemove,
}: {
  row: Row;
  index: number;
  errors: RowErrors;
  stem: string;
  canReceive: boolean;
  locked: boolean;
  sizeChoices: string[];
  listId: string;
  onChange: (patch: Partial<Row>) => void;
  onRemove: () => void;
}) {
  const id = r.variantKey;
  const name = (label: string) => `${label}, new row ${index + 1}`;
  const n = units(r.quantity);
  const step = (by: number) => onChange({ quantity: String(Math.max(0, (typeof n === "number" ? n : 0) + by)) });
  const described = (field: keyof RowErrors) => (errors[field] ? `${id}-${field}-e` : undefined);
  const message = (field: keyof RowErrors) =>
    errors[field] ? (
      <span id={`${id}-${field}-e`} className="block text-xs leading-snug font-medium text-destructive">
        {errors[field]}
      </span>
    ) : null;
  const label = (forId: string, text: string) => (
    <label htmlFor={forId} className="block text-xs text-muted-foreground md:sr-only">
      {text}
      <span className="sr-only">, new row {index + 1}</span>
    </label>
  );
  return (
    <div role="row" data-new-row={index + 1} className={cn(ROW, "grid-cols-2 items-start", errors.duplicate ? "bg-destructive-soft" : "bg-[#fcfbf9]")}>
      <span role="cell" className="col-span-2 flex items-center justify-between gap-2 md:order-5 md:col-span-1 md:justify-end">
        <span aria-hidden="true" className="text-xs font-semibold text-muted-foreground md:hidden">
          New row {index + 1}
        </span>
        <Button type="button" variant="ghost" size="icon-sm" disabled={locked} aria-label={name("Remove")} onClick={onRemove}>
          <X aria-hidden="true" />
        </Button>
      </span>
      <span role="cell" className="min-w-0 space-y-1 md:order-1">
        {label(`${id}-size`, "Size")}
        <NativeSelect id={`${id}-size`} value={r.choice} disabled={locked} aria-invalid={errors.size || errors.duplicate ? true : undefined} aria-describedby={described("size") ?? described("duplicate")} onChange={(e) => onChange({ choice: e.target.value })}>
          <option value="">Choose</option>
          {sizeChoices.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value={NO_SIZE}>No size</option>
          <option value={OTHER_SIZE}>Other…</option>
        </NativeSelect>
        {r.choice === OTHER_SIZE ? <Input aria-label={name("Size name")} maxLength={64} value={r.other} disabled={locked} placeholder="4-5Y" aria-invalid={errors.size ? true : undefined} onChange={(e) => onChange({ other: e.target.value })} /> : null}
        {message("size")}
      </span>
      <span role="cell" className="min-w-0 space-y-1 md:order-2">
        {label(`${id}-colour`, "Colour")}
        <Input id={`${id}-colour`} list={listId} maxLength={64} autoComplete="off" placeholder="No colour" value={r.colour} disabled={locked} aria-invalid={errors.colour || errors.duplicate ? true : undefined} aria-describedby={described("colour")} onChange={(e) => onChange({ colour: e.target.value })} />
        {message("colour")}
      </span>
      <span role="cell" className="min-w-0 space-y-1 md:order-3">
        {label(`${id}-price`, "Price in taka")}
        <TakaInput id={`${id}-price`} value={r.price} disabled={locked} aria-invalid={errors.price ? true : undefined} aria-describedby={described("price")} onChange={(price) => onChange({ price })} />
        {message("price")}
      </span>
      <span role="cell" className="min-w-0 space-y-1 md:order-4">
        {canReceive ? (
          <>
            {label(`${id}-quantity`, "Starting stock")}
            <span className="flex">
              <StepButton label={name("One fewer")} disabled={locked} onClick={() => step(-1)} className="rounded-l-lg border-r-0">
                <Minus aria-hidden="true" className="size-3.5" />
              </StepButton>
              <input
                id={`${id}-quantity`}
                inputMode="numeric"
                autoComplete="off"
                value={r.quantity}
                disabled={locked}
                aria-invalid={errors.quantity ? true : undefined}
                aria-describedby={described("quantity")}
                onChange={(e) => onChange({ quantity: e.target.value })}
                className={cn(inputClass, "h-11 rounded-none px-1 text-center tabular-nums focus-visible:z-[1] lg:h-9")}
              />
              <StepButton label={name("One more")} disabled={locked} onClick={() => step(1)} className="rounded-r-lg border-l-0">
                <Plus aria-hidden="true" className="size-3.5" />
              </StepButton>
            </span>
            {message("quantity")}
          </>
        ) : (
          <span className="flex min-h-9 items-center md:justify-end">
            <span className="text-sm text-muted-foreground">No stock</span>
          </span>
        )}
      </span>
      <span role="cell" className="col-span-2 min-w-0 space-y-1 md:order-6 md:col-span-5">
        {r.skuOpen ? (
          <>
            <label htmlFor={`${id}-sku`} className="block text-xs text-muted-foreground">
              SKU<span className="sr-only">, new row {index + 1}</span>
            </label>
            <Input id={`${id}-sku`} maxLength={64} autoComplete="off" spellCheck={false} value={r.sku} placeholder={skuOf({ ...r, sku: "" }, stem)} disabled={locked} aria-invalid={errors.sku ? true : undefined} aria-describedby={described("sku")} onChange={(e) => onChange({ sku: e.target.value.toUpperCase() })} className="max-w-sm font-mono" />
          </>
        ) : (
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            SKU <span className="font-mono [overflow-wrap:anywhere] text-foreground">{skuOf(r, stem)}</span>
            <button type="button" disabled={locked} aria-label={name("Change the SKU")} onClick={() => onChange({ skuOpen: true, sku: skuOf(r, stem) })} className="min-h-6 cursor-pointer font-semibold text-ring hover:underline disabled:hidden max-lg:min-h-11">
              Change
            </button>
          </span>
        )}
        {message("sku")}
        {errors.duplicate ? (
          <span id={`${id}-duplicate-e`} className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-destructive">
            <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
            {errors.duplicate}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function StepButton({ label, className, ...props }: React.ComponentProps<"button"> & { label: string }) {
  return <button type="button" aria-label={label} className={cn("inline-flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center border border-input bg-card text-muted-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60 lg:h-9 lg:w-8", className)} {...props} />;
}
