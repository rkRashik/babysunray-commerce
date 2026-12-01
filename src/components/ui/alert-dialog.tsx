"use client";

import { AlertDialog as Primitive } from "radix-ui";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button";
import { usePortalContainer, useReturnFocus } from "./portal";

// A confirmation that must be answered: focus starts on Cancel, Escape cancels, clicking outside does nothing.
export const AlertDialog = Primitive.Root;
export const AlertDialogTrigger = Primitive.Trigger;

export function AlertDialogContent({ className, ...props }: React.ComponentProps<typeof Primitive.Content>) {
  const container = usePortalContainer();
  const focus = useReturnFocus(props);
  return (
    <Primitive.Portal container={container}>
      <Primitive.Overlay className="ad-overlay fixed inset-0 z-50 bg-[rgb(31_26_23/0.42)]" />
      <Primitive.Content
        className={cn(
          "ad-dialog fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl border bg-card p-5 shadow-pop outline-none sm:p-6",
          className,
        )}
        {...props}
        {...focus}
      />
    </Primitive.Portal>
  );
}

export function AlertDialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-2", className)} {...props} />;
}

export function AlertDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end", className)} {...props} />;
}

export function AlertDialogTitle({ className, ...props }: React.ComponentProps<typeof Primitive.Title>) {
  return <Primitive.Title className={cn("text-lg leading-tight font-semibold tracking-[-0.01em]", className)} {...props} />;
}

export function AlertDialogDescription({ className, ...props }: React.ComponentProps<typeof Primitive.Description>) {
  return <Primitive.Description className={cn("text-sm leading-relaxed text-muted-foreground", className)} {...props} />;
}

export function AlertDialogAction({ className, destructive = false, ...props }: React.ComponentProps<typeof Primitive.Action> & { destructive?: boolean }) {
  return <Primitive.Action className={cn(buttonVariants({ variant: destructive ? "destructive" : "default" }), className)} {...props} />;
}

export function AlertDialogCancel({ className, ...props }: React.ComponentProps<typeof Primitive.Cancel>) {
  return <Primitive.Cancel className={cn(buttonVariants({ variant: "outline" }), className)} {...props} />;
}
