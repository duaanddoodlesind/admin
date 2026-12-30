# Dua and Doodles — Admin Panel

Companion administrative dashboard for the **Dua and Doodles** e-commerce platform, built with pure **HTML5, CSS3, and Vanilla JavaScript (ES modules)** — zero frameworks.

This application stays strictly separate from the customer storefront repository while sharing the exact same Firebase project (`dua-and-doodles`), Cloud Firestore collections, Cloudinary account, and EmailJS templates.

---

## Security & Authentication

- **Google Sign-In ONLY** — no email/password login, no anonymous access, no public registration, no client-editable admin roles.
- **Strict Admin Allowlist:** Only verified Google account **`duaanddoodles.ind@gmail.com`** is permitted. Any other Google account is immediately signed out and redirected to the access-denied screen.
- **Server-Side Enforcement:** `firestore.rules` enforces `request.auth.token.email_verified == true && request.auth.token.email == 'duaanddoodles.ind@gmail.com'` across every administrative read and write.
- **Zero Application Browser Storage:** No `localStorage`, `sessionStorage`, custom cookies, or custom IndexedDB used anywhere.

---

## Modules Included

| Page | Purpose |
| --- | --- |
| `index.html` | Google Sign-In gate (strict allowlist enforcement) |
| `dashboard.html` | Live Firestore KPIs, verified-only revenue (excludes unverified Pending orders), recent orders, activity feed |
| `orders.html` | Search/filter orders, immutable historical snapshots, **separate** manual payment verification & order confirmation, status progression (`Pending → Confirmed → Shipped → Delivered`), mandatory reason for Cancel/Reject, optional manual courier/tracking note, EmailJS confirmation email & retry |
| `products.html` | Search, category/publish filters, publish/unpublish toggle, delete (without altering historical orders) |
| `product-editor.html` | Create/edit products (max 5 images, fixed 5 categories, flags, **no stock/inventory fields**), full **replacement variant** manager (1–5 images, replacement price & descriptions) |
| `collections.html` | Dynamic seasonal/special collections CRUD, cover upload, product assignment picker |
| `banners.html` | Unlimited flexible hero banners (desktop + optional mobile image, overlay copy, link, sort order, active toggle) |
| `highlights.html` | Instagram-style highlights (1 cover image) and unlimited story slides manager with reordering & captions |
| `reviews.html` | Moderation queue (Pending / Approved / Rejected), photo lightbox, approve/reject without altering customer rating or text |
| `customers.html` | Read-only customer directory with saved addresses and linked order history |
| `settings.html` | Centralized `settings/public` editor: fixed UPI ID (setup-required warning when blank — never invented!), payee name, shipping charge (default ₹100), WhatsApp/contact/socials, announcement bar, brand intro, policies |

---

## Configuration & Deployment

### 1. Firebase (`dua-and-doodles`)
1. Credentials are already configured in `js/config.js` and `js/firebase.js`.
2. In **Firebase Console → Authentication → Sign-in method**, confirm **Google** is enabled.
3. In **Firebase Console → Authentication → Settings → Authorized domains**, add both `localhost` (for local testing) and your deployed Admin Panel host (e.g., `your-admin.github.io` or custom subdomain).
4. Deploy the shared rules and indexes (identical to the Customer Website):
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
   > **Important:** Do NOT edit or weaken `firestore.rules` to allow customer writes to `products`, `settings/public`, `orders` updates, or `reviews` moderation. Note also that client-side Firestore order creation rules check individual item prices and shipping charge, **but cannot sum an arbitrary number of subcollection items atomically** — always verify the exact received UPI amount in your bank/UPI app before clicking **Mark Payment Verified**.

### 2. Cloudinary
- Cloud Name: `dyt6fwvw0`
- Endpoint: `https://api.cloudinary.com/v1_1/dyt6fwvw0/image/upload`
- Unsigned Preset: `Wb_mobile_products`
- **Limitation:** Because this uses an unsigned upload preset without a backend signing endpoint, removing an image in the Admin Panel deletes its Firestore reference only. Delete unused physical files manually inside the Cloudinary dashboard (or via a signed server endpoint).

### 3. EmailJS
- Service ID: `service_t4fqk3k`
- Customer Order Confirmation Template (Admin Panel): `template_wgrpxwf`
- Admin New Order Alert Template (Customer Website): `template_fvayvfv`
- Public Key: `eGYLReEf8nP5k2z7w`
- **Confirmation email lifecycle:** Sent **only** after the admin verifies UPI payment AND explicitly confirms the order. Duplicate sends are guarded both by Firestore (`confirmationEmailStatus === "sent"`) and in-memory locking, with a manual retry button if sending fails.
- **Verify template variable names** inside EmailJS (`to_email`, `customer_email`, `email`, `customer_name`, `to_name`, `order_id`, `order_date`, `date`, `items`, `subtotal`, `shipping_charge`, `shipping`, `total_amount`, `total`, `address`, `customer_mobile`, `status`, `payment_status`).
- Configure **allowed origins** and rate limits in your EmailJS dashboard.

### 4. First-Time Admin Login
1. Serve locally or open your deployed HTTPS URL:
   ```bash
   cd admin-panel
   python3 -m http.server 8091
   ```
2. Sign in with Google using **`duaanddoodles.ind@gmail.com`**.
3. Open **Website Settings** and enter your real fixed **UPI ID**, **WhatsApp number** (with country code, e.g. `919876543210`), and confirm **Shipping Charge** (`100`).

### 5. Deploying Separately (GitHub Pages)
Push the contents of `admin-panel/` to its **own** GitHub repository (separate from the customer website), enable **GitHub Pages** on the main branch root (`/`), and add that domain to **Firebase Authorized Domains** and **EmailJS Allowed Origins**.

---

## Quality Assurance Notes
- **Verified locally:** Syntax checks across all JS modules, zero `localStorage`/`sessionStorage`/`cookie` usage, all HTML links/assets/imports resolved, no stock/inventory fields or payment gateways, desktop/tablet/mobile/320px responsive QA & visual verification.
- **Requires live console & real-device testing:** Live Google Sign-In with `duaanddoodles.ind@gmail.com` and rejection test with a second Google account, deploying and emulator/production-testing `firestore.rules`, real Cloudinary uploads, real EmailJS confirmation email delivery (`template_wgrpxwf`), and verifying real UPI payments outside the app before confirming orders.
