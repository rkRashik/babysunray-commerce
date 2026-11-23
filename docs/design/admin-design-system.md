# BabySunRay Admin design system

Status: Draft — Founder Review. Phase 1 of the Admin rebuild (branch `admin-experience-rebuild`); not approved until the founder accepts it.

Purpose: how the private Admin looks and behaves after the rebuild, and how pages not yet rebuilt fit in. The storefront and the guest tracking page keep First Light (`docs/design/storefront-design-system.md`); nothing here changes them.

## Direction

"The measured workroom". Progress, stock and money read like marks on a child's growth chart or the numerals of a tailor's tape: calibrated scales, not stacked cards in a narrow column.

- A deep cocoa navigation column; crisp white work surfaces on a pale stone ground.
- Cocoa for the one primary action on a screen.
- Amber ("the tape") only for progress, selection, the current place and focus. Amber is never small text on white (2.6:1).
- Scales are the only ornament, and every division counts something: the order tape on the dashboard (one mark per order), the setup and publish-readiness tapes (one division per step or requirement, `Scale` in `src/components/ui/scale.tsx`), and the section rail in the product workspace (one mark per section, filled when complete).
- Colour is kept to data and state; surfaces stay neutral.

## Tokens

Defined once in `src/app/globals.css` under `.ad` (the Admin root, `AdminRoot` in `src/components/ui/portal.tsx`) and mapped to Tailwind with `@theme inline`. Only pages inside the Admin root receive values.

| Token | Value | Use | Contrast on white |
| --- | --- | --- | --- |
| `background` | #f4f3f0 | Page ground | — |
| `card` | #ffffff | Work surfaces, popovers | — |
| `foreground` | #1f1a17 | Text | 16:1 |
| `muted-foreground` | #635950 | Secondary text | 6.1:1 |
| `primary` | #2a211c | Primary buttons, selected chips | 15:1 |
| `border` | #e4e0d9 | Panel and row rules (decorative) | — |
| `input` | #9c9084 | Field outlines | 3.1:1 |
| `ring` | #9a5f2b | Focus ring | 5.2:1 |
| `tape` / `tape-strong` / `tape-soft` | #c28b56 / #a8723f / #f6e7d2 | Progress, marks, selected ground | strong 3.6:1 |
| `success`, `warning`, `info`, `destructive` | #2f6b4f, #7a5200, #2e5a73, #a63a2b, each with a soft ground | States, always with words | ≥ 5.3:1 |
| `chart-1` to `chart-4` | cocoa, amber, sage, sky (deep) | Chart series | ≥ 3:1 |
| `sidebar*` | cocoa column, ivory text, amber current tick | Navigation | — |

Type: Figtree (Latin) and Hind Siliguri (Bangla), self-hosted (`src/app/_design/fonts.ts`); tabular figures for every number. Page title 28 px, panel title 15 px, body 14 px with a pointer and 16 px on phones (no zoom on focus).

Shape and depth: 8 px controls, 12 px panels, 1 px hairlines, a 1 px soft panel shadow; a larger shadow only for overlays.

Motion: custom ease-out (`ease-snappy`) and drawer (`ease-drawer`) curves. Buttons scale to 0.97 when pressed. Popovers grow from their trigger; dialogs fade and scale from the centre; sheets slide from their edge; exits are shorter than entrances. The command palette (keyboard, many times a day) does not animate. `prefers-reduced-motion` replaces movement with a short fade. Money, stock and order figures never animate.

## Components

shadcn/ui on Radix primitives (`components.json`, `src/components/ui`), written for this Admin rather than generated:

| Component | File | Notes |
| --- | --- | --- |
| Button, Badge, Card, Input, Textarea, Label, NativeSelect, Skeleton, Table, Breadcrumbs, Scale | `button.tsx`, `badge.tsx`, `card.tsx`, `input.tsx`, `skeleton.tsx`, `table.tsx`, `breadcrumb.tsx`, `scale.tsx` | NativeSelect is used for form choices: the platform picker on phones, and it submits with the form and keeps typed values after an error. Controls are 44 px tall below the desktop breakpoint, 36 px with a pointer. Breadcrumbs show only the nearest parent on a phone. |
| Sidebar | `sidebar.tsx` | Collapses to icons (cookie `ad_sidebar`, Ctrl/⌘+B); a left sheet on phones. |
| Dialog, AlertDialog, Sheet | `dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx` | Rendered inside the Admin root so the tokens and fonts apply. |
| DropdownMenu, Tooltip, Tabs | `dropdown-menu.tsx`, `tooltip.tsx`, `tabs.tsx` | |
| Toaster and saved notices | `sonner.tsx` | One notice slot (`role="status"`): a new notice replaces the last. Bottom right above sticky save bars on a desktop; under the top bar on a phone. Once shown, `done` leaves the address (history replace), so a refresh does not repeat it. |

Admin building blocks: `ActionForm` and its fields (`src/app/admin/_components/action-form.tsx`) now use these components. A `confirm` question opens an AlertDialog (focus on Cancel, Escape cancels) instead of the browser's `confirm()`; `danger` draws the confirming button as destructive. When an error message names a field by its label, that field is marked invalid, shows the message beneath it and takes focus; the summary alert stays.

Charts: Recharts (`src/app/admin/dashboard/_components/trend-chart.tsx`), one series at a time, keyboard accessible, with every figure in a table under "Show the figures".

## Patterns

- Shell (`src/app/admin/_components/shell.tsx`): navigation column, sticky top bar (breadcrumbs, search and go-to with Ctrl/⌘+K, shop preview, account menu), staging band, phone bottom bar with Menu. `design="new"` pages use the full width (up to 1600 px); `design="legacy"` keeps a page's First Light components (`.of`) at its old width, drawn in the new palette.
- Dashboard: the period switch in the title row; the order tape across the top; then one work surface divided by hairlines (the period's figures led by scale, money received first, with the one chart beside them; the latest orders; stock), and a side column with the attention queue as a ruled list and a second surface for money not yet received and the catalogue. On a phone the attention queue comes first.
- Product workspace (`src/app/admin/products/_components/product-workspace.tsx`, `_lib/workspace.ts`): one frame for every section of a product. A header with the product, its status, a publish-readiness tape and the next action; a section rail (Overview, Details, Photos, Sizes and prices, Size chart, Review and publish), each a real route with its own state. Details edits English and Bangla side by side, with a save bar that shows unsaved changes and an in-page dialog before leaving or discarding them.

## Rebuild status

| Area | State |
| --- | --- |
| Shell, dashboard, new product, product workspace (Overview, Details, Sizes and prices, Size chart, Review and publish) | Rebuilt (Phase 1) |
| Product photos | Inside the workspace; its photo manager is still First Light (Phase 2) |
| Every other Admin page | First Light components in the new palette, inside the new shell (Phases 2 to 4) |

The `.ad .of` rules in `globals.css` that redraw First Light components are removed page by page as pages move to `src/components/ui`. The leave-page confirmation on settings pages still uses the browser's dialog (`useLeaveGuard`); only the product details editor uses the in-page one.

## Dependencies (founder pre-approved for this rebuild)

`radix-ui` 1.8.1 (accessible primitives behind shadcn/ui), `recharts` 3.10.1 (interactive charts), `sonner` 2.0.8 (toasts), `class-variance-authority` 0.7.1, `clsx` 2.1.1 and `tailwind-merge` 3.7.0 (component variants and class merging). Each version was at least two weeks old when added.
