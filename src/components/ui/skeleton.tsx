import { cn } from "@/lib/utils";

/** A placeholder in the shape of what is loading (no spinner in the middle of content). */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div aria-hidden="true" data-slot="skeleton" className={cn("ad-skeleton rounded-md", className)} {...props} />;
}
