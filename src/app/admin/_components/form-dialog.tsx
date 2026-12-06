"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CancelEdit } from "./action-form";

/**
 * A less frequent task behind one button: its form opens in a dialog over the page, so a page reads as facts, not a wall of
 * forms. Closing it with something typed asks first. Give it a `key` that changes with a save (the record's version): the save
 * re-renders the page and the dialog closes with it; an error keeps it open with what was typed.
 */
export function FormDialog({
  label,
  name,
  title,
  description,
  icon,
  variant = "outline",
  size = "default",
  wide = false,
  className,
  children,
}: {
  label: string;
  /** Said after the label to a screen reader when the label alone is not unique on the page ("Edit" → "Edit Rompers"). */
  name?: string;
  title?: string;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  variant?: "default" | "outline" | "destructive-outline" | "ghost";
  size?: "default" | "sm";
  wide?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const close = (next: boolean) => {
    if (next) return setOpen(true);
    if (dirty && !asking) return setAsking(true);
    setOpen(false);
    setDirty(false);
    setAsking(false);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogTrigger asChild>
        <Button type="button" variant={variant} size={size} className={className}>
          {icon}
          {label}
          {name ? <span className="sr-only"> {name}</span> : null}
        </Button>
      </DialogTrigger>
      <DialogContent className={wide ? "max-w-2xl" : undefined} onInput={() => setDirty(true)} onChange={() => setDirty(true)}>
        <DialogHeader>
          <DialogTitle>{title ?? label}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">{title ?? label}</DialogDescription>}
        </DialogHeader>
        {asking ? (
          <div role="alertdialog" aria-labelledby="discard-question" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-tape bg-tape-soft px-4 py-3">
            <p id="discard-question" className="text-sm font-semibold">
              Close without saving what you typed?
            </p>
            <span className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAsking(false)} autoFocus>
                Keep editing
              </Button>
              <Button type="button" variant="destructive-outline" size="sm" onClick={() => close(false)}>
                Discard changes
              </Button>
            </span>
          </div>
        ) : null}
        <CancelEdit.Provider value={() => close(false)}>{children}</CancelEdit.Provider>
      </DialogContent>
    </Dialog>
  );
}
