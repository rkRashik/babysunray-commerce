import { randomUUID } from "node:crypto";
import {
  ArrowUpRight,
  Boxes,
  BarChart3,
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
  PackagePlus,
  Rocket,
  Shirt,
  Store,
  Truck,
  Upload,
} from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { BrandLogo, BrandMark } from "@/app/_design/brand";
import { flFontVariables } from "@/app/_design/fonts";
import { currentStoreIdentity } from "@/app/_design/identity";
import { Breadcrumbs, type Crumb } from "@/components/ui/breadcrumb";
import { AdminRoot } from "@/components/ui/portal";
import { Sidebar, SIDEBAR_COOKIE, SidebarContent, SidebarFooter, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { SavedNotice, Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DEFAULT_STORE_NAME } from "@/config/installation";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { type Permission, ROLE_INFO, roleHasPermission } from "@/modules/auth/permissions";
import { userDisplayName } from "@/modules/auth/staff";
import { currentPrincipal } from "../_lib/session";
import { stagingDatabase } from "../_lib/staging";
import { CommandMenu, MobileMenuButton, NavGroup, UserMenu } from "./shell-client";

type Current = "inventory" | "neverstocked" | "import" | "dashboard" | "products" | "preparation" | "reviews" | "categories" | "orders" | "delivery" | "payments" | "reports" | "counts" | "exports" | "media" | "preview" | "policies" | "launch" | "acceptance" | "onboarding" | "store" | "publication" | "staff" | "security";

// Admin's navigation, grouped by the work it serves, the daily pages first. Every Admin screen is reachable from here.
// Groups used now and then (`fold`) fold in the desktop sidebar unless the current page is in them, so the daily groups fit
// a laptop screen without scrolling; the phone's Menu always lists every page. Each link names the permission its page
// checks, and the signed-in role sees only the pages it may open (the pages and actions check again themselves).
type NavItem = { key: Current; href: string; label: string; icon: LucideIcon; permission: Permission | null };
const NAV: { group: string; fold?: true; items: NavItem[] }[] = [
  {
    group: "Daily work",
    items: [
      // Every role's home: the dashboard shows each role only the figures and queues its permissions allow.
      { key: "dashboard", href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: null },
      { key: "orders", href: "/admin/orders", label: "Orders", icon: ClipboardList, permission: "orders:read" },
      { key: "products", href: "/admin", label: "Products", icon: Shirt, permission: "catalog:read" },
      // Every size's stock, product by product.
      { key: "inventory", href: "/admin/inventory", label: "Inventory", icon: Boxes, permission: "stock:read" },
      // Active sizes without any stock movement, for whoever may receive stock.
      { key: "neverstocked", href: "/admin/never-stocked", label: "Never stocked", icon: PackagePlus, permission: "stock:receive" },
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

/** The First Light surface of Admin pages outside the shell (sign-in, set-up, print): its fonts and remapped palette. */
export const adminSurface = `of ${flFontVariables}`;

// The three pages the Owner uses all day, always one tap away on a phone (bottom bar); everything else is in its "Menu".
const QUICK: Current[] = ["dashboard", "orders", "products"];

/** A page's title, its one-line purpose and its main actions (rebuilt pages may place their own instead). */
export function PageHeader({ title, titleLang, description, actions, className }: { title: string; titleLang?: string; description?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="min-w-0 space-y-1">
        <h1 lang={titleLang} className="text-2xl leading-tight font-semibold tracking-[-0.02em] text-balance break-words lg:text-[1.75rem]">
          {title}
        </h1>
        {description ? <p className="max-w-[72ch] text-[0.9375rem] break-words text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

// The Admin application frame: a light navigation column (icons only when collapsed) beside a neutral work area with a sticky
// top bar (where you are, search, the shop preview, your account). On a phone: a slim top bar, a bottom bar with the daily
// pages, and every page in the Menu sheet. `design="legacy"` keeps a page that has not been rebuilt in its First Light
// components (`.of`), drawn in the new palette; rebuilt pages use src/components/ui and the full width.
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
  design = "legacy",
  header = true,
}: {
  title: string;
  /** One line under the title: what the page is for, when that is not obvious from its name. */
  description?: React.ReactNode;
  /** A wider page for data tables (Orders, Products, Reports); rebuilt pages are always full width. */
  wide?: boolean;
  /** "bn" when the title is a Bangla product name. */
  titleLang?: string;
  children: React.ReactNode;
  notice?: string;
  /** Where this page sits; the page itself is the title. */
  breadcrumbs?: Crumb[];
  current?: Current;
  /** Buttons or links beside the title (the page's main actions). */
  actions?: React.ReactNode;
  design?: "legacy" | "new";
  /** False when the page draws its own header (the product workspace). */
  header?: boolean;
}) {
  const [identity, staging, principal, cookieStore] = await Promise.all([currentStoreIdentity(), stagingDatabase(), currentPrincipal().catch(() => null), cookies()]);
  const nav = NAV.map((g) => ({ ...g, items: g.items.filter((i) => principal && (i.permission === null || roleHasPermission(principal.role, i.permission))) })).filter((g) => g.items.length > 0);
  const preview = Boolean(principal && roleHasPermission(principal.role, "storefront:preview"));
  const quick = nav.flatMap((g) => g.items).filter((i) => QUICK.includes(i.key)).sort((a, b) => QUICK.indexOf(a.key) - QUICK.indexOf(b.key));
  const userName = principal ? ((await userDisplayName(getDb(), principal.userId).catch(() => null)) ?? "Signed in") : "";
  const roleLabel = principal ? ROLE_INFO[principal.role].label : "";
  // The installation's own name (Store settings, else STORE_NAME). Only a store with no name at all shows a neutral
  // placeholder and a link to set it, never a made-up brand.
  const named = identity.storeName !== DEFAULT_STORE_NAME;
  const storeName = named ? identity.storeName : "Your store";
  const legacy = design === "legacy";
  const pageHeader = header ? <PageHeader title={title} titleLang={titleLang} description={description} actions={actions} /> : null;

  return (
    <AdminRoot className={flFontVariables}>
      <TooltipProvider>
        <SidebarProvider defaultExpanded={cookieStore.get(SIDEBAR_COOKIE)?.value !== "collapsed"}>
          {/* Notices first in the page's reading order (they are announced when they appear; visually a fixed overlay). */}
          <Toaster />
          {notice ? <SavedNotice message={notice} id={randomUUID()} /> : null}
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:font-semibold focus:shadow-pop"
          >
            Skip to content
          </a>
          <Sidebar title="All pages" description="Every Admin page you can open, grouped by the work it serves.">
            <SidebarHeader className="pt-4">
              <div className="min-w-0 px-1.5">
                <span className="hidden size-9 items-center justify-center group-data-[sidebar=collapsed]/shell:lg:inline-flex">
                  <BrandMark name={storeName} size={30} />
                </span>
                <div className="min-w-0 space-y-1 leading-tight group-data-[sidebar=collapsed]/shell:lg:hidden">
                  <BrandLogo name={storeName} height={30} logo={identity.logo} textClassName="block truncate !text-lg" />
                  {named || !principal || !roleHasPermission(principal.role, "settings:write") ? (
                    <p className="truncate text-xs text-sidebar-muted" data-testid="admin-role">
                      {principal && principal.role !== "owner" ? roleLabel : "Admin"}
                    </p>
                  ) : (
                    <Link href="/admin/settings/store" className="text-xs whitespace-nowrap text-ring underline underline-offset-2">
                      Set store name
                    </Link>
                  )}
                </div>
              </div>
            </SidebarHeader>
            <SidebarContent>
              <nav aria-label="Admin">
                <ul>
                  {nav.map(({ group, fold, items }) => (
                    <NavGroup key={group} label={group} collapsible={fold} containsCurrent={items.some((i) => i.key === current)}>
                      <SidebarMenu>
                        {items.map(({ key, href, label, icon: Icon }) => (
                          <li key={key}>
                            <SidebarMenuButton asChild isActive={current === key} label={label} icon={<Icon aria-hidden="true" />}>
                              <Link href={href}>
                                <Icon aria-hidden="true" />
                                <span className="truncate">{label}</span>
                              </Link>
                            </SidebarMenuButton>
                          </li>
                        ))}
                      </SidebarMenu>
                    </NavGroup>
                  ))}
                </ul>
              </nav>
            </SidebarContent>
            {/* The shop as customers will see it, one click from any page (outside the page list, so it is not a second "current" link). */}
            {preview ? (
              <SidebarFooter>
                <SidebarMenuButton asChild label="Preview shop" icon={<Eye aria-hidden="true" />}>
                  <Link href="/admin/storefront-preview">
                    <Eye aria-hidden="true" />
                    <span className="truncate">Preview shop</span>
                    <ArrowUpRight aria-hidden="true" className="ml-auto !size-3.5 opacity-70" />
                  </Link>
                </SidebarMenuButton>
              </SidebarFooter>
            ) : null}
          </Sidebar>

          <SidebarInset>
            {staging ? (
              <p className="flex items-center gap-2 border-b border-[#ead9c3] bg-warning-soft px-4 py-1.5 text-xs text-warning lg:px-6" data-testid="staging-notice">
                <FlaskConical aria-hidden="true" className="size-3.5 shrink-0" />
                <span>
                  <strong className="font-semibold">Test database (staging).</strong> Orders, customers and money figures here are test data, not your shop&apos;s real sales.
                </span>
              </p>
            ) : null}
            <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 supports-[backdrop-filter]:bg-background/85 supports-[backdrop-filter]:backdrop-blur-md lg:gap-3 lg:px-5">
              <SidebarTrigger className="hidden lg:inline-flex" />
              <span aria-hidden="true" className="hidden h-5 w-px bg-border lg:block" />
              <span className="inline-flex size-8 shrink-0 items-center justify-center overflow-hidden lg:hidden">
                <BrandMark name={storeName} size={26} />
              </span>
              <Breadcrumbs items={breadcrumbs} current={title} currentLang={titleLang} className="flex-1" />
              <div className="ml-auto flex shrink-0 items-center gap-1.5 lg:gap-2">
                {principal ? (
                  <CommandMenu
                    canSearchProducts={roleHasPermission(principal.role, "catalog:read")}
                    pages={nav.flatMap((g) => g.items.map((i) => ({ label: i.label, href: i.href, group: g.group })))}
                  />
                ) : null}
                {preview ? (
                  <Link
                    href="/admin/storefront-preview"
                    className="ad-press hidden h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-foreground no-underline hover:bg-accent xl:inline-flex"
                  >
                    <Eye aria-hidden="true" className="size-4" />
                    Shop preview
                  </Link>
                ) : null}
                {principal ? <UserMenu name={userName} role={roleLabel} /> : null}
              </div>
            </header>
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
              <div
                className={cn(
                  "mx-auto w-full px-4 pt-5 pb-[calc(var(--ad-bar-h)+env(safe-area-inset-bottom,0px)+2rem)] lg:px-8 lg:pt-7 lg:pb-14",
                  legacy ? (wide ? "max-w-[78rem]" : "max-w-5xl") : "max-w-[100rem]",
                )}
              >
                {legacy ? (
                  <div className="of space-y-6">
                    {pageHeader}
                    {children}
                  </div>
                ) : (
                  <div className="space-y-6">
                    {pageHeader}
                    {children}
                  </div>
                )}
              </div>
            </main>
            <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-6px_18px_-12px_rgb(31_26_23/0.25)] lg:hidden">
              <ul className="mx-auto grid h-(--ad-bar-h) max-w-lg" style={{ gridTemplateColumns: `repeat(${quick.length + 1}, minmax(0, 1fr))` }}>
                {quick.map(({ key, href, label, icon: Icon }) => (
                  <li key={key}>
                    <Link href={href} aria-current={current === key ? "page" : undefined} className="ad-tab">
                      <Icon aria-hidden="true" />
                      <span>{label}</span>
                    </Link>
                  </li>
                ))}
                <li>
                  <MobileMenuButton highlighted={current !== undefined && !QUICK.includes(current)} />
                </li>
              </ul>
            </nav>
          </SidebarInset>
        </SidebarProvider>
      </TooltipProvider>
    </AdminRoot>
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
  created: "Draft created. Customers cannot see it until it is published.",
  updated: "Name and description saved.",
  "fabric-saved": "Fabric and care saved.",
  "variant-updated": "Size saved.",
  archived: "Product archived.",
  deactivated: "Size deactivated.",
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
