"use client";

import { AlertCircle } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { createContext, useActionState, useContext, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input, inputClass, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { FormState } from "../actions";

// A form bound to an Admin Server Action. The server renders the idempotency key; while the action runs the
// fields and the button are disabled, and the same key is sent again on any resubmission, so an entry is
// made once. After an error, the fields show what was typed (React resets a form after each submission).

const Values = createContext<Record<string, string> | null>(null);
/** The action's error message; a field whose label starts it marks itself invalid and shows it (messages name the field by its label). */
const ErrorText = createContext<string | null>(null);

/** Set by EditableSection: the form then shows Cancel beside its submit button. */
export const CancelEdit = createContext<(() => void) | null>(null);

function typedValues(form: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [name, value] of form) if (typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9]*$/.test(name) && name !== "idempotencyKey") values[name] = value;
  return values;
}

const LOST =
  "The server could not be reached, so there was no answer. Press the button again: if the first attempt was saved, it is not saved twice.";

type Props = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  idempotencyKey: string;
  hidden?: Record<string, string>;
  submitLabel: string;
  children?: React.ReactNode;
  variant?: "primary" | "secondary";
  /** Asked before an irreversible-looking action (archive, publish, remove), as "Question? What happens.". Cancel sends nothing. */
  confirm?: string;
  /** Drawn as destructive (archive, remove, delete): the confirmation's button, or the submit button when there is none. */
  danger?: boolean;
  /** A small inline button, for a quick action in a table row. */
  compact?: boolean;
  /** Beside the submit button, for example a Cancel link back to the page the form edits. */
  secondary?: React.ReactNode;
  /** Keeps the buttons in view at the bottom of the screen while a long form scrolls. */
  sticky?: boolean;
  /** Shown in the sticky bar beside the buttons (for example whether there are unsaved changes). */
  barNote?: React.ReactNode;
  className?: string;
};

export function ActionForm({ action, idempotencyKey, hidden = {}, submitLabel, children, variant = "primary", confirm, danger = false, compact = false, secondary, sticky = false, barNote, className }: Props) {
  const [state, formAction] = useActionState(async (previous: FormState, form: FormData): Promise<FormState> => {
    try {
      return await action(previous, form);
    } catch (error) {
      // A redirect (success, or an expired session) and other Next.js signals pass through.
      unstable_rethrow(error);
      // fetch() failing: the connection dropped. The same key is resent with the next press.
      if (error instanceof TypeError) return { error: LOST, values: typedValues(form) };
      throw error;
    }
  }, {});
  const errorId = useId();
  const cancel = useContext(CancelEdit);
  const formRef = useRef<HTMLFormElement>(null);
  const confirmed = useRef(false);
  const [asking, setAsking] = useState(false);
  const [question, ...rest] = (confirm ?? "").split(/(?<=\?)\s+/);
  // After an error, focus goes to the field it names, so it can be corrected at once.
  useEffect(() => {
    if (state.error) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);
  const buttons = (
    <>
      <Submit label={submitLabel} variant={variant} compact={compact} danger={danger && !confirm} />
      {cancel ? <CancelButton onCancel={cancel} /> : null}
      {secondary}
    </>
  );
  return (
    <form
      ref={formRef}
      action={formAction}
      className={cn(compact ? "flex flex-col items-end gap-1.5" : "space-y-4", className)}
      aria-describedby={state.error ? errorId : undefined}
      onSubmit={(event) => {
        // The first press asks; the dialog's own button submits again with the answer.
        if (confirm && !confirmed.current) {
          event.preventDefault();
          setAsking(true);
        }
        confirmed.current = false;
      }}
    >
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Values.Provider value={state.values ?? null}>
        <ErrorText.Provider value={state.error ?? null}>
          <Fields>{children}</Fields>
        </ErrorText.Provider>
      </Values.Provider>
      {state.error ? (
        <p
          id={errorId}
          role="alert"
          className={cn(
            "flex items-start gap-2 rounded-lg border border-[#efc6bd] bg-destructive-soft font-semibold text-destructive",
            compact ? "max-w-60 px-2.5 py-1.5 text-xs" : "px-3.5 py-3 text-sm",
          )}
        >
          <AlertCircle aria-hidden="true" className={cn("shrink-0", compact ? "mt-px size-3.5" : "mt-0.5 size-4")} />
          <span>{state.error}</span>
        </p>
      ) : null}
      {state.link ? <OneTimeLink link={state.link} note={state.linkNote} /> : null}
      {sticky ? (
        <div className="sticky bottom-[calc(var(--ad-bar-h)+env(safe-area-inset-bottom,0px))] z-10 -mx-4 flex flex-wrap items-center gap-2 border-t bg-card/95 px-4 py-3 supports-[backdrop-filter]:backdrop-blur-sm lg:bottom-0 lg:mx-0 lg:rounded-xl lg:border lg:shadow-raised">
          {barNote ? <div className="mr-auto min-w-0 text-sm text-muted-foreground">{barNote}</div> : null}
          {buttons}
        </div>
      ) : cancel || secondary ? (
        <div className="flex flex-wrap gap-2">{buttons}</div>
      ) : (
        <Submit label={submitLabel} variant={variant} compact={compact} danger={danger && !confirm} />
      )}
      {confirm ? (
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{question}</AlertDialogTitle>
              {rest.length ? <AlertDialogDescription>{rest.join(" ")}</AlertDialogDescription> : <AlertDialogDescription className="sr-only">Confirm or cancel.</AlertDialogDescription>}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                destructive={danger}
                data-testid="confirm-accept"
                onClick={() => {
                  confirmed.current = true;
                  formRef.current?.requestSubmit();
                }}
              >
                {submitLabel}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </form>
  );
}

function CancelButton({ onCancel }: { onCancel: () => void }) {
  const { pending } = useFormStatus();
  return (
    <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
      Cancel
    </Button>
  );
}

/** Locks the inputs while saving, so nothing typed meanwhile is lost when the answer arrives. */
function Fields({ children }: { children?: React.ReactNode }) {
  const { pending } = useFormStatus();
  if (!children) return null;
  return (
    <fieldset disabled={pending} className="min-w-0 space-y-4 disabled:opacity-80">
      {children}
    </fieldset>
  );
}

function Submit({ label, variant, compact, danger }: { label: string; variant: "primary" | "secondary"; compact: boolean; danger: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-disabled={pending} variant={danger ? "destructive" : variant === "primary" ? "default" : "outline"} size={compact ? "sm" : "default"}>
      {pending ? "Saving…" : label}
    </Button>
  );
}

/** The value to show: what was typed before an error, else the initial value. */
export function useFieldValue(name: string, initial: string | undefined): string {
  return useValue(name, initial);
}

function useValue(name: string, initial: string | undefined): string {
  const typed = useContext(Values);
  // A text field is always sent, even empty; one missing from the answer was not sent (disabled), so it keeps its value.
  return typed ? (typed[name] ?? initial ?? "") : (initial ?? "");
}

type FieldProps = {
  name: string;
  /** The accessible name, always complete ("Name (English)"). */
  label: string;
  /** A shorter visible label where the column already says the language; the full label stays the accessible name. */
  shortLabel?: string;
  hint?: string;
  required?: boolean;
  multiline?: boolean;
  rows?: number;
  inputMode?: "numeric" | "decimal" | "text";
  maxLength?: number;
  lang?: string;
  placeholder?: string;
  /** Prefilled value, for editing. */
  defaultValue?: string;
  /** Text inside the field's left edge, such as the taka sign. */
  prefix?: string;
  /** Let a one-line field use the full width of its column. */
  wide?: boolean;
};

/** A labelled text input that keeps what was typed when the action answers with an error. */
export function Field({ name, label, shortLabel, hint, required, multiline, rows = 4, inputMode, maxLength, lang, placeholder, defaultValue, prefix, wide = false }: FieldProps) {
  const value = useValue(name, defaultValue);
  const error = useContext(ErrorText);
  const invalid = Boolean(error?.startsWith(label));
  // Unique per page: two forms on one page can both have a "reason" field.
  const id = useId();
  const common = {
    id,
    name,
    required,
    maxLength,
    lang,
    placeholder,
    defaultValue: value,
    "aria-invalid": invalid || undefined,
    "aria-describedby": [invalid ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined,
  };
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} className={cn("block", shortLabel && "text-xs font-medium text-muted-foreground")}>
        {shortLabel ? (
          <>
            {/* The global Bangla line height would set this label lower than its English neighbour. */}
            <span aria-hidden="true" lang={lang} style={{ lineHeight: "1rem" }}>
              {shortLabel}
            </span>
            <span className="sr-only">{label}</span>
          </>
        ) : (
          label
        )}
        {required ? <span className="font-normal text-muted-foreground"> (required)</span> : null}
      </Label>
      {multiline ? (
        <Textarea rows={rows} {...common} className="max-w-3xl" />
      ) : prefix ? (
        <div className={cn("relative", !wide && "max-w-xl")}>
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
            {prefix}
          </span>
          <Input inputMode={inputMode} autoComplete="off" {...common} className="pl-7 tabular-nums" />
        </div>
      ) : (
        <Input inputMode={inputMode} autoComplete="off" {...common} className={cn(!wide && "max-w-xl")} />
      )}
      {invalid ? (
        <p id={`${id}-error`} className="text-[0.8125rem] leading-snug font-medium text-destructive">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="text-[0.8125rem] leading-snug text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** A link that exists only in this answer (a tracking or staff link): shown once, never stored by the page. */
function OneTimeLink({ link, note }: { link: string; note?: string }) {
  const id = useId();
  return (
    <div role="status" className="space-y-2 rounded-lg border border-[#ecd9a8] bg-warning-soft px-4 py-3 text-sm text-[#4f3500]" data-testid="one-time-link">
      <label htmlFor={id} className="block font-semibold">
        {note ?? "New tracking link. Send it to the customer now: it is shown only once and cannot be shown again."}
      </label>
      <Input id={id} readOnly value={link} className="max-w-xl font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
    </div>
  );
}

/** A labelled checkbox (sent as "on" when ticked). */
export function Checkbox({ name, label, defaultChecked, hint }: { name: string; label: string; defaultChecked?: boolean; hint?: string }) {
  const typed = useContext(Values);
  const id = useId();
  return (
    <div className="flex min-h-11 items-start gap-3 py-1.5 lg:min-h-9">
      <input
        id={id}
        type="checkbox"
        name={name}
        defaultChecked={typed ? typed[name] === "on" : defaultChecked}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5 size-[1.125rem] shrink-0 cursor-pointer rounded border-input"
      />
      <div className="min-w-0">
        <label htmlFor={id} className="cursor-pointer text-[0.9375rem] leading-snug lg:text-sm">
          {label}
        </label>
        {hint ? (
          <p id={`${id}-hint`} className="mt-0.5 text-[0.8125rem] text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** A required choice of one option, as labelled radio buttons in a fieldset. */
export function Choice({ name, legend, options, defaultValue }: { name: string; legend: string; options: { value: string; label: string }[]; defaultValue?: string }) {
  const value = useValue(name, defaultValue);
  const id = useId();
  return (
    <fieldset>
      <legend className="block text-sm font-semibold">
        {legend}
        <span className="font-normal text-muted-foreground"> (required)</span>
      </legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            htmlFor={`${id}-${option.value}`}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#d6d0c6] bg-card px-3.5 text-sm font-medium transition-colors duration-150 hover:border-input has-[:checked]:border-primary has-[:checked]:bg-tape-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring lg:min-h-10"
          >
            <input id={`${id}-${option.value}`} type="radio" name={name} value={option.value} required defaultChecked={value === option.value} className="size-4 focus:outline-none" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A labelled drop-down that keeps the chosen value when the action answers with an error. */
export function SelectField({ name, label, options, defaultValue, hint }: { name: string; label: string; options: { value: string; label: string; lang?: string }[]; defaultValue?: string; hint?: string }) {
  const value = useValue(name, defaultValue);
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="block">
        {label}
      </Label>
      {/* Keyed by the value to show: a select takes its default only when mounted, and React resets the form after an answer,
          so without a fresh mount a choice made before an error would fall back to the first option. */}
      <NativeSelect key={value} id={id} name={name} defaultValue={value} aria-describedby={hint ? `${id}-hint` : undefined} className="max-w-xl">
        {options.map((o) => (
          <option key={o.value} value={o.value} lang={o.lang}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
      {hint ? (
        <p id={`${id}-hint`} className="text-[0.8125rem] text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** An input for a table cell, named by its column and row header (aria-label), keeping typed values after an error. */
export function CellInput({
  name,
  label,
  defaultValue,
  inputMode = "decimal",
  disabled,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  inputMode?: "decimal" | "numeric" | "text";
  /** Not sent with the form (a column the Owner removed). */
  disabled?: boolean;
}) {
  const value = useValue(name, defaultValue);
  return <input type="text" name={name} aria-label={label} inputMode={inputMode} autoComplete="off" defaultValue={value} disabled={disabled} className={cn(inputClass, "h-9 w-20 px-2 text-right tabular-nums")} />;
}
