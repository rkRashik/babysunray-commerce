# BabySunRay Admin design system

Status: Draft — Founder Review. Concept A ("Shop counter", refined) chosen by the founder on 2026-11-23. Gates 1 (shell and product workspace), 2 (dashboard) and 3 (orders, stock and catalogue operations) are accepted; Gate 4 (reports, exports, staff, settings, preview, photo storage, launch) awaits the founder's review. The earlier Phase 1 design (commit `6092c5f`) was rejected and is replaced here.

Purpose: how the private Admin looks and behaves after the rebuild, and how pages not yet rebuilt fit in. The storefront and the guest tracking page keep First Light (`docs/design/storefront-design-system.md`); nothing here changes them.

## Direction

A shop counter: a quiet white navigation column, white work surfaces on a pale neutral ground, and one thing to do next.

- Dark cocoa for the one primary action on a screen.
- Amber only marks: unsaved changes, focus, the current place on a phone. Never small text on white.
- One surface per job, separated by hairlines. No card inside a card, no decorative scale or gauge. The overview's stock bars are the only graphic and they count pieces.
- A status is always a word. Colour alone never carries it.
- Text says what to do or what is true; no technical explanations.

## Tokens

Defined once in `src/app/globals.css` under `.ad` (the Admin root, `AdminRoot` in `src/components/ui/portal.tsx`) and mapped to Tailwind with `@theme inline`. Only pages inside the Admin root receive values.

| Token | Value | Use |
| --- | --- | --- |
| `background` | #f5f5f3 | Page ground |
| `card` | #ffffff | Work surfaces, popovers, navigation column (`sidebar`) |
| `foreground` / `muted-foreground` | #1c1815 / #655f59 | Text, secondary text |
| `primary` | #332923 | Primary buttons, chosen size chips |
| `border` / `input` | #e6e3df / #9c9084 | Hairlines / field outlines |
| `ring` | #8a5a2b | Focus, text links that act |
| `tape` / `tape-strong` / `tape-soft` | #c28b56 / #a8723f / #f7eee4 | Amber marks and their soft ground |
| `success`, `warning`, `info`, `destructive` | #2c7349, #80521f, #2e5a73, #b03e2c, each with a soft ground | States, always with words |

Contrast is checked by axe (WCAG 2.1 A and AA) on every rebuilt page at 1440 and 390 px (`tests/e2e/product-workflow.spec.ts`).

Type: Figtree (Latin) and Hind Siliguri (Bangla), self-hosted (`src/app/_design/fonts.ts`); tabular figures for every number. Page title 28 px, panel title 15 px, body 14 px with a pointer and 16 px on phones (no zoom on focus).

Shape and depth: 8 px controls, 12 px panels, 1 px hairlines, a 1 px soft panel shadow; a larger shadow only for overlays.

Motion: custom ease-out (`ease-snappy`) and drawer (`ease-drawer`) curves. Buttons scale to 0.97 when pressed. Popovers grow from their trigger; dialogs fade and scale from the centre; sheets slide from their edge; exits are shorter than entrances. The command palette (keyboard, many times a day) does not animate. `prefers-reduced-motion` replaces movement with a short fade. Money, stock and order figures never animate.

## Components

shadcn/ui on Radix primitives (`components.json`, `src/components/ui`), written for this Admin rather than generated:

| Component | File | Notes |
| --- | --- | --- |
| Button, Badge, Card, Input, Textarea, Label, NativeSelect, Skeleton, Table, Breadcrumbs, Scale | `button.tsx`, `badge.tsx`, `card.tsx`, `input.tsx`, `skeleton.tsx`, `table.tsx`, `breadcrumb.tsx`, `scale.tsx` | NativeSelect is used for form choices: the platform picker on phones, and it submits with the form and keeps typed values after an error. Controls are 44 px tall below the desktop breakpoint, 36 px with a pointer. Breadcrumbs show only the nearest parent on a phone. |
| Sidebar | `sidebar.tsx` | Collapses to icons (cookie `ad_sidebar`, Ctrl/⌘+B); a left sheet on phones. |
| Dialog, AlertDialog, Sheet | `dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx` | Rendered inside the Admin root so the tokens and fonts apply. Focus returns to whatever opened them (`useReturnFocus`), also when no Trigger is used. |
| DropdownMenu, Tooltip, Tabs | `dropdown-menu.tsx`, `tooltip.tsx`, `tabs.tsx` | |
| Toaster and saved notices | `sonner.tsx` | One notice slot (`role="status"`): a new notice replaces the last. At the foot of the navigation column on a desktop, above the bottom bar on smaller screens, always under dialogs and panels. Errors are never a toast. Once shown, `done` leaves the address (history replace), so a refresh does not repeat it. |

Admin building blocks: `ActionForm` and its fields (`src/app/admin/_components/action-form.tsx`) now use these components. A `confirm` question opens an AlertDialog (focus on Cancel, Escape cancels) instead of the browser's `confirm()`; `danger` draws the confirming button as destructive. When an error message names a field by its label, that field is marked invalid, shows the message beneath it and takes focus; the summary alert stays.

Charts: Recharts (`src/app/admin/dashboard/_components/trend-chart.tsx`), one measure and one scale at a time (money received, stacked from settled COD and verified advances; or orders placed), keyboard accessible, with every figure in a table under "Show the figures", an empty state in words and no animation. Series colours `--chart-1` #85480f and `--chart-2` #c9872f pass lightness, chroma, colour-vision (ΔE 21) and 3:1 contrast checks; the money position's ordered steps are #d9a55f, #c08338, #a2601f, #85480f, each with its own line and figure. Colour never stands alone: every series has a legend and every figure is written.

## Patterns

- Shell (`src/app/admin/_components/shell.tsx`): navigation column, sticky top bar (breadcrumbs, search and go-to with Ctrl/⌘+K, shop preview, account menu), staging band, phone bottom bar with Menu. `design="new"` pages use the full width (up to 1600 px); `design="legacy"` keeps a page's First Light components (`.of`) at its old width, drawn in the new palette.
- Dashboard (`src/app/admin/dashboard`, data in `src/modules/reports/dashboard.ts`): the same parts arranged per role. Owner: orders to move as one strip; business figures with the period switch and the one chart, beside what needs attention; recent orders beside what is expected and not received; stock and the catalogue. Store Manager: work first, business after (orders placed only: money figures and what is expected are the Owner's, ADR-0014). Orders Staff: a board of orders to verify, pack and dispatch. Catalogue Staff: drafts to continue and what drafts miss. Inventory Staff: stock, movements and counts. Everyday steps are in the strip or the board and exceptions under "Needs attention", so nothing is said twice. The lead figure is the largest thing on the page; explanations wait under "What these figures mean"; an empty part is one line. Comparisons with the period before are figures, never percentages. The low-stock number (3, 5 or 10) is a view, not a rule.
- New product (`src/app/admin/products/new`): name, category and web address; everything else follows on the product's page.
- Product workspace (`src/app/admin/products/_components/product-workspace.tsx`, `_lib/workspace.ts`): one frame for every section of a product, each a real route: Overview, Name and description, Photos, Sizes and stock, Fabric and care, Size chart, Review and publish. A sticky header holds the name, the status and the section's Save, Discard and "Unsaved changes". From 1200 px the sections are listed beside the work; below that the overview lists them and each section links back. Saving stays in the section.
- Unsaved changes (`src/app/admin/_components/unsaved.tsx`): links, Back, the command palette and other forms on the page ask "Leave without saving?" in the page; closing the tab asks through the browser.
- Sizes and stock (`sizes-editor.tsx`): saved sizes with their stock, and new rows with price and starting stock. An empty starting stock is asked for, never assumed; 0 is allowed: the size is valid, has no receipt and reads "0 on hand, never stocked". Pieces are confirmed before they are received. A saved SKU and a saved web address are shown, never edited; deactivating a size is irreversible and says so.
- An outcome that is not known is shown as exactly that: the rows lock, balances and totals on the page read "not confirmed", and "Check what was saved" reads what the server committed. A retry reuses the same idempotency keys, also after a reload (kept in this browser tab's session storage).
- Stock words, the same on every product screen: an **active** size can be sold once the product is published (a draft is never "on sale"); **on hand** is every piece in the room, **reserved** is held for orders, **available** is on hand less reserved (active sizes only); "Out of stock" is said of a published product only.
- Never stocked (`/admin/never-stocked`): for those who may receive stock, every active size without any stock movement. The data holds no receipt of zero and no record of stock being expected, so a size kept at 0 on purpose and one waiting for its first delivery look the same; neither is called a pending task.
- Photos (`photo-gallery.tsx`): a grid in customer order; each tile has its order buttons and Edit. Describing, making main, replacing and removing happen in one photo's panel, which asks before closing over something typed. One upload at a time. A moved tile keeps the focus.
- Size chart (`size-chart-editor.tsx`): only the measurements in use have a column (an empty chart starts with those its category already uses); on a phone, one card per size. A measurement with values is never hidden, and removing it asks and says how many values go; Discard brings them back until Save.
- Form dialogs (`src/app/admin/_components/form-dialog.tsx`): a less frequent task (record a payment, adjust stock, start a count, add or edit a category, record a return) is one button that opens its form over the page; the page itself reads as facts. Closing with something typed asks first (*Close without saving what you typed?*); a save re-renders the page and the dialog closes (keyed by the record's version); an error keeps it open with what was typed. The form's Cancel is in the dialog.
- Confirmations: an action that is hard to undo or moves money or stock asks in the page (AlertDialog), with the consequence in one sentence. A question can repeat what was typed (`{field}` in `confirm`), so a refund or a return shipping cost is checked before it is saved; a role that will not see the amount afterwards is told so.
- Orders (`src/app/admin/orders`): the queues grouped by the work (Overview, Order work, Money) are a column beside the list from 1400 px, wrap above it on a laptop and are one swipeable row on a phone; a money queue is listed only for a role that may open it. Filters: search, status and the Dhaka days an order was placed. A row's states sit side by side, each its own word (`state-badges.tsx`); a state the next one implies is left out. What cannot wait is a red line of words under the number. The next step is the row's one button; a phone shows a card per order with that button at full width.
- Order page: the next step first (progress strip, the four states, one sentence of what to do, its buttons, a customer's cancellation request, cancelling apart and asking first), the customer and tracking link beside it, then items, money, payment records, returns, inspection and history. Before dispatch, money is one sentence; figures appear from dispatch, only those not zero beneath them. A cancelled order or a parcel that came back says *Not owed* instead of an amount due.
- Inventory (`/admin/inventory`): every size grouped by product, with on hand, reserved, available and one state in words (in stock, low, none available or all reserved, never stocked, not for sale); returned pieces awaiting inspection are counted apart from on hand. Filters are views of the same rows with their counts; the low line (3, 5 or 10) is a view. Receiving uses the product page's receipt panel. A size's own page puts receiving beside its history and the correction in a dialog.
- Stock counts: counts in progress at the top with Resume; a count's lines show the system's figures and the difference as it is typed (a preview; the saved difference is the server's); review, apply and discard beside the lines.
- Categories: rows of facts; Add and Edit in dialogs; a missing name is said in words.
- Reports: one period bar (quick ranges and dates); figure strips that keep orders placed (not money) apart from money recorded; underline tabs; tables in one style shared with the printed copy; what the shop owes customers on its own line; stock now (available apart from on hand) on the stock tab.
- Settings: an overview with each setting's state, and a side list of settings on every settings page. A stable setting is text until its Edit button (`EditableSection`); Save and Cancel; leaving with typed changes asks.
- Staff: people as rows with one Manage access dialog each (role, sign-out, set-password link, disable with a question); inviting beside the list; the five roles as a compact grid.
- Launch readiness and photo storage: counts first, then the details; a state the system cannot know (a backup's date or validity) is said, never guessed.
- A page the role may not open is a permission, never a failure: *This page is not part of your role*, the role named, its own menu and its dashboard (403). An unexpected failure says *Something went wrong*, offers Try again and shows only a reference.
- Long lists on a phone lead with what needs acting on and fold the rest behind a button that says how many (the COD list, a role's can and cannot lists, a settings list naming the current page); a folded section is never left out, and a list cut short says how many it shows of how many.
- Review and publish: reviewing and publishing are two steps, each with its own state and control; what is still needed is listed once, each with Fix; the rest of the checklist is folded.

## Rebuild status

| Area | State |
| --- | --- |
| Shell and navigation, new product, every section of the product workspace, never stocked | Rebuilt to Concept A (Gate 1) |
| Dashboard, every role | Rebuilt to Concept A (Gate 2) |
| Orders list and order page, quick view, inventory, stock detail, stock counts, categories, catalogue checklist, product reviews, import | Rebuilt to Concept A (Gate 3) |
| Reports, exports, staff and access, settings overview and frame, storefront preview, photo storage, launch readiness, store setup, new assisted order | Rebuilt to Concept A (Gate 4), awaits the founder's review |
| Product list, settings page contents, policies, shop acceptance | First Light components in the new palette at the full Admin width, with Concept A panels (`Section`, `EditableSection`); not rebuilt |

The `.ad .of` rules in `globals.css` that redraw First Light components are removed page by page as pages move to `src/components/ui`. Leaving settings pages with unsaved changes still uses the browser's dialog (`useLeaveGuard`).

## Dependencies (founder pre-approved for this rebuild)

`radix-ui` 1.8.1 (accessible primitives behind shadcn/ui), `recharts` 3.10.1 (interactive charts), `sonner` 2.0.8 (toasts), `class-variance-authority` 0.7.1, `clsx` 2.1.1 and `tailwind-merge` 3.7.0 (component variants and class merging). Each version was at least two weeks old when added.
