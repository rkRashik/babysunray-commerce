import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type Crumb = { href: string; label: string; lang?: string };

/** Where the page sits: its parents as links, the page itself as plain text marked current. */
export function Breadcrumbs({ items, current, currentLang, className }: { items: Crumb[]; current: string; currentLang?: string; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn("min-w-0", className)}>
      {/* On a phone only the nearest parent and the page itself: three truncated crumbs read as nothing. */}
      <ol className="flex min-w-0 items-center gap-1 text-sm max-md:[&>li:nth-last-child(n+3)]:hidden">
        {items.map((crumb) => (
          <li key={crumb.href} className="flex min-w-0 shrink items-center gap-1">
            <Link href={crumb.href} lang={crumb.lang} className="inline-block min-h-11 min-w-11 truncate rounded-md px-1 leading-[2.75rem] text-muted-foreground no-underline hover:bg-accent hover:text-foreground lg:min-h-0 lg:min-w-0 lg:py-0.5 lg:leading-normal">
              {crumb.label}
            </Link>
            <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-[#b3a99e]" />
          </li>
        ))}
        <li className="min-w-0 truncate px-1 font-semibold text-foreground" aria-current="page" lang={currentLang}>
          {current}
        </li>
      </ol>
    </nav>
  );
}
