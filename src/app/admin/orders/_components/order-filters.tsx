"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { useAutoSubmit } from "../../_components/auto-submit";
import { searchOrdersAction } from "../actions";

/**
 * The order list's search, status and dates. A choice in a list or a date applies at once; typing applies when the typing
 * pauses. The submit goes to a Server Action (never a GET), which keeps a name or phone number out of the address bar,
 * the browser history and the server's request log. The text box is not reset by the answer, so typing is never lost.
 */
export function OrderFilters({
  term,
  status,
  queue,
  attention,
  from,
  to,
  statuses,
}: {
  term: string;
  status: string;
  queue?: string;
  attention?: boolean;
  from?: string;
  to?: string;
  statuses: { value: string; label: string }[];
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  // On a phone the status and dates fold behind one button, open while one of them is in use; from a laptop up they are always shown.
  const applied = [status, from, to].filter(Boolean).length;
  const [open, setOpen] = useState(applied > 0);
  const more = useId();
  useAutoSubmit(ref);
  return (
    <form
      ref={ref}
      action={searchOrdersAction}
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        start(async () => {
          await searchOrdersAction(data);
        });
      }}
      className="grid gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-[minmax(14rem,1fr)_11rem_9.5rem_9.5rem_auto] lg:items-end"
    >
      {queue ? <input type="hidden" name="queue" value={queue} /> : null}
      {attention ? <input type="hidden" name="attention" value="true" /> : null}
      <div className="min-w-0 space-y-1.5 sm:col-span-2 lg:col-span-1">
        <Label htmlFor="order-search">Search orders</Label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="order-search" name="q" type="search" defaultValue={term} maxLength={100} autoComplete="off" className="pl-9" aria-describedby="order-search-hint" placeholder="Number, name or phone" />
        </div>
      </div>
      <Button type="button" variant="outline" className="sm:col-span-2 lg:hidden" aria-expanded={open} aria-controls={more} onClick={() => setOpen(!open)}>
        <SlidersHorizontal aria-hidden="true" />
        {open ? "Hide filters" : applied ? `Filters (${applied})` : "Status and dates"}
      </Button>
      <div id={more} className={cn("contents", !open && "max-lg:hidden")}>
      <div className="min-w-0 space-y-1.5 sm:col-span-2 lg:col-span-1">
        <Label htmlFor="order-status">Order status</Label>
        <NativeSelect id="order-status" name="status" defaultValue={status}>
          <option value="">Any status</option>
          {statuses.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor="order-from">Placed from</Label>
        <Input id="order-from" name="from" type="date" defaultValue={from} />
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor="order-to">Placed until</Label>
        <Input id="order-to" name="to" type="date" defaultValue={to} min={from} />
      </div>
      <Button type="submit" variant="outline" disabled={pending} className="sm:col-span-2 lg:col-span-1">
        {pending ? "Searching…" : "Search"}
      </Button>
      </div>
      <p id="order-search-hint" className="sr-only">
        An order number such as ORD-000042, a full mobile number or part of a name. The list updates as you type. A name or phone number is never put in the page address.
      </p>
    </form>
  );
}
