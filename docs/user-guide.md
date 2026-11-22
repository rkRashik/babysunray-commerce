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
| **Daily work** | Dashboard, Orders, Products, Stock counts |
| **Catalogue** | Categories, Catalogue checklist, Product reviews, Bulk import |
| **Money and records** | Reports, Exports |
| **Launch and setup** | Store setup, Storefront preview, Policies, Shop acceptance, Launch readiness |
| **Settings** | Store settings, Delivery charges, Payment methods, Publication requirements, Staff & access, Account security, Photo storage |

On a computer, **Launch and setup** and **Settings** are folded, because you use them less often. Click the group's name to open it. When you are on one of their pages, the group stays open. **Preview shop**, at the bottom of the menu, opens the storefront preview from any page. On a phone, **Menu** lists every page in two columns, grouped the same way.

Everyone signs in to the **Dashboard**. It shows each person only what their role allows: the Owner sees orders, money, the catalogue and stock; Orders Staff see the order work; Catalogue Staff see the catalogue; Inventory Staff see stock and stock counts.

**A yellow "Test database (staging)" bar** at the top of every page means this Admin is connected to the test database. Orders, customers and money figures there are test data, not your shop's real sales.

**After you save something**, a small green message appears at the bottom of the screen (for example *"Order packed."*). It means the change really was saved.

**If something goes wrong**, a red message explains what to do. Nothing you typed is lost — fix it and try again.

---

## 3. Your daily routine

Start every day on the **Dashboard**.

![The dashboard](images/dashboard.png)

The dashboard starts with your figures, then what needs you, most urgent first:

```
┌──────────────────────────────────────────────┐
│  ORDERS AND MONEY   Today · 7 days · 30 days │  ← orders placed, money received by you,
│  4 figures, then orders and money per day    │     COD with couriers, refunds paid
├────────────────────────────┬─────────────────┤
│  NEEDS ATTENTION           │ MONEY NOT YET   │  ← each line says why, and has a button
│  ORDERS IN PROGRESS        │ WITH YOU        │     that takes you there
│  LATEST ORDERS             │ CATALOGUE       │
│                            │ STOCK           │
├────────────────────────────┴─────────────────┤
│  STOCK AVAILABILITY                          │
└──────────────────────────────────────────────┘
```

**Orders and money** covers the days you choose (the last 7 days unless you pick Today or 30 days). Each figure says what it is:

- **Orders placed**: how many orders were placed, with their total value. This is not money received: an order can still be cancelled or returned.
- **Money received by you**: cash-on-delivery money the courier settled to you, plus advance payments (bKash, Nagad, bank) you verified. COD the courier has collected but not yet paid you is not counted here.
- **COD collected by couriers**: what couriers collected from customers in those days. It becomes yours once they settle it.
- **Refunds paid**: return refunds and advance refunds you recorded.

There is no profit figure: the system does not record what your stock cost you. The charts below show orders and money received day by day; **Show as a table** lists the same figures.

**Money not yet with you** shows, as of now, what couriers still hold, the COD still to collect, the COD expected on confirmed orders not yet sent, and advance refunds you owe. **Records agree** means the payment records and the orders' totals match.

Under **Needs attention**, each line tells you what happened, why it matters, the oldest orders, and has a button to the right list (for example **Verify orders**). Urgent lines (late orders, cancellation requests, a zone without a charge) have a dark button; the others an outlined one. If nothing is listed, nothing needs you right now. A delivery zone without a charge, returned items waiting for inspection and unfinished stock counts also appear here.

**Orders in progress** shows how many orders are in each step of the day's work; press a step to open that list. **Latest orders** shows the six newest orders.

The figures are read again every 5 minutes while the page is open; **Refresh** at the top reads them at once.

Under **Stock availability**, **At most 3 / 5 / 10 available** show the items running low in one press; any other number can be typed in the box. This is only a view: the system sets no low-stock level.

A simple daily rhythm:

1. **Call** customers in *Orders to verify* and confirm their orders.
2. **Pack** the orders in *To pack*.
3. **Dispatch** the packed parcels with the courier.
4. **Record** deliveries and COD money as the courier reports them.
5. Glance at **Stock availability** at the bottom — it lists items that have run out.

The buttons at the top (**Add product**, **New order**) and the shortcuts below the order counts (**Picking list**, **Reports and COD reconciliation**, **Stock counts**) take you straight to common work. Press **Refresh** at any time to see the latest numbers.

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

The list updates as you type. While a phone number is only partly typed, a grey note says to keep typing: a phone number is found once all 11 digits are in. The chips under the search box (**To verify**, **To pack**, **To dispatch** …) show one group at a time, with a count on each.

On a computer each row shows the order number (with how it came in and when), the customer, the total, a **Status** column and the next step. The Status column lists the order's separate states one under the other — the order, its packing and delivery, the payment (for example **COD to collect**) and any return — so you see them all without scrolling sideways.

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

Open an order by its number. On a computer the page has two columns: the work on the left, the customer on the right. On a phone everything is in one column, with the customer right after the next step.

| Card | What it shows |
|---|---|
| **Status** | A progress strip (Verified, Packed, Dispatched, Delivered or Returned to sender, Closed) with the next step marked, then the four separate statuses: order, fulfilment (packing and delivery), payment and return. They are never merged into one. Cancelled and expired orders show no strip. |
| **Next step** | The steps possible now, as buttons. **Cancel order** and **Mark returned to sender** sit apart, under *If the order cannot go ahead*. |
| **Customer and delivery** | Name, phone, address and delivery zone. **Call** opens your phone's dialler; **Copy** puts the phone or address on your clipboard (for the courier's form or WhatsApp). The print button makes the packing and shipping document. |
| **Items** | What was ordered, at the price it was ordered at, and the expected COD. On a phone each item is a small card with the same figures. |
| **Cash on delivery** | The money for this order (see section 7). **Record a payment** opens the form; it opens by itself when a delivered order has nothing collected yet. |
| **Returns and exchanges** | Open requests and their next step. **Record a return or exchange** opens the form while the return window is open. |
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

![New product form](images/new-product.png)

1. Go to **Products → Add product**.
2. Type the **name** first. There are two tabs:
   - **English** — name and description in English
   - **Bangla** — নাম ও বিবরণ বাংলায়
3. The **web address** of the product is made automatically from the name. You can change it under **Web address (advanced)**, but usually you don't need to.
4. Press **Create draft**.

A new product is a **draft** — customers can't see it yet.

### Finishing the product

The product's page starts with an **overview**: the first photo, whether customers can see the product, its price, how many variants it has, the units on hand and available, its category, and **the one thing to do next**, with a button that goes straight there (for example *Next: add a product photo* with **Add photos**). The row of buttons under it jumps to each part of the page.

On a computer the page has two columns: the work on the left, and **Publishing** on the right, beside it. On a phone Publishing comes after the rest.

| Part | What to do |
|---|---|
| **Photos** | The photos as customers will see them, the first marked **Main**. **Manage photos** opens the photos page (see below). |
| **Variants and stock** | Each size/colour is a *variant* with its own code (SKU) and price. **Add a variant** asks for the size, colour and price first, then the SKU; **Suggest a code from the size and colour** fills the SKU in for you (you can change it; it must be unique and cannot be changed later). Write a colour name in **Colour** (for example *Navy*) and the price only in **Price**: a colour that looks like a price is refused. Click a SKU to receive or adjust its stock. **Edit** opens a variant's own page, where you change its size, colour or price, and where **Deactivate this variant** waits behind its own button (it cannot be undone here). |
| **Size chart** | Measurements in centimetres for each size. **Edit size chart** shows only the measurements in use; tick another (for example *Sleeve*) to add its column, or untick one to remove it when you save. |
| **Details** | Description, fabric, care instructions, size guidance, category — change them with **Edit details** at the top. If you type something and try to leave without saving, you are asked first. If the category you need does not exist yet, press **New category** beside the category list: it is created and chosen without leaving the page, and what you typed stays. |
| **Publishing** | Three steps: complete the information, mark it reviewed, publish. A finished step shows a tick. The checklist lists only what is still missing, each with a **Fix** link to where it is done; what is done folds into one **N done** line you can open. |

**Archive this product** is under Publishing, behind its own button, because it cannot be undone here.

**The photos page** shows the photos in the order customers see them, the first one marked **Main photo**. Under each photo: **Show photo N first**, **Move photo N up** and **Move photo N down** change the order with one press. **Edit photo N** opens its English and Bangla descriptions, **Replace** and **Remove**. Add photos one at a time with **Add a photo** beside the grid.

> **Fabric:** only write what you can prove (the care label or the supplier's paper). Avoid words like "organic" or "100% safe" without proof. Tick the confirmation box once it's correct.

### Is it ready?

The **Catalogue checklist** page shows, for all drafts, what's still missing (names, photos, measurements…). Press **N drafts** on a line to see those products; a line every draft already has shows **All set**. Archived products are left out of these lists (choose the *Archived* status on the product list to see them).

On the product list, each draft shows either **Information complete** or **N missing**.

### Publishing

Follow the three steps in the product's **Publishing** card:

1. Complete what the checklist asks for.
2. Press **Mark the current content as reviewed**.
3. Press **Publish to the shop**. Until it is possible, the card lists exactly what is still needed.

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

Once in a while, do a **Stock count** (menu: Daily work → Stock counts). Print the count sheet, count the items, type the numbers, review the differences, and apply. Every difference is saved with a reason.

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
- **Money recorded** — what the courier collected, what was settled to you and what you refunded, by the date you entered each payment.

**What these words mean**, under the figures, explains each money word in one line.

The report has three tabs:

| Tab | What it tells you |
|---|---|
| **Orders & performance** | How many orders, by source and status |
| **COD & reconciliation** | Money collected, settled and still with the courier, plus every order with COD still open |
| **Inventory & costs** | Stock received and sent, return and RTO costs |

> "Order value" is the total of orders placed — **not profit**. Cancelled and unverified orders are included.

If the reconciliation check ever turns red, the payment records don't match — don't rely on the COD numbers until it's fixed.

**Printing:** press **Printable reconciliation** for an A4 copy.

**Exports:** **Exports** gives you Excel, CSV or JSON files of orders, products or stock. In the dataset list, the ones marked *contains customer contact details* hold names, phone numbers and addresses: keep those files private and delete them when done. **Show all datasets** explains what each one holds.

On the **Orders & performance** tab, the bar shows orders by status; **Show the detail tables** opens the counts by source and by each status.

On a phone the tabs are called **Orders**, **COD** and **Inventory**, and each order with COD still open is a small card with all six amounts (total, to collect, collected, held by the courier, settled, kept by the courier).

---

## 10. Shop settings

Do these once, from **Settings → Store setup** (it shows a checklist):

| Setting | Why |
|---|---|
| **Store settings** | Your shop's name, short description, contact details, social links and logo |
| **Delivery charges** | The charge for Dhaka City and Outside Dhaka. Orders can't be taken without them |
| **Categories** | e.g. Rompers, Sets, Accessories |
| **Policies** | Your delivery, return and privacy policies, in English and Bangla. The page starts with all four policies and their state; choose one to write, review or publish it |
| **Publication requirements** | What every product must have before customers can see it |
| **Account security** | Recovery codes |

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

---

## 11. What your customers see

- They browse the shop in **English or Bangla**.
- They can sort the list (newest, or price low to high / high to low) and filter it under **Filter & sort**.
- They choose size and colour, add to bag, and order with **Cash on Delivery** (or pay in advance by a method you turned on, [section 15](#15-advance-payments-bkash-nagad-and-bank-transfer)). Until a size or colour is chosen the button says which one is missing; a sold-out choice says **Sold out**. The size guide marks the chosen size and can show inches (worked out from your centimetres). No account is needed, but they can make one (with email or Google) if they like.
- The delivery area they pick in the bag is already chosen at checkout, so the total they saw is the total they get (it is priced again by the server).
- They get a **tracking link** to follow their order and, while it's still waiting for your call, to cancel it.

> Until you officially launch, the shop is closed to the public. You can see it safely through **Storefront preview** or **Shop acceptance**.

The pages under **Launch and setup** help you get ready:

- **Launch readiness** starts with how many things keep public checkout closed, each with its next step. Every section shows a count of its checks by status (for example *2 incomplete, 3 ready*) before the details.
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
| A staff member sees "This page could not be shown" | Their role does not include that page. Change their role if they need it |
| A customer says they paid | Open **Payments to verify**, check your account, then verify or reject |
| "This transaction reference is already verified" | That transfer already counts on an order. Check the statement: one transfer counts once |
| The page looks out of date | Press **Refresh** (Dashboard, Reports) or reload the page |

---

## 14. Staff and access

You can give other people their own Admin accounts. Each person signs in with **their own email and password**; you never share yours, and you never see theirs.

**Choose a role.** A role decides what someone can see and change. The page **Settings → Staff & access** explains each one under *What each role can do*:

| Role | Can | Cannot |
|---|---|---|
| **Owner** (you) | Everything | — |
| **Store Manager** | Products and photos, product reviews, stock (receiving, counts, adjustments), everyday orders, dashboard and reports | Money, refunds, return decisions, publishing, settings, payment methods, staff, exports |
| **Orders Staff** | See orders and the customer details needed to deliver them; create assisted orders; confirm, pack, dispatch, record delivery; cancel unpaid orders; record return requests; send tracking links | Mark money received, verify payments, refunds; change products, prices or stock; settings; staff |
| **Catalogue Staff** | Create and edit draft products, photos, categories, size charts and variants; check readiness | Review or publish products; see orders; stock changes; settings |
| **Inventory Staff** | Look up products and stock, receive stock, start stock counts and enter what they counted | Apply a count or adjust stock (a Manager or you do that); orders; settings |

The menu only shows each person the pages they may use. If they type the address of another page, they see *This page could not be shown*: the check happens on the server, not just in the menu.

**Invite someone**

1. Open **Settings → Staff & access**.
2. Under **Invite someone**, type their email and choose a role, then press **Send invitation**.
3. If email is set up, they receive a link by email. If not, the page shows the link **once**: copy it and send it to them privately (for example in WhatsApp). The link works **once, for 72 hours**.
4. They open the link, type their name and choose a password (at least 15 characters), then sign in at **/admin** like you.

Sending a new invitation to the same address stops the old link. You can **Revoke** an unused link under *Invitations and links*.

**Change someone's access.** Under *People with access*, open **Manage …'s access**:

- **Change role** — takes effect on their next page.
- **Disable access** — signs them out everywhere at once; they cannot sign in until you **Re-enable access**. Use this the day someone leaves.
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
