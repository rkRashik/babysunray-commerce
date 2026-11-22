import {
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Eye,
  Flag,
  FileDown,
  FileText,
  FlaskConical,
  FolderTree,
  ImageIcon,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  Users,
  Wallet,
  PackageCheck,
  Rocket,
  Shirt,
  Store,
  Truck,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/app/_design/brand";
import { flFontVariables } from "@/app/_design/fonts";
import { currentStoreIdentity } from "@/app/_design/identity";
import { DEFAULT_STORE_NAME } from "@/config/installation";
import { type Permission, ROLE_INFO, roleHasPermission } from "@/modules/auth/permissions";
import { currentPrincipal } from "../_lib/session";
import { stagingDatabase } from "../_lib/staging";
import { SignOutButton } from "./auth-forms";
import { Toast } from "./toast";
import { AdminMenu } from "./admin-menu";

type Crumb = { href: string; label: string; lang?: string };
type Current = "import" | "dashboard" | "products" | "preparation" | "reviews" | "categories" | "orders" | "delivery" | "payments" | "reports" | "counts" | "exports" | "media" | "preview" | "policies" | "launch" | "acceptance" | "onboarding" | "store" | "publication" | "staff" | "security";

// Admin's navigation, grouped by the work it serves, the daily pages first. Every Admin screen is reachable from here.
// Groups used now and then (`fold`) are folded in the desktop sidebar unless the current page is in them, so the daily
// groups fit a laptop screen without scrolling; the phone's Menu always lists every page. Each link names the permission
// its page checks, and the signed-in role sees only the pages it may open (the pages and actions check again themselves).
type NavItem = { key: Current; href: string; label: string; icon: LucideIcon; permission: Permission | null };
const NAV: { group: string; fold?: true; items: NavItem[] }[] = [
  {
    group: "Daily work",
    items: [
      // Every role's home: the dashboard shows each role only the figures and queues its permissions allow.
      { key: "dashboard", href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: null },
      { key: "orders", href: "/admin/orders", label: "Orders", icon: ClipboardList, permission: "orders:read" },
      { key: "products", href: "/admin", label: "Products", icon: Shirt, permission: "catalog:read" },
      { key: "counts", href: "/admin/stock-counts", label: "Stock counts", icon: PackageCheck, permission: "stock:count" },
    ],
  },
  {
    group: "Catalogue",
    items: [
      { key: "categories", href: "/admin/categories", label: "Categories", icon: FolderTree, permission: "catalog:write" },
      { key: "preparation", href: "/admin/catalogue-preparation", label: "Catalogue checklist", icon: ListChecks, permission: "catalog:read" },
      { key: "reviews", href: "/admin/product-reviews", label: "Product reviews", icon: ClipboardCheck, permission: "catalog:read" },
      { key: "import", href: "/admin/import", label: "Bulk import", icon: Upload, permission: "catalog:write" },
    ],
  },
  {
    group: "Money and records",
    items: [
      { key: "reports", href: "/admin/reports", label: "Reports", icon: BarChart3, permission: "reports:read" },
      { key: "exports", href: "/admin/exports", label: "Exports", icon: FileDown, permission: "exports:create" },
    ],
  },
  {
    group: "Launch and setup",
    fold: true,
    items: [
      { key: "onboarding", href: "/admin/onboarding", label: "Store setup", icon: Rocket, permission: "settings:write" },
      { key: "preview", href: "/admin/storefront-preview", label: "Storefront preview", icon: Eye, permission: "storefront:preview" },
      { key: "policies", href: "/admin/policies", label: "Policies", icon: FileText, permission: "policies:read" },
      { key: "acceptance", href: "/admin/acceptance", label: "Shop acceptance", icon: Store, permission: "acceptance:run" },
      { key: "launch", href: "/admin/launch-readiness", label: "Launch readiness", icon: Flag, permission: "launch:read" },
    ],
  },
  {
    group: "Settings",
    fold: true,
    items: [
      { key: "store", href: "/admin/settings/store", label: "Store settings", icon: Store, permission: "settings:write" },
      { key: "delivery", href: "/admin/settings/delivery", label: "Delivery charges", icon: Truck, permission: "settings:write" },
      { key: "payments", href: "/admin/settings/payments", label: "Payment methods", icon: Wallet, permission: "settings:write" },
      { key: "publication", href: "/admin/settings/publication", label: "Publication requirements", icon: ClipboardCheck, permission: "settings:write" },
      { key: "staff", href: "/admin/staff", label: "Staff & access", icon: Users, permission: "users:manage" },
      { key: "security", href: "/admin/settings/security", label: "Account security", icon: KeyRound, permission: null },
      // A technical check of the stored photo files, not daily catalogue work.
      { key: "media", href: "/admin/media-health", label: "Photo storage", icon: ImageIcon, permission: "catalog:write" },
    ],
  },
];

/** The First Light surface of Admin: its fonts and its remapped palette (globals.css, `.of`). */
export const adminSurface = `of ${flFontVariables}`;

// The three pages the Owner uses all day, always one tap away on a phone (bottom bar); everything else is in its "Menu".
const QUICK: Current[] = ["dashboard", "orders", "products"];

// Admin layout (First Light, the professional side of the system): a cocoa sidebar on a desktop; on a phone a
// slim top bar, and a bottom bar (Dashboard, Orders, Products, Menu) under the thumb. The Menu lists every page, grouped,
// in large rows with their icons.
export async function AdminShell({
  title,
  titleLang,
  children,
  notice,
  breadcrumbs = [],
  current,
  actions,
  description,
  wide = false,
}: {
  title: string;
  /** One line under the title: what the page is for, when that is not obvious from its name. */
  description?: React.ReactNode;
  /** A wider page for data tables (Orders, Products, Reports). */
  wide?: boolean;
  /** "bn" when the title is a Bangla product name. */
  titleLang?: string;
  children: React.ReactNode;
  notice?: string;
  /** Where this page sits, from Products down; the page itself is the title. */
  breadcrumbs?: Crumb[];
  current?: Current;
  /** Buttons or links beside the title (the page's main actions). */
  actions?: React.ReactNode;
}) {
  const [identity, staging, principal] = await Promise.all([currentStoreIdentity(), stagingDatabase(), currentPrincipal().catch(() => null)]);
  const nav = NAV.map((g) => ({ ...g, items: g.items.filter((i) => principal && (i.permission === null || roleHasPermission(principal.role, i.permission))) })).filter((g) => g.items.length > 0);
  const preview = Boolean(principal && roleHasPermission(principal.role, "storefront:preview"));
  const quick = nav.flatMap((g) => g.items).filter((i) => QUICK.includes(i.key)).sort((a, b) => QUICK.indexOf(a.key) - QUICK.indexOf(b.key));
  // The installation's own name (Store settings, else STORE_NAME). Only a store with no name at all shows a neutral
  // placeholder and a link to set it, never a made-up brand.
  const named = identity.storeName !== DEFAULT_STORE_NAME;
  const storeName = named ? identity.storeName : "Your store";
  return (
    <div className={`${adminSurface} min-h-screen lg:flex`}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:shadow-lg"
      >
        Skip to content
      </a>
      {/* The dark column runs the page's full height; inside it the name and menu stay in view (sticky, one screen tall) and
          the menu scrolls on its own when open groups make it taller than the screen. */}
      <aside className="z-30 bg-of-night text-[#eadfcf] lg:w-64 lg:shrink-0">
        <div className="lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="flex items-center gap-3 px-4 py-3 lg:px-5 lg:pt-6 lg:pb-5">
          <span className="inline-flex shrink-0 items-center justify-center rounded-xl bg-sf-paper p-1">
            <BrandMark name={storeName} size={34} />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-bold text-white">{storeName}</p>
            {named || !principal || !roleHasPermission(principal.role, "settings:write") ? (
              <p className="text-[0.8125rem] text-[#bfae9b]" data-testid="admin-role">
                {principal && principal.role !== "owner" ? ROLE_INFO[principal.role].label : "Admin"}
              </p>
            ) : (
              <Link href="/admin/settings/store" className="text-[0.8125rem] whitespace-nowrap text-[#e3c77e] underline underline-offset-2">
                Set store name
              </Link>
            )}
          </div>
          <SignOutButton dark />
        </div>
        <nav aria-label="Admin" className="of-scroll hidden lg:block lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-3 lg:pb-5">
          <ul className="space-y-4">
            {nav.map(({ group, fold, items }) => {
              const links = (
                <ul className="space-y-0.5">
                  {items.map(({ key, href, label, icon: Icon }) => (
                    <li key={key}>
                      <Link href={href} aria-current={current === key ? "page" : undefined} className="of-nav-link">
                        <Icon aria-hidden="true" size={18} strokeWidth={1.75} className="shrink-0" />
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              );
              return (
                <li key={group}>
                  {fold ? (
                    <details className="of-nav-group" open={items.some((i) => i.key === current)}>
                      <summary>
                        {group}
                        <ChevronDown aria-hidden="true" size={16} />
                      </summary>
                      <div className="pt-1">{links}</div>
                    </details>
                  ) : (
                    <>
                      <p className="px-3 pb-1.5 text-[0.8125rem] font-semibold text-[#bfae9b]">{group}</p>
                      {links}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
        {/* The shop as customers will see it, one click from any page (outside the page list, so it is not a second "current" link). */}
        {preview ? (
          <div className="hidden border-t border-white/10 px-3 py-3 lg:block">
            <Link href="/admin/storefront-preview" className="of-nav-link">
              <Eye aria-hidden="true" size={18} strokeWidth={1.75} className="shrink-0" />
              Preview shop
              <ArrowUpRight aria-hidden="true" size={15} className="ml-auto opacity-70" />
            </Link>
          </div>
        ) : null}
        </div>
      </aside>
      <nav aria-label="Quick links" className="of-bar lg:hidden">
        <ul className="mx-auto grid h-[var(--of-bar-h)] max-w-lg" style={{ gridTemplateColumns: `repeat(${quick.length + 1}, minmax(0, 1fr))` }}>
          {quick.map(({ key, href, label, icon: Icon }) => (
              <li key={key}>
                <Link href={href} aria-current={current === key ? "page" : undefined} className="of-tab">
                  <Icon aria-hidden="true" size={24} strokeWidth={1.75} />
                  <span>{label}</span>
                </Link>
              </li>
            ))}
          <li>
            <AdminMenu title="All pages" closeLabel="Close menu" label="Menu" highlighted={current !== undefined && !QUICK.includes(current)}>
              <nav aria-label="Admin">
                {nav.map(({ group, items }) => (
                  <div key={group} className="pb-2">
                    <p className="px-3 pt-3 pb-1 text-[0.8125rem] font-semibold text-gray-600">{group}</p>
                    <ul className="grid grid-cols-2 gap-1">
                      {items.map(({ key, href, label, icon: Icon }) => (
                        <li key={key}>
                          <Link href={href} aria-current={current === key ? "page" : undefined} className="of-menu-link">
                            <Icon aria-hidden="true" size={22} strokeWidth={1.75} className="shrink-0 text-gray-600" />
                            {label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
            </AdminMenu>
          </li>
        </ul>
      </nav>
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
        <div className={`mx-auto ${wide ? "max-w-[78rem]" : "max-w-5xl"} space-y-6 px-4 pt-6 pb-[calc(var(--of-bar-h)+2.5rem)] lg:px-10 lg:pt-10 lg:pb-16`}>
          {staging ? (
            <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm text-amber-950" data-testid="staging-notice">
              <FlaskConical aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
              <span>
                <strong>Test database (staging).</strong> Orders, customers and money figures here are test data, not your shop&apos;s real sales.
              </span>
            </p>
          ) : null}
          <div className="space-y-2">
            {breadcrumbs.length ? (
              <nav aria-label="Breadcrumb" className="text-sm text-gray-600">
                <ol className="flex flex-wrap items-center gap-1">
                  {breadcrumbs.map((crumb) => (
                    <li key={crumb.href} className="flex items-center gap-1">
                      <Link href={crumb.href} lang={crumb.lang} className="inline-flex min-h-11 items-center rounded font-medium text-gray-700 underline-offset-4 hover:underline lg:min-h-0">
                        {crumb.label}
                      </Link>
                      <span aria-hidden="true">›</span>
                    </li>
                  ))}
                </ol>
              </nav>
            ) : null}
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 space-y-1">
                <h1 lang={titleLang} className="text-[1.625rem] leading-tight font-bold tracking-[-0.01em] break-words lg:text-[1.875rem]">
                  {title}
                </h1>
                {description ? <p className="max-w-[70ch] text-[0.9375rem] break-words text-gray-600">{description}</p> : null}
              </div>
              {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
            </div>
          </div>
          {notice ? <Toast message={notice} /> : null}
          {children}
        </div>
      </main>
    </div>
  );
}

/** A titled panel; the heading names the region for assistive technology. */
export const sectionId = (title: string) => `section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** A card with a heading; `action` sits beside the heading (for example the card's edit link). */
export function Section({ title, children, action, className = "" }: { title: string; children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  const id = sectionId(title);
  return (
    <section aria-labelledby={id} className={`of-card space-y-4 p-5 lg:p-6 ${className}`}>
      {action ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 id={id} className="scroll-mt-6 text-[1.0625rem] font-bold">
            {title}
          </h2>
          {action}
        </div>
      ) : (
        <h2 id={id} className="scroll-mt-6 text-[1.0625rem] font-bold">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

const dhaka = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });
/** Stored in UTC, shown in Bangladesh time. */
export const formatTime = (date: Date) => `${dhaka.format(date)} (Dhaka)`;

/** Product title as shown in Admin: English name, else Bangla name (marked as Bangla), else the slug. */
export function productTitle(p: { nameEn: string | null; nameBn: string | null; slug: string }): { title: string; lang?: string } {
  if (p.nameEn) return { title: p.nameEn };
  if (p.nameBn) return { title: p.nameBn, lang: "bn" };
  return { title: p.slug };
}

const NOTICES: Record<string, string> = {
  created: "Draft product created.",
  updated: "Product details saved.",
  variant: "Variant added.",
  "variant-updated": "Variant saved.",
  archived: "Product archived.",
  deactivated: "Variant deactivated.",
  received: "Stock receipt recorded.",
  adjusted: "Stock adjustment recorded.",
  "order-created": "Order created. It is Pending Verification and its stock is reserved.",
  confirm: "Order confirmed.",
  pack: "Order packed.",
  dispatch: "Order dispatched. Stock was deducted.",
  deliver: "Order marked delivered. Collection is recorded separately.",
  mark_rto: "Order marked for return to sender.",
  receive_rto: "Returned parcel received into inspection.",
  cancel: "Order cancelled. Any reserved stock was released.",
  close: "Order closed.",
  "request-approved": "Cancellation request approved. The order is cancelled.",
  "request-rejected": "Cancellation request rejected.",
  payment: "Payment recorded.",
  "advance-verified": "Payment verified as received. The order itself is not confirmed by this.",
  "advance-rejected": "Reference rejected. The customer is asked to contact you.",
  "advance-reversed": "Verification undone. That amount no longer counts as received.",
  "advance-refunded": "Advance refund recorded.",
  "rto-charge": "RTO charge recorded.",
  "return-created": "Return request recorded.",
  "return-step": "Return updated.",
  inspected: "Inspection recorded.",
  "link-revoked": "Tracking link revoked.",
  "zone-saved": "Delivery charge saved.",
  started: "Stock count started. The system quantities below are a snapshot; enter what you count.",
  "counts-saved": "Counted quantities saved. Nothing in stock has changed yet.",
  applied: "Stock count applied. Each difference was recorded as a stock adjustment.",
  discarded: "Stock count discarded. Nothing in stock changed.",
  "measurements-saved": "Size chart saved.",
  "category-created": "Category created.",
  "category-updated": "Category names saved.",
  "photo-uploaded": "Photo uploaded.",
  "photo-replaced": "Photo replaced. The old file was deleted.",
  "photo-described": "Photo descriptions saved.",
  "photo-moved": "Photo order saved.",
  "photo-removed": "Photo removed and its stored file deleted.",
  reviewed: "Review recorded for the content as it is now. Nothing was published.",
  published: "Published. Customers who can open the shop see this product now; its photos are being copied to the image CDN.",
  withdrawn: "Withdrawn. The product is a draft again and no longer in the shop; its CDN photo copies are being removed.",
  policyPublished: "Published. Customers who can open the shop now see this policy, exactly as you approved it.",
  policyWithdrawn: "Withdrawn. Customers no longer see this policy.",
  acceptanceStarted: "Acceptance started in this browser for a few hours. Open the shop below.",
  acceptanceEnded: "Acceptance ended in this browser. The shop is closed to it again.",
  storeSaved: "Store details saved.",
  socialSaved: "Social links saved.",
  logoSaved: "Logo saved.",
  logoRemoved: "Logo removed.",
  ruleApproved: "Publication requirements approved. Products that meet them can now be published.",
  "policy-saved": "Draft saved. It is private and not published.",
  "policy-reviewed": "Marked as reviewed by you. This is not publication or legal approval.",
};
export const noticeFor = (done: string | string[] | undefined) => (typeof done === "string" ? NOTICES[done] : undefined);
