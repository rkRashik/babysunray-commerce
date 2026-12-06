# BabySunray Admin — User Guide

This guide shows you how to run the shop day to day: adding products, taking orders, sending parcels, keeping track of cash on delivery, and reading your reports.

You don't need any technical knowledge. If you can use Facebook or WhatsApp, you can use this.

---

## Contents

1. [Signing in](#1-signing-in)
2. [Finding your way around](#2-finding-your-way-around)
3. [Your daily routine](#3-your-daily-routine)
4. [Orders](#4-orders)
5. [Products](#5-products)
6. [Stock](#6-stock)
7. [Money and cash on delivery (COD)](#7-money-and-cash-on-delivery-cod)
8. [Returns and cancellations](#8-returns-and-cancellations)
9. [Reports and exports](#9-reports-and-exports)
10. [Shop settings](#10-shop-settings)
11. [What your customers see](#11-what-your-customers-see)
12. [Good habits and safety](#12-good-habits-and-safety)
13. [Quick help](#13-quick-help)
14. [Staff and access](#14-staff-and-access)
15. [Advance payments: bKash, Nagad and bank transfer](#15-advance-payments-bkash-nagad-and-bank-transfer)
16. [Customer sign-in with Google](#16-customer-sign-in-with-google)

---

## 1. Signing in

1. Open your shop's address and add **/admin** at the end (for example `yourshop.com/admin`).
2. Type your email and password, then press **Sign in**.

**Staff** sign in the same way, with their own email and password ([section 14](#14-staff-and-access)). A staff member who forgets their password asks you for a set-password link.

**Forgot your password?** (Owner) Use one of the **recovery codes** you saved when the account was created. Open **/admin/recover**, type your email and one code, and choose a new password. Each code works once.

> **Tip:** Keep your recovery codes somewhere safe and offline (a notebook, a locked drawer). You can make new ones in **Settings → Account security**.

When you finish, press **Sign out** (top of the menu). This also clears any customer search you made on this device.

---

## 2. Finding your way around

On a **computer**, the menu is on the left.
On a **phone**, the most used pages are at the bottom of the screen: **Dashboard**, **Orders**, **Products** and **Menu** (everything else).

| Menu group | What's inside |
|---|---|
| **Daily work** | Dashboard, Orders, Products, Inventory, Never stocked, Stock counts |
| **Catalogue** | Categories, Catalogue checklist, Product reviews, Bulk import |
| **Money and records** | Reports, Exports |
| **Launch and setup** | Store setup, Storefront preview, Policies, Shop acceptance, Launch readiness |
| **Settings** | All settings, Store settings, Delivery charges, Payment methods, Publication requirements, Staff & access, Account security, Photo storage |

On a computer, **Launch and setup** and **Settings** are folded, because you use them less often. Click the group's name to open it. When you are on one of their pages, the group stays open. **Preview shop**, at the bottom of the menu, opens the storefront preview from any page. On a phone, **Menu** lists every page in two columns, grouped the same way.

Everyone signs in to the **Dashboard**. It shows each person only what their role allows: the Owner sees orders, money, the catalogue and stock; Orders Staff see the order work; Catalogue Staff see the catalogue; Inventory Staff see stock and stock counts.

**A yellow "Test database (staging)" bar** at the top of every page means this Admin is connected to the test database. Orders, customers and money figures there are test data, not your shop's real sales.

**After you save something**, a small green message appears at the bottom of the screen (for example *"Order packed."*). It means the change really was saved.

**If something goes wrong**, a red message explains what to do. Nothing you typed is lost — fix it and try again.

---

## 3. Your daily routine

Start every day on the **Dashboard**.

The dashboard answers three questions: what to do next, how the business is doing, and what needs you.

- **Orders to move** (the strip at the top): how many orders are to verify, pack, dispatch, in transit or coming back. Press one to open that list. **Picking list** prints what to pack.
- **Business** covers **Today**, **7 days** or **30 days**. The small text under a figure is the same figure for the days before.
  - **Money received**: cash-on-delivery money couriers settled to you, plus advance payments you verified, less verifications you undid. COD a courier has collected but not settled is not in it.
  - **Orders placed**: how many, with their order value. This is not money received: an order can still be cancelled or returned.
  - **Refunds paid**: refunds you recorded, on their own; they are not taken off money received.
  - The chart shows money received or orders placed day by day; **Show the figures** lists every number. **What these figures mean** explains each one.
- **Expected, not received**, as of now, less what is already collected or paid in advance: confirmed orders not sent, orders with couriers, delivered orders whose collection is not recorded, and money couriers collected but still hold. It is **not guaranteed**: an order can be cancelled, refused or come back. Only the amount held by couriers has been paid by customers. **Advance refunds owed** is what you must pay back. **Records agree** means the payment records and the orders' totals match.

There is no profit figure: the system does not record what your stock cost you.

Under **Needs attention**, **Now** lists what cannot wait (late orders, payments to verify, cancellation requests, refunds to pay, a delivery area without a charge) and **When you can** the rest (returns, published sizes with none available, counts in progress, setup steps). Press a line to open it. If nothing is listed, nothing needs you now.

**Recent orders** shows the newest orders. **Stock** shows what is available, reserved and on hand, with three lists: **None available** (stocked before), **Low** (choose at most 3, 5 or 10) and **Never stocked**. **Receive** opens the size's own page; the dashboard changes no stock.

Orders Staff see lists of orders to verify, pack and dispatch; Catalogue Staff see the drafts to continue and what drafts still miss; Inventory Staff see stock, the latest movements and stock counts.

---

## 4. Orders

![The order list](images/orders.png)

### How an order moves

```
New order ──► Confirmed ──► Packed ──► Dispatched ──► Delivered ──► Closed
 (verify by     (after you     (ready to     (with the       (your        (after the
  phone call)    call them)     send)         courier)        record)      return window)
```

### Finding an order

Use the **Search orders** box. You can type:

- an order number — `ORD-000042` or just `42`
- the customer's full mobile number — `01712 345678`, `+8801712345678` (Bangla digits work too)
- part of the customer's name

The list updates as you type. While a phone number is only partly typed, a grey note says to keep typing: a phone number is found once all 11 digits are in. **Placed from** and **Placed until** show the orders of chosen days (Bangladesh dates), and **Order status** one status.

The **queues** show one group at a time, with a count on each: *Overview* (All orders, Needs attention), *Order work* (To verify, To pack, To dispatch, In transit, Returning) and *Money* (COD to collect, and for you alone Payments to verify, Not settled, Closed not collected, Refunds due). On a wide screen they are a column beside the list; on a laptop they sit above it; on a phone they are one row you can swipe.

Each row shows the order number (with how it came in and when), the customer, its states, the total and the next step. The states sit side by side, each its own word: a pending order shows *Pending verification*; a confirmed one shows its packing or delivery (*Not packed*, *Packed*, *Dispatched*, *Delivered*), the payment (for example *৳ 1,510 to collect*) and any return. Red notes under the number say what cannot wait: *Overdue by …*, *Cancellation requested*, *Closed before it was paid*.

> Customer names and phone numbers are never shown in the page address, so they don't end up in your browser history.

### Quick look without opening

Press the **eye icon** next to an order number. A panel opens on the right with the customer, the items, the amounts and the recent history. **Call** opens your phone's dialler with the customer's number and **Copy** copies it (for WhatsApp). The courier's amounts appear once money has moved; before that the panel says *Nothing yet*. Press **Close** or **Esc** to go back to the list. To see everything, press **Open full order**.

![Order quick view](images/order-quick-view.png)

### Taking the next step

Each row has one button for the next step:

| Button | When to press it |
|---|---|
| **Confirm** | After you have called the customer and they said yes |
| **Mark packed** | The parcel is packed and labelled |
| **Dispatch** | You handed it to the courier. **This takes the items out of stock** |
| **Record delivery** | You know the parcel arrived (the courier or the customer told you) |
| **Open** | Anything else — opens the full order |

Important questions are asked before anything happens. Press **Cancel** if you're not sure.

### The full order page

Open an order by its number. Under the title: how it came in, when, how it is paid and its total. On a computer the page has two columns: the work on the left, the customer on the right. On a phone everything is in one column, with the customer right after the next step.

| Card | What it shows |
|---|---|
| **Next step** | First on the page: a progress strip (Verified, Packed, Dispatched, Delivered or Returned to sender, Closed) with the next step marked, the four separate statuses (order, fulfilment, payment, return; never merged), one sentence saying what to do, and the buttons for it. A customer's cancellation request is decided here. **Cancel order** and **Mark returned to sender** sit apart, under *If the order cannot go ahead*, and ask first. Cancelled and expired orders show no strip. |
| **Customer and delivery** | Name, phone, address and delivery zone. **Call** opens your phone's dialler; **Copy** puts the phone or address on your clipboard (for the courier's form or WhatsApp). The print button makes the packing and shipping document. |
| **Items** | What was ordered, at the price it was ordered at, and the expected COD. On a phone each item is a small card with the same figures. |
| **Cash on delivery** | The money for this order (see section 7). Before dispatch it is one sentence: what the courier will collect. **Record a payment** opens its form in a window over the page; it is the dark button when a delivered order has nothing collected yet. A cancelled order or a parcel that came back says *Not owed*. |
| **Returns and exchanges** | Open requests and their next step. **Record a return or exchange** opens its form while the return window is open. When staff mark returned goods received with a shipping cost, they are asked to check the amount first: only you see it afterwards, and staff see *cost recorded*. |
| **Inspection** | Returned pieces waiting to be checked. **Passed: back to stock** asks first, then puts them back on hand; **Failed** keeps them out. |
| **History** | Everything that happened, oldest first; the latest step is marked. |

### Late orders (past 24 hours)

Every new order should be confirmed within **24 hours**. If it's late, you'll see **"Overdue by …"** in red.

You can **still confirm it**. The system checks the stock again first:

- If the items are still available, the order is confirmed as normal.
- If someone else bought them meanwhile, you'll get a clear message and nothing changes.

### Doing many at once

On a computer, tick the boxes on the left of several orders. A bar appears at the bottom:

- **Mark N packed** — for orders waiting to be packed
- **Dispatch N orders** — for packed orders

Each order is handled separately. If one can't be done (for example someone changed it in another window), you'll see exactly which one and why — the others still go through. The result stays on screen even when the list is now empty (for example after packing everything in *To pack*).

> Delivery is always recorded **one order at a time**, because it's your own record, not proof from the courier.

### Creating an order yourself

For orders that come through **Messenger, WhatsApp or a phone call**, press **New assisted order**. Fill in the customer's name, phone, address, delivery area, and the item codes (SKUs) with quantities. The stock is held for that customer straight away.

### Sending a tracking link

On the full order page you can create a **tracking link** for the customer. Copy it and send it on WhatsApp or Messenger. It's shown **only once** — copy it right away.

---

## 5. Products

### Adding a product

1. Go to **Products → Add product**.
2. Type the **name** in English and Bangla (নাম). One of the two is enough to start.
3. Choose a **category**, or press **New category** to make one; what you typed stays.
4. The **web address** is made from the name. You can change it here, but not after the product is created.
5. Press **Create draft**.

A new product is a **draft** — customers can't see it yet.

### Finishing the product

The product's page opens on an **overview**: its photo, price, sizes, stock and **the one thing to do next**. Each part of the product is its own page. On a computer the parts are listed beside the work; on a phone the overview lists them and **Overview** brings you back.

Changes are saved with **Save** at the top, which also says whether anything is unsaved. If you leave with unsaved changes you are asked first.

| Part | What to do |
|---|---|
| **Name and description** | Name, description, size or age guidance, category, featured. |
| **Photos** | Press **Add photo** for each one and say what it shows in English and Bangla. The first is the **Main photo**. The arrows under a photo change the order. **Edit** opens one photo: its descriptions, **Make this the main photo**, replace and remove. |
| **Sizes and stock** | Tick the sizes, type the colour and price, press **Add rows**, then type the **starting stock** of each (0 if there is none yet). **Save** asks you to confirm the pieces before they are received. Each size gets its own code (SKU): you can change it before saving, never after. Later, **Receive** adds stock, and the pencil changes a draft's size, colour or price. **Deactivate** stops selling a size and cannot be undone. |
| **Fabric and care** | Fabric and care in both languages, and your confirmation of the fabric. |
| **Size chart** | Measurements in centimetres for each size. Press **+ Chest** (and so on) to add what you measure. Removing a measurement that has values asks first, and nothing is deleted until you save. |
| **Review and publish** | Two steps, **Review** and **Publish**, with what is still needed (each with **Fix**) and the content itself. |

**Archive product** is in the **More** menu (three dots), because it cannot be undone here.

**If the connection drops while saving sizes or stock**, the page says it could not confirm what was saved. Press **Check what was saved**. If it was not, **Save again** is safe: nothing is counted twice.

**Stock words:** an *active* size can be sold once the product is published. *On hand* is what you have, *reserved* is held for orders, *available* is the rest. *Never stocked* means no stock was ever recorded for that size; it is fine to leave a size at 0. **Never stocked** in the menu lists those sizes.

> **Fabric:** only write what you can prove (the care label or the supplier's paper). Avoid words like "organic" or "100% safe" without proof. Tick the confirmation box once it's correct.

### Is it ready?

The **Catalogue checklist** page shows, for all drafts, what's still missing (names, photos, measurements…). Press **N drafts** on a line to see those products; a line every draft already has shows **All set**. Archived products are left out of these lists (choose the *Archived* status on the product list to see them).

On the product list, each draft shows either **Information complete** or **N missing**.

### Publishing

In **Review and publish**:

1. Complete what is listed under **Still needed**.
2. Press **Mark the current content as reviewed**.
3. Press **Publish to the shop**. It appears when nothing is missing.

Publishing only works when everything your **Publication requirements** ask for is filled in. You can **Withdraw from the shop** a published product at any time — it becomes a draft again.

### Finding products

Type in **Search** (name, web address or SKU) or choose a **Status**. **More filters** holds Category, Stock and Still missing; it opens by itself while one of them is in use. Every filter in use appears as a chip under the search: press a chip to remove just that filter, or **Clear** to remove them all.

### Working with many products

On a computer, tick several draft products. You can then:

- **Apply category** to all of them, or
- **Archive** them (they stay in your records but can't be sold or edited)

### Importing from a spreadsheet

**Products → Import products** lets you add many new drafts from an Excel or CSV file. Download the template, fill it in, and press **Check file** first — it shows every problem before anything is saved.

---

## 6. Stock

**Inventory** (menu: Daily work) lists every size of every product, product by product, with **On hand**, **Reserved** and **Available** and its state in words: *In stock*, *Low* (you choose what low means: 3, 5 or 10 or fewer), *None available* (stocked before, nothing free now; *All reserved* when every piece is held for orders), *Never stocked* (no stock record at all: not the same as sold out, and not a task by itself) and *Size deactivated* or *Product archived* (not for sale). Returned pieces waiting for inspection are counted apart: they are not on hand until they pass. Search by product name or SKU; the buttons above the list show one state at a time. **Receive** opens the same receiving panel as on the product's page. The list shows at most 2,000 sizes at once; if more match, a line under it says how many it shows of how many, and the totals and the counts on the buttons still cover every size. Search or choose a state to find the others.

Every variant has its own stock page (click its code, the SKU).

| Action | When |
|---|---|
| **Receive stock** | New goods arrived from the supplier |
| **Adjust stock** | Something was damaged, lost or miscounted (a reason is required). It is a correction, so it waits behind its own button under **Receive stock**. |

Only people whose role may receive or adjust stock see these forms; Orders Staff see the figures and the history only.

The stock page shows three numbers, each with its meaning under it:

- **On hand** — what you have, by your records
- **Reserved for orders** — held for orders not yet dispatched
- **Available for new orders** — on hand minus reserved

The **movement history** lists every change with who made it, in plain words (*Received*, *Adjusted by hand*, *Sent with an order*, *Returned to stock*). Entries cannot be edited or deleted; a mistake is corrected with a new adjustment.

### Counting your stock

Once in a while, do a **Stock count** (menu: Daily work → Stock counts). Press **Start count**, choose every SKU or a list, print the count sheet, count the items and type the numbers: the difference with the system shows as you type. **Save counts** keeps your progress; a count in progress is listed at the top of the Stock counts page with **Resume**. Review the differences on the right and **Apply corrections** with a reason (you or a Store Manager; Inventory Staff count but do not apply). **Discard count** closes it without changing stock.

---

## 7. Money and cash on delivery (COD)

COD money moves in steps, and each step is recorded separately:

```
Customer pays courier  ──►  Courier sends money to you
      "Collected"                  "Settled"
                                   (minus any courier charges: "Kept by courier")
```

On the full order page, the **Cash on delivery** card shows four figures, each with what it means: **Expected** (the order total, not money yet), **Collected by courier**, **Settled to you** (green once something is settled) and **Still to collect** (amber while something is outstanding). Press **Record a payment**, then **Record amount**, to add:

- **Collected** — the courier collected cash from the customer
- **Settled** — the courier paid that money to you
- **Deducted** — the courier kept part of it (their fee)

**What is owed.** A cancelled order, or a parcel the customer refused or that came back undelivered, owes nothing: its money boxes say *Not owed* (a refund is due only if you had received money for it). A delivered order whose every item came back with money still unpaid is marked *Returned, ৳ … unresolved*: it is not ordinary COD to collect, and what is owed is your decision (nothing is written off by itself).

**An order is not closed while money is still to collect.** After delivery, **Close order** appears only once the full amount is collected or verified, and everything collected is settled or recorded as kept by the courier. An older order that was closed without its money stays in **COD to collect** and shows under **Needs attention** (*closed order with money still to collect*) and in the **Closed, not collected** queue. Open it, check the courier's statement or your account, and record what really arrived, with its date. If it never arrived, leave it: nothing is marked as received by itself.

> **Delivered is not the same as paid.** An order can be delivered while the money is still with the courier. The **COD to collect** and **Not settled** chips on the Orders page show exactly these.

Advance payments by bKash, Nagad or bank transfer are separate from COD: see [section 15](#15-advance-payments-bkash-nagad-and-bank-transfer).

---

## 8. Returns and cancellations

**Cancellations**

- Before you confirm, the customer can cancel themselves from their tracking link.
- After you confirm, they can **ask** to cancel. You'll see it in **Cancellation requests** on the dashboard. Open the order and approve or reject.
- You can cancel an order yourself any time before it's dispatched. Held stock goes back for sale.
- Cancelling never moves money. If the order holds an advance payment you verified, only you can cancel it, and it then shows **Refund due** until you record the refund you paid ([section 15](#15-advance-payments-bkash-nagad-and-bank-transfer)).

**Returns (within 7 days of delivery)**

1. Open the order → record the return request.
2. When the parcel comes back, mark it received. The items wait for **inspection** — they're not sold again yet.
3. Inspect each item: **Passed** puts it back in stock, **Failed** keeps it out.
4. Record any refund you paid (bKash, Nagad or bank transfer).

**Returned to sender (RTO)** — if the customer refused the parcel, use **Mark returned to sender**, then receive it and inspect it the same way.

---

## 9. Reports and exports

![Reports](images/reports.png)

Go to **Reports**. Pick a quick range (**Today**, **Last 7 days**, **This month** …) or your own dates.

The figures at the top are in two groups, so order activity is never mistaken for money:

- **Orders placed (activity, not money)** — how many orders came in and what they are worth.
- **Money recorded** — what the courier collected, what was settled to you, refunds you paid and advance payments you verified (less any you undid), by the date you entered each payment. Only you see this group.

The dates are Bangladesh dates, both included; **Figures as of** says when they were read, and **Refresh** reads them again.

**What these words mean**, under the figures, explains each money word in one line.

The report has three tabs:

| Tab | What it tells you |
|---|---|
| **Orders & performance** | How many orders, by source and status |
| **COD & reconciliation** | Money collected, settled and still with the courier, plus every order with COD still open |
| **Inventory & costs** | **Stock now** (available to sell, on hand, reserved, awaiting inspection), stock received and sent, return and RTO costs |

> "Order value" is the total of orders placed — **not profit**. Cancelled and unverified orders are included.

The reconciliation keeps apart what is expected (not money yet), what the courier holds, and what you owe customers: **Owed by you to customers** is advance money to pay back on cancelled or returned orders. An order whose every item came back with money still unpaid has its own line (*unresolved*). If the reconciliation check ever turns red, the payment records don't match — don't rely on the COD numbers until it's fixed.

**Printing:** press **Printable reconciliation** for an A4 copy.

**Exports:** **Exports** gives you Excel, CSV or JSON files of orders, products, stock or money. Choose a dataset: **About this export** beside the form says what it holds, whether it has customer names, phone numbers and addresses (keep those files private and delete them when done), and which filters apply; filters that do not apply are greyed out. **Download** saves the file at once; nothing is kept on the server, and **Recent exports** lists each one with its filters. If an export cannot be made, a red message says why and no file is saved. Only you can export.

On the **Orders & performance** tab, the bar shows orders by status; **Show the detail tables** opens the counts by source and by each status.

On a phone the tabs are called **Orders**, **COD** and **Inventory**. Each order with COD still open is a small card showing what is still open (**To collect** and **Held by courier**); **Every amount** on the card shows the rest (total, paid in advance, collected, settled, kept by the courier). The first 20 orders are shown; **Show the other … orders** lists the rest. The totals above always cover every order.

**To collect** is the order's total less what the courier collected and less the advance payments you verified. A fully prepaid order has nothing to collect and is not on the list; if you undo a verification after it was sent, that amount appears there.

---

## 10. Shop settings

**Settings → All settings** shows every setting with its state (for example *Name and contact set*, *Cash on delivery only*); press one to open it. On each settings page the list of settings stays beside the page, so the next one is one press away. For a new shop, **Launch and setup → Store setup** lists what to do in order.

The settings:

| Setting | Why |
|---|---|
| **Store settings** | Your shop's name, short description, contact details, social links and logo |
| **Delivery charges** | The charge for Dhaka City and Outside Dhaka. Orders can't be taken without them |
| **Categories** | e.g. Rompers, Sets, Accessories |
| **Policies** | Your delivery, return and privacy policies, in English and Bangla. The page starts with all four policies and their state; choose one to write, review or publish it |
| **Publication requirements** | What every product must have before customers can see it |
| **Account security** | Recovery codes |
| **Photo storage** | Whether every product photo is stored, and how photos are backed up |

> If the menu shows **"Your store — Set store name"**, your shop's name hasn't been entered yet. Click it to add it.

### Changing a setting safely

**Store settings** and **Delivery charges** show what is saved as plain text, so nothing changes by accident.

1. Press **Edit details** (or **Change charge** for a delivery zone).
2. Change what you need, then press **Save changes** (**Save charge**). A green message confirms it was saved, and the page shows the saved values again.
3. Changed your mind? Press **Cancel**. If you had typed something, you are asked first whether to discard it. Leaving the page with unsaved changes also asks first.

### Social links

The **Social links** card holds your Facebook page and Instagram profile. Press **Edit social links**, paste the full address of each (for example `https://www.facebook.com/yourpage`), and press **Save social links**. Both are optional: the shop's footer shows only the ones you fill in, next to your phone, email, WhatsApp and Messenger. To remove one, empty the field and save.

If the card says the database needs its latest update, the links cannot be saved yet; everything else works as usual. Whoever looks after your website applies the update (migration 0023).

### Your logo

The **Logo** card shows the logo in use and where it comes from. To change it, press **Replace logo**, choose a file (PNG, JPEG or WebP, at most 5 MB; a PNG with a transparent background works best), check the preview, then press **Save logo**. **Cancel** keeps the current logo. If the file cannot be used, a red message says why and the logo in use does not change.

### Customer account emails

This card explains the two emails customers receive when they make an account with an email address: a **verification email** and a **password reset email**.

- **Email service: Set up** means the website has the settings it needs to send them. **Not set up** or **Settings incomplete** means no email can be sent; ask whoever set up your website (the details are under *For the person who sets up the website*).
- **Delivery: Not checked** — the Admin cannot see whether an email reached a customer. To check, make a customer account in the shop with an email address you own and see whether the verification email arrives (look in the spam folder too).

Customers never need an email account to order.

### Photos and backups

**Settings → Photo storage** checks, when you open it, that every product photo still has its stored file, unchanged, and says so in one line with the figures beside it. If a photo is missing or changed, restore it from your photo backup.

Photo backups are made on your own computer and locked with your passphrase; Admin never sees them, so the page shows no *last backup* date and cannot tell you whether a backup works. A backup is trusted only after its check (it opens the backup and compares every photo). Restoring is done by you or the person who set up your website, into an empty folder, never from Admin.

---

## 11. What your customers see

- They browse the shop in **English or Bangla**.
- They can sort the list (newest, or price low to high / high to low) and filter it under **Filter & sort**.
- They choose size and colour, add to bag, and order with **Cash on Delivery** (or pay in advance by a method you turned on, [section 15](#15-advance-payments-bkash-nagad-and-bank-transfer)). Until a size or colour is chosen the button says which one is missing; a sold-out choice says **Sold out**. The size guide marks the chosen size and can show inches (worked out from your centimetres). No account is needed, but they can make one (with email or Google) if they like.
- The delivery area they pick in the bag is already chosen at checkout, so the total they saw is the total they get (it is priced again by the server).
- They get a **tracking link** to follow their order and, while it's still waiting for your call, to cancel it.

> Until you officially launch, the shop is closed to the public. You can see it safely through **Storefront preview** or **Shop acceptance**.

The pages under **Launch and setup** help you get ready:

- **Storefront preview** opens the shop as customers will see it, drafts included, in English or Bangla, with links to the home page, the product list and the bag. It says plainly what is real (your products, prices, stock and delivery charges) and what is only a simulation (checkout records no order, takes no money and changes no stock). To check a phone, open it on your phone.
- **Launch readiness** starts with a row of counts: launch blockers (what keeps public checkout closed), decisions waiting for you, incomplete work, checks not yet proven on the live site, and checks that are ready. Press a count to see only those checks. Then come the blockers and **Waiting for your decision**, each decision linking to its check. A section with work or a decision in it is open; a section with nothing to do or decide is folded, and pressing its name shows its checks. Each check says what it rests on and what comes next. Nothing on the page can open the shop.
- **Shop acceptance** shows what matters for a test run on the test database; settings for the person who sets up the website are under *Technical details*.

---

## 12. Good habits and safety

- **Never share your password** or recovery codes — not even with staff. Give each helper their own account with the smallest role that fits ([section 14](#14-staff-and-access)), and disable it the day they leave.
- **Count a payment only after you see it in your own account.** A transaction ID from a customer is not money.
- **Sign out** on shared computers.
- **Don't use real customer data for practice.** Use made-up names and numbers.
- **Confirm by phone** before pressing *Confirm*. It protects you from fake orders.
- **Dispatch only what you've really handed over** — dispatching removes the items from stock.
- **Download exports only when needed**, and delete them afterwards.

---

## 13. Quick help

| Problem | What to do |
|---|---|
| "This order changed after you loaded it" | Someone (or you, in another tab) changed it. Reload the page and try again |
| "Not enough stock" | Receive more stock, or change the order |
| A product can't be published | Open it — the **Publication** section lists exactly what's missing |
| A search says "expired" | Searches are forgotten after 15 minutes for privacy. Just search again |
| Orders can't be taken for an area | Set its charge in **Delivery charges** |
| Forgot password | Owner: use a recovery code at **/admin/recover**. Staff: the Owner sends a set-password link from **Staff & access** |
| A staff member sees "This page is not part of your role" | Their role does not include that page. Change their role if they need it |
| Anyone sees "Something went wrong showing this page" | An unexpected problem, not a permission. Press **Try again**; if it keeps happening, give the reference it shows to whoever looks after your website |
| A customer says they paid | Open **Payments to verify**, check your account, then verify or reject |
| "This transaction reference is already verified" | That transfer already counts on an order. Check the statement: one transfer counts once |
| The page looks out of date | Press **Refresh** (Dashboard, Reports) or reload the page |

---

## 14. Staff and access

You can give other people their own Admin accounts. Each person signs in with **their own email and password**; you never share yours, and you never see theirs.

**Choose a role.** A role decides what someone can see and change. The page **Settings → Staff & access** explains each one under *What each role can do* (on a phone, press **What it can and cannot do** under a role for its full lists):

| Role | Can | Cannot |
|---|---|---|
| **Owner** (you) | Everything | — |
| **Store Manager** | Products and photos, product reviews, stock (receiving, counts, adjustments), everyday orders, dashboard, and order, fulfilment and stock reports | Settlements, advance payments, refunds and the COD reconciliation (only you see them); recording money, return decisions, publishing, settings, payment methods, staff, exports |
| **Orders Staff** | See orders and the customer details needed to deliver them; create assisted orders; confirm, pack, dispatch, record delivery; cancel unpaid orders; record return requests; send tracking links | Mark money received, verify payments, refunds; change products, prices or stock; settings; staff |
| **Catalogue Staff** | Create and edit draft products, photos, categories, size charts and variants; check readiness | Review or publish products; see orders; stock changes; settings |
| **Inventory Staff** | Look up products and stock, receive stock, start stock counts and enter what they counted | Apply a count or adjust stock (a Manager or you do that); orders; settings |

The menu only shows each person the pages they may use. If they type the address of another page, they see *This page is not part of your role*, which names their role and offers their dashboard; nothing from that page is shown. The check happens on the server, not just in the menu.

**Invite someone**

1. Open **Settings → Staff & access**.
2. In **Invite someone**, beside the list of people, type their email and choose a role, then press **Send invitation**.
3. If email is set up, they receive a link by email. If not, the page shows the link **once**: copy it and send it to them privately (for example in WhatsApp). The link works **once, for 72 hours**.
4. They open the link, type their name and choose a password (at least 15 characters), then sign in at **/admin** like you.

Sending a new invitation to the same address stops the old link. You can **Revoke** an unused link under *Invitations and links*.

**Change someone's access.** Under *People with access*, press **Manage access** on their row. A window opens with:

- **Change role** — takes effect on their next page.
- **Disable access** — asks first, then signs them out everywhere at once; they cannot sign in until you **Re-enable access**. Use this the day someone leaves.
- **Sign out everywhere** — ends their sessions (for example a lost phone); their password still works.
- **Email (or create) a set-password link** — for a forgotten password. Their old password keeps working until they use the link.

Your own Owner access can never be changed, disabled or signed out from this page, so you cannot lock yourself out by mistake.

**Who did what.** *Access history* lists every invitation, role change, disable and sign-out with the person who did it. On each order, *History* names the person who took each step.

---

## 15. Advance payments: bKash, Nagad and bank transfer

**Cash on delivery** is always offered. You can also let customers **pay in advance** by bKash, Nagad or bank transfer. This is **not an online payment**: the customer sends money from their own app or bank to your account, then gives you the transaction ID. You check your own account before it counts. Nothing is connected to bKash, Nagad or a bank.

**Set up a method**

1. Open **Settings → Payment methods**.
2. Press **Set up** on bKash, Nagad or Bank transfer.
3. Enter the receiving details exactly as customers should see them: account name and number (and the bank name for a bank transfer). For bKash and Nagad choose **Merchant** (customers use *Payment*) or **Personal** (customers use *Send Money*). Check with the provider that the account may receive business payments.
4. Optionally add a short instruction in English and Bangla.
5. Tick **Offer … to customers** and the confirmation that the account is the store's, then **Save payment method**.

Untick **Offer … to customers** to stop offering it. Orders already placed keep their records. Never type a PIN, password or OTP anywhere: none is needed.

**What the customer does.** At checkout they choose **Cash on Delivery** or **Pay in advance by …**. After ordering they see your account details and the exact amount, send the money, then open their private order link and enter the **transaction ID**. Their page says **awaiting the shop's verification** until you check it. An ID alone never shows as paid.

**What you do**

1. On the Orders page, open **Payments to verify** (also on the Dashboard under *Needs attention*).
2. Open the order. The **Manual payment** card shows the ID the customer sent.
3. Check your bKash, Nagad or bank account for that transfer.
4. If it arrived: enter the amount that actually arrived and the date, then press **Verify: money received**. If less arrived, enter less: the rest stays **Still due**.
5. If it is not there: press **Reject reference** with a short reason. The customer is asked to contact you and can send another ID.

Verifying a payment **does not confirm the order**. Confirm it as usual after speaking to the customer. If the 24-hour window passed, confirming reserves the stock again only if it is still available.

If a customer paid but sent no ID, use **Record a payment the customer did not send an ID for** with the ID from your statement. If you verified something by mistake, use **Undo this verification** with a reason; the record of both stays in the history. One transaction ID can count only once, on one order.

**COD and advance money are kept apart.** The **Cash on delivery** card is only for money the courier collects. An advance order **cannot be dispatched** until you have verified the full amount: the page says so and the Dispatch button stays hidden (the server refuses it too, also in bulk).

**Cancelling a paid order, or a paid parcel that came back.** Only you can cancel an order that holds a verified advance payment. A prepaid parcel returned to you undelivered is treated the same way and cannot be closed until the refund is recorded. It then shows **Refund due** (Orders page *Refunds due*, Dashboard, Reports, and the customer's page says you will contact them). Pay the money back yourself, then press **Record refund paid** with the amount, method, date and reference. Nothing is refunded automatically.

Reports show advance payments in their own table, apart from COD, and the reconciliation check still covers them.

---

## 16. Customer sign-in with Google

When Google sign-in is set up for the website, customers can press **Continue with Google** at checkout or on **My order**, choose their Google account and come back to the same page, signed in. Orders they place while signed in are listed under *My orders*. Signing in is optional: guests order exactly as before.

A customer account never opens the Admin, even if it uses the same email as you or a staff member. Customers sign out with **Sign out** on *My order*.
