import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { type Permission, roleHasPermission } from "@/modules/auth/permissions";
import type { Principal } from "@/modules/auth/principal";

/** Every settings page, in the order an Owner looks for them, each with the permission its page checks. */
export const SETTINGS_PAGES: { key: string; href: string; label: string; purpose: string; permission: Permission | null }[] = [
  { key: "overview", href: "/admin/settings", label: "All settings", purpose: "Every setting and its state, on one page.", permission: "settings:write" },
  { key: "store", href: "/admin/settings/store", label: "Store details", purpose: "Name, contact channels, social links, logo and customer emails.", permission: "settings:write" },
  { key: "delivery", href: "/admin/settings/delivery", label: "Delivery charges", purpose: "What each delivery area costs, and whether it takes orders.", permission: "settings:write" },
  { key: "payments", href: "/admin/settings/payments", label: "Payment methods", purpose: "bKash, Nagad or bank transfer beside cash on delivery.", permission: "settings:write" },
  { key: "publication", href: "/admin/settings/publication", label: "Publication requirements", purpose: "What every product needs before customers can see it.", permission: "settings:write" },
  { key: "staff", href: "/admin/staff", label: "Staff & access", purpose: "Who can sign in to Admin, and with which role.", permission: "users:manage" },
  { key: "security", href: "/admin/settings/security", label: "Account security", purpose: "Your recovery codes for a forgotten password.", permission: null },
  { key: "media", href: "/admin/media-health", label: "Photo storage", purpose: "Whether every product photo is stored, and its backups.", permission: "catalog:write" },
];

/**
 * The settings pages' frame: the list of settings beside the page from a laptop up, one row of them on a tablet, and on a phone a
 * button naming the setting shown that unfolds the list (a row would hide most of it off screen). A setting is one press from
 * any other. Only the pages this role may open are listed; each page checks again itself.
 */
export function SettingsFrame({ current, principal, children }: { current: string; principal: Principal; children: React.ReactNode }) {
  const pages = SETTINGS_PAGES.filter((p) => p.permission === null || roleHasPermission(principal.role, p.permission));
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <nav aria-label="Settings" className="sm:overflow-x-auto lg:sticky lg:top-20">
        <details className="group rounded-xl border bg-card sm:hidden" data-testid="settings-menu">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm [&::-webkit-details-marker]:hidden">
            <span>
              <span className="text-muted-foreground">Settings: </span>
              <span className="font-semibold">{pages.find((p) => p.key === current)?.label ?? "All settings"}</span>
            </span>
            <span className="flex items-center gap-1 text-muted-foreground">
              {pages.length} pages
              <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
            </span>
          </summary>
          <ul className="divide-y border-t">
            {pages.map((p) => (
              <li key={p.key}>
                <Link
                  href={p.href}
                  aria-current={p.key === current ? "page" : undefined}
                  className="flex min-h-12 items-center px-4 text-sm text-foreground no-underline hover:bg-accent aria-[current=page]:bg-secondary aria-[current=page]:font-semibold"
                >
                  {p.label}
                </Link>
              </li>
            ))}
          </ul>
        </details>
        <ul className="hidden gap-2 sm:flex lg:flex-col lg:gap-0.5">
          {pages.map((p) => (
            <li key={p.key} className="shrink-0">
              <Link
                href={p.href}
                aria-current={p.key === current ? "page" : undefined}
                className="flex h-11 items-center rounded-full border bg-card px-3.5 text-sm font-medium whitespace-nowrap text-foreground no-underline transition-colors duration-150 hover:bg-accent aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground lg:h-9 lg:rounded-lg lg:border-transparent lg:bg-transparent lg:px-3 lg:aria-[current=page]:border-transparent lg:aria-[current=page]:bg-secondary lg:aria-[current=page]:font-semibold lg:aria-[current=page]:text-foreground"
              >
                {p.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 max-w-[60rem] space-y-5">{children}</div>
    </div>
  );
}
