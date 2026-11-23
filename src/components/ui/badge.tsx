import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// A state in words with a coloured ground (never colour alone). `dot` adds a small mark of the same colour before the words.
export const badgeVariants = cva("inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3.5", {
  variants: {
    tone: {
      neutral: "bg-secondary text-[#4e453e]",
      success: "bg-success-soft text-success",
      warning: "bg-warning-soft text-warning",
      danger: "bg-destructive-soft text-destructive",
      info: "bg-info-soft text-info",
      tape: "bg-tape-soft text-[#6e4519]",
      outline: "border border-border bg-card text-muted-foreground",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, dot = false, children, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { dot?: boolean }) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}
