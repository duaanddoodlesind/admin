/**
 * Operational Dashboard controller (`dashboard.html`).
 * All KPIs & revenue come strictly from real Firestore documents.
 * Verified revenue EXCLUDES unverified Pending orders.
 */
import { db, collection, getDocs } from "../firebase.js";
import {
  esc,
  formatMoney,
  formatDateTime,
  orderBadgeClass,
  paymentLabel,
  isPaymentVerified,
  friendlyFirestoreError,
} from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell } from "../components/shell.js";

async function initDashboard() {
  const { contentEl, topbarActionsEl } = await bootAdminShell({ title: "Dashboard" });
  topbarActionsEl.innerHTML = `<a href="product-editor.html" class="btn btn-primary btn-sm">${ICONS.plus}<span>Add Product</span></a>`;

  contentEl.innerHTML = `<div class="kpi-grid">${Array.from({ length: 8 })
    .map(() => `<div class="kpi-card"><div class="skeleton" style="height:12px;width:55%"></div><div class="skeleton" style="height:28px;width:45%"></div></div>`)
    .join("")}</div>`;

  let orders = [];
  let products = [];
  let customers = [];
  let reviews = [];

  try {
    const [oSnap, pSnap, cSnap, rSnap] = await Promise.all([
      getDocs(collection(db, "orders")),
      getDocs(collection(db, "products")),
      getDocs(collection(db, "users")),
      getDocs(collection(db, "reviews")),
    ]);
    orders = oSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    products = pSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    customers = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    reviews = rSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch (err) {
    contentEl.innerHTML = `<div class="notice notice--danger">${ICONS.warning}<span>${esc(friendlyFirestoreError(err))}</span></div>`;
    return;
  }

  const isCancelledOrRejected = (o) => {
    const s = String(o.status || "").toLowerCase();
    return s.includes("cancel") || s.includes("reject");
  };

  const pendingVerification = orders.filter(
    (o) => !isCancelledOrRejected(o) && !isPaymentVerified(o)
  );
  const confirmedOrders = orders.filter((o) => String(o.status || "").toLowerCase() === "confirmed");
  const shippedOrders = orders.filter((o) => String(o.status || "").toLowerCase() === "shipped");
  const deliveredOrders = orders.filter((o) => String(o.status || "").toLowerCase() === "delivered");
  const verifiedRevenue = orders
    .filter((o) => isPaymentVerified(o) && !isCancelledOrRejected(o))
    .reduce((sum, o) => sum + Number(o.total || 0), 0);
  const publishedProducts = products.filter((p) => p.published === true).length;
  const pendingReviews = reviews.filter((r) => String(r.status || "").toLowerCase() === "pending").length;

  // Build recent activity feed from real orders & reviews
  const activity = [
    ...orders.slice(0, 6).map((o) => ({
      time: o.updatedAt?.seconds || o.createdAt?.seconds || 0,
      label: `Order #${o.id.slice(0, 8)} · ${o.customerName || "Customer"} — ${o.status || "Pending"} (${paymentLabel(o.paymentStatus)})`,
      href: `orders.html?id=${encodeURIComponent(o.id)}`,
      dateObj: o.updatedAt || o.createdAt,
    })),
    ...reviews.slice(0, 4).map((r) => ({
      time: r.createdAt?.seconds || 0,
      label: `Review by ${r.customerName || "Customer"} (${r.rating || 5}★) — ${r.status || "pending"}`,
      href: `reviews.html`,
      dateObj: r.createdAt,
    })),
  ]
    .sort((a, b) => b.time - a.time)
    .slice(0, 8);

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Store Overview</h1>
        <p>Live operational summary from Cloud Firestore.</p>
      </div>
      <div class="page-header-actions">
        <a href="orders.html?filter=pending_verification" class="btn btn-sm">Verify Payments (${pendingVerification.length})</a>
        <a href="reviews.html" class="btn btn-sm">Pending Reviews (${pendingReviews})</a>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label"><span>Verified Revenue</span>${ICONS.wallet}</div>
        <div class="kpi-value">${formatMoney(verifiedRevenue)}</div>
        <span class="kpi-hint">Verified payments only</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Total Orders</span>${ICONS.orders}</div>
        <div class="kpi-value">${orders.length}</div>
        <span class="kpi-hint">All time</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Pending Verification</span>${ICONS.clock}</div>
        <div class="kpi-value">${pendingVerification.length}</div>
        <span class="kpi-hint">Awaiting UPI check</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Confirmed</span>${ICONS.check}</div>
        <div class="kpi-value">${confirmedOrders.length}</div>
        <span class="kpi-hint">Ready to pack</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Shipped</span>${ICONS.truck}</div>
        <div class="kpi-value">${shippedOrders.length}</div>
        <span class="kpi-hint">In transit</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Delivered</span>${ICONS.check}</div>
        <div class="kpi-value">${deliveredOrders.length}</div>
        <span class="kpi-hint">Review eligible</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Total Products</span>${ICONS.products}</div>
        <div class="kpi-value">${products.length}</div>
        <span class="kpi-hint">${publishedProducts} published</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Registered Customers</span>${ICONS.customers}</div>
        <div class="kpi-value">${customers.length}</div>
        <span class="kpi-hint">Google accounts</span>
      </div>
    </div>

    <div class="grid-2">
      <section class="card">
        <div class="card-header">
          <h2>Recent Orders</h2>
          <a href="orders.html" class="btn btn-ghost btn-sm">View all</a>
        </div>
        ${
          orders.length
            ? `<div class="table-wrap">
                <table class="data-table data-table--responsive">
                  <thead>
                    <tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    ${orders
                      .slice(0, 6)
                      .map(
                        (o) => `<tr>
                          <td data-label="Order"><a href="orders.html?id=${encodeURIComponent(o.id)}" class="mono" style="font-weight:700;text-decoration:underline">${esc(o.id.slice(0, 10))}</a></td>
                          <td data-label="Customer">${esc(o.customerName || "—")}</td>
                          <td data-label="Total"><strong>${formatMoney(o.total)}</strong></td>
                          <td data-label="Status"><span class="badge ${orderBadgeClass(o.status)}">${esc(o.status || "Pending")}</span></td>
                        </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state">${ICONS.orders}<h3>No orders yet</h3><p>Customer orders placed on the storefront will appear here.</p></div>`
        }
      </section>

      <section class="card">
        <div class="card-header">
          <h2>Recent Activity</h2>
        </div>
        ${
          activity.length
            ? `<div class="timeline">${activity
                .map(
                  (item) => `<div class="timeline-item">
                    <a href="${esc(item.href)}" style="font-weight:700;color:var(--ink)">${esc(item.label)}</a>
                    <div class="muted">${esc(formatDateTime(item.dateObj))}</div>
                  </div>`
                )
                .join("")}</div>`
            : `<div class="empty-state">${ICONS.clock}<h3>No recent activity</h3><p>Order updates and customer reviews will show up here.</p></div>`
        }
      </section>
    </div>
  `;
}

initDashboard();
