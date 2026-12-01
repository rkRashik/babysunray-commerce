"use client";

import { X } from "lucide-react";
import { Dialog as Primitive } from "radix-ui";
import { cn } from "@/lib/utils";
import { usePortalContainer, useReturnFocus } from "./portal";

// A panel that slides in from an edge for side work (navigation on a phone, adding a variant) without leaving the page.
export const Sheet = Primitive.Root;
export const SheetTrigger = Primitive.Trigger;
export const SheetClose = Primitive.Close;

const SIDES = {
  left: "inset-y-0 left-0 h-full w-[min(20rem,88vw)] border-r",
  right: "inset-y-0 right-0 h-full w-full border-l sm:max-w-md",
  bottom: "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom,0px)]",
} as const;

export function SheetContent({
  side = "right",
  className,
  children,
  showClose = true,
  ...props
}: React.ComponentProps<typeof Primitive.Content> & { side?: keyof typeof SIDES; showClose?: boolean }) {
  const container = usePortalContainer();
  const focus = useReturnFocus(props);
  return (
    <Primitive.Portal container={container}>
      <Primitive.Overlay className="ad-overlay fixed inset-0 z-50 bg-[rgb(31_26_23/0.42)]" />
      <Primitive.Content data-side={side} className={cn("ad-sheet fixed z-50 flex flex-col bg-card shadow-pop outline-none", SIDES[side], className)} {...props} {...focus}>
        {children}
        {showClose ? (
          <Primitive.Close className="ad-press absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
            <X aria-hidden="true" className="size-5" />
            <span className="sr-only">Close</span>
          </Primitive.Close>
        ) : null}
      </Primitive.Content>
    </Primitive.Portal>
  );
}

export function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1 border-b px-5 pt-5 pb-4 pr-14", className)} {...props} />;
}

export function SheetTitle({ className, ...props }: React.ComponentProps<typeof Primitive.Title>) {
  return <Primitive.Title className={cn("text-lg leading-tight font-semibold", className)} {...props} />;
}

export function SheetDescription({ className, ...props }: React.ComponentProps<typeof Primitive.Description>) {
  return <Primitive.Description className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

export function SheetBody({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5", className)} {...props} />;
}
