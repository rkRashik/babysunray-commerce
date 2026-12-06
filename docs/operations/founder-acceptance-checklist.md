# Founder acceptance checklist

**Status:** Draft — Founder Review. **Purpose:** a plain checklist for trying the whole Admin and shop yourself, with what you should see at each step. No knowledge of how it is built is needed.

**Where:** only the staging site (behind visitor protection, on the database marked as staging) or the test copy on your own computer. **Never** on a production database or a shop with real customers: sections 1 to 6 and 9 create orders, money records, stock movements and staff accounts, and none of them can be deleted afterwards (they are kept as history). Use made-up names, phone numbers like 01700-000001 and addresses like "House 1, Test Road". The detailed staging session, with its own step numbers, is [acceptance.md](acceptance.md); this list is the shorter version and adds the Admin pages rebuilt in December 2026.

**Before you start:** have two browser windows: your normal one (you, the Owner) and a private one (a shopper). For section 9 you also need a second browser for a staff member. Tick each box only if you saw what the *You should see* column says. If not, write down the step number and what the page said, and carry on.

## 1. A new product

| # | Do this | You should see |
|---|---|---|
| 1.1 | **Products → Add product**. Enter an English and a Bangla name. Press **Create draft**. | A draft product opens on its overview, with "next step" telling you what is missing. |
| 1.2 | **Name and description**: add a description in both languages and save. Then **Fabric and care**: add both, tick the confirmation only if the wording is true, and save. | The saved words appear as text, Bangla in Bangla script. |
| 1.3 | **Photos**: upload two of your own photos, describe them, and press **Make this the main photo** on the second. | Both photos show, in the new order. A non-image file is refused with a message. |
| 1.4 | **Sizes and stock**: add three sizes with prices, opening stock 5, 1 and 0. Save. | Three sizes; available 5, 1 and 0. The size entered with 0 says *Never stocked* (no stock was ever recorded), not sold out. |
| 1.5 | **Review and publish**: read the list of what is missing; fix it, then publish. | It publishes only when nothing is missing. The product appears in **Inventory**. |

## 2. What the shopper sees

| # | Do this | You should see |
|---|---|---|
| 2.1 | **Launch and setup → Storefront preview**, English, then Bangla. | Your product, its photos, prices and the right sizes. A banner says it is a preview. |
| 2.2 | Put a size in the bag and go through the checkout simulation. | A confirmation that says nothing was recorded. No new order appears in **Orders**, and stock does not change. |

## 3. An order from start to finish

| # | Do this | You should see |
|---|---|---|
| 3.1 | **Orders → New order** (an order taken by phone). Pick the size with 5, quantity 2. | A new order, *Pending verification*. Available for that size drops to 3; on hand stays 5. |
| 3.2 | Press **Confirm order (verified with the customer)**, then **Mark packed**, then **Dispatch**. | Each step shows in the order's timeline with your name and the time. |
| 3.3 | Press **Record delivery**. Then **Record a payment**, choose *Courier collected* and enter the full amount. | **Reports → COD** shows it as *Held by courier*. |
| 3.4 | **Record a payment** again, choose *Settled to me*, the full amount. | The order shows nothing owed. It can be closed when its return window has ended (the page says when). **Dashboard → money received** includes it. |
| 3.5 | Compare the order total with **Reports** and with an **Export** of orders for today. | The same amount, to the paisa, in all three. |

## 4. When things go wrong

| # | Do this | You should see |
|---|---|---|
| 4.1 | New order, then **Cancel** before confirming. | Stock returns to available. Nothing is owed. |
| 4.2 | New order, confirm, pack and dispatch it, then **Mark returned to sender (refused or undelivered)** and **Receive returned parcel into inspection**. | The order says nothing is owed for the returned parcel. The pieces show under **Inventory → Awaiting inspection**, not on hand. |
| 4.3 | Inspect the returned piece and choose *Passed: back to stock*. | On hand goes up by one. The order can be closed once nothing else is waiting. |
| 4.4 | On a delivered order, **Record a return**, then inspect the piece when it arrives. | The same as 4.3; any refund is recorded only by you, never automatically. |

## 5. Stock

| # | Do this | You should see |
|---|---|---|
| 5.1 | **Inventory**: press **Receive** beside a size, enter 10 in *Pieces received*, press **Record receipt**. | On hand and available go up by 10, once, even if Save is pressed twice. |
| 5.2 | **Stock counts → Start a count**: enter a different number for one size, then under **Review and apply** give a reason and press **Apply corrections**. | The difference is shown before applying; after applying, the size's history shows the count with your name. |

## 6. Reports and exports (Owner)

| # | Do this | You should see |
|---|---|---|
| 6.1 | **Reports**, today. Open each tab. | Orders placed are kept apart from money received. *Expected* money is never shown as received. |
| 6.2 | **Exports**: choose a dataset with customer details and download it. | A file downloads; **Recent exports** lists it with your name and time. Delete the file afterwards. |

## 7. On a phone

| # | Do this | You should see |
|---|---|---|
| 7.1 | Open Admin on your phone: Dashboard, Orders, an order, Inventory, Reports. | Nothing runs off the side; buttons are easy to press; the bottom bar has Dashboard, Orders, Products and Menu. |
| 7.2 | **Reports → COD** on the phone. | Each open order shows *To collect* and *Held by courier*; **Every amount** shows the rest. After 20 orders, a button says how many more there are. |
| 7.3 | **Menu → All settings**, then any setting. | At the top, a button names the setting you are on; pressing it lists every setting. |

## 8. Settings and launch

| # | Do this | You should see |
|---|---|---|
| 8.1 | **Settings → All settings**. | Each setting with its state in words (for example *Cash on delivery only*). |
| 8.2 | **Launch readiness**. | The counts first, then *Why public checkout is closed* and *Waiting for your decision*. Sections with nothing to do are folded; pressing one shows its checks. Nothing on the page opens the shop. |
| 8.3 | **Policies**: open the delivery policy. | Drafts in both languages; nothing is published until you choose to publish. |

## 9. Staff and what they may see

| # | Do this | You should see |
|---|---|---|
| 9.1 | **Staff & access → Invite someone**: a made-up email, role *Orders Staff*, **Create invitation link**. Open the link in the second browser and set a password. | The new person appears in your list as *Orders Staff*, and in the history. |
| 9.2 | As that person: open **Orders**. | Orders and the customer details needed to deliver them, and what is due on each order; no money totals, payment records, reports or exports. |
| 9.3 | As that person: type the address of **Exports** or **Staff & access** in the address bar. | *This page is not part of your role*, naming the role, with a button to their dashboard. Nothing from the page is shown. |
| 9.4 | As the Owner: **Manage access**, then **Disable access** (it asks first). | They are signed out at once and cannot sign in again. |

## 10. Your decisions

Read [founder-decision-register.md](../product/founder-decision-register.md) and [release-readiness.md](release-readiness.md). Nothing in this checklist opens the shop to the public.
