import { cn } from "@/lib/utils";

/**
 * The tape: a track divided into exactly `total` parts, `done` of them filled in amber. Every division stands for one thing
 * (a setup step, a publishing requirement, an order), so the marks measure what they show. Decorative only for assistive
 * technology: the same figure is always written beside it.
 */
export function Scale({ done, total, className }: { done: number; total: number; className?: string }) {
  const parts = Math.max(total, 1);
  return (
    <span aria-hidden="true" className={cn("relative block h-2 overflow-hidden rounded-[3px] bg-[#e9e4dc]", className)} style={{ "--n": parts } as React.CSSProperties}>
      <span className="absolute inset-y-0 left-0 bg-tape transition-[width] duration-500 ease-snappy motion-reduce:transition-none" style={{ width: `${Math.round((Math.min(done, parts) / parts) * 100)}%` }} />
      <span className="ad-scale absolute inset-0" />
    </span>
  );
}
