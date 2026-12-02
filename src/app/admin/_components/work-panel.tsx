import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** One job on the dashboard: a work surface with its heading and, at most, one link to the page behind it. */
export function Panel({ id, title, link, aside, children, className }: { id: string; title: string; link?: { href: string; label: string }; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section aria-labelledby={`${id}-heading`} id={id} className={cn("flex min-w-0 scroll-mt-20 flex-col rounded-xl border bg-card", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3">
        <h2 id={`${id}-heading`} className="text-[0.9375rem] font-semibold">
          {title}
        </h2>
        {aside}
        {link ? <PanelLink {...link} /> : null}
      </div>
      {children}
    </section>
  );
}

export function PanelLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="-my-2 inline-flex min-h-11 items-center text-sm font-medium text-ring lg:my-0 lg:min-h-6">
      {label}
    </Link>
  );
}

/** A whole row that opens something. */
export function RowLink({ href, children, className, ...props }: { href: string; children: React.ReactNode; className?: string } & Omit<React.ComponentProps<typeof Link>, "href">) {
  return (
    <Link href={href} prefetch={false} className={cn("flex min-h-12 items-center gap-3 px-5 py-2.5 text-foreground no-underline transition-colors duration-150 hover:bg-accent", className)} {...props}>
      {children}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
