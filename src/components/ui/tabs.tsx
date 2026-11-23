"use client";

import { Tabs as Primitive } from "radix-ui";
import { cn } from "@/lib/utils";

// Tabs switch between views of one thing (a chart's measure), never between pages.
export const Tabs = Primitive.Root;

export function TabsList({ className, ...props }: React.ComponentProps<typeof Primitive.List>) {
  return <Primitive.List className={cn("inline-flex h-12 items-center gap-0.5 rounded-lg bg-secondary p-0.5 lg:h-9", className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof Primitive.Trigger>) {
  return (
    <Primitive.Trigger
      className={cn(
        "inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[0.8125rem] font-semibold whitespace-nowrap text-muted-foreground transition-colors duration-150 hover:text-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-panel lg:h-8",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: React.ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Content className={cn("outline-none", className)} {...props} />;
}
