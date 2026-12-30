/**
 * Customers read-only directory controller (`customers.html`).
 * Shows registered Google accounts, saved addresses, and linked order history.
 * Intentionally avoids destructive customer deletion to preserve order records.
 */
import { db, collection, getDocs, query, where } from "../firebase.js";
import {
  esc,
  formatDate,
  formatMoney,
  formatAddressText,
  debounce,
  orderBadgeClass,
  friendlyFirestoreError,
} from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell, openModalEl, closeModalEl } from "../components/shell.js";

async function initCustomers() {
  const { contentEl } = await bootAdminShell({ title: "Customers" });

  let customers = [];
  let ordersByUid = new Map();
  let search = "";

  const load = async () => {
    const [uSnap, oSnap] = await Promise.all([
      getDocs(collection(db, "users")),
      getDocs(collection(db, "orders")),
    ]);
    customers = uSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    ordersByUid = new Map();
    oSnap.docs.forEach((d) => {
      const o = { id: d.id, ...d.data() };
      if (!o.uid) return;
      if (!ordersByUid.has(o.uid)) ordersByUid.set(o.uid, []);
      ordersByUid.get(o.uid).push(o);
    });
  };

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Customers</h1>
        <p>Registered customer profiles, saved addresses, and order history (read-only).</p>
      </div>
    </div>

    <div class="card form-stack">
      <div class="toolbar">
        <div class="toolbar-search">
          <input id="cust-search" type="search" class="input" placeholder="Search by name, email, or mobile number…">
        </div>
      </div>
      <div id="cust-mount"></div>
    </div>

    <div class="modal-overlay" id="cust-modal" role="dialog" aria-modal="true" aria-labelledby="cust-m-title" hidden>
      <div class="modal-dialog modal-dialog--wide">
        <div class="modal-head">
          <h2 id="cust-m-title">Customer Profile</h2>
          <button type="button" class="icon-btn" id="cust-m-close" aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="modal-body" id="cust-m-body"></div>
        <div class="modal-foot">
          <button type="button" class="btn btn-sm" id="cust-m-done">Close</button>
        </div>
      </div>
    </div>
  `;

  const modal = contentEl.querySelector("#cust-modal");
  contentEl.querySelector("#cust-m-close").onclick = () => closeModalEl(modal);
  contentEl.querySelector("#cust-m-done").onclick = () => closeModalEl(modal);

  const draw = () => {
    const mount = contentEl.querySelector("#cust-mount");
    const list = customers.filter((c) => {
      if (!search) return true;
      return `${c.fullName || c.name || ""} ${c.email || ""} ${c.mobile || ""}`.toLowerCase().includes(search);
    });

    if (!list.length) {
      mount.innerHTML = `<div class="empty-state">${ICONS.customers}<h3>No customers found</h3><p>Registered Google customer accounts will appear here.</p></div>`;
      return;
    }

    mount.innerHTML = `<div class="table-wrap">
      <table class="data-table data-table--responsive">
        <thead>
          <tr><th>Customer</th><th>Email</th><th>Mobile</th><th>Orders</th><th>Registered</th><th style="text-align:right">Action</th></tr>
        </thead>
        <tbody>
          ${list
            .map((c) => {
              const ordCount = (ordersByUid.get(c.id) || []).length;
              return `<tr>
                <td data-label="Customer"><strong>${esc(c.fullName || c.name || "—")}</strong></td>
                <td data-label="Email">${esc(c.email || "—")}</td>
                <td data-label="Mobile">${esc(c.mobile || "—")}</td>
                <td data-label="Orders">${ordCount}</td>
                <td data-label="Registered" class="text-xs muted">${esc(formatDate(c.createdAt))}</td>
                <td data-no-label><div class="table-actions"><button type="button" class="btn btn-sm" data-view-cust="${esc(c.id)}">View</button></div></td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>`;

    mount.querySelectorAll("[data-view-cust]").forEach((b) => {
      b.onclick = () => openCustomerModal(b.dataset.viewCust);
    });
  };

  const openCustomerModal = async (uid) => {
    const c = customers.find((x) => x.id === uid);
    if (!c) return;
    contentEl.querySelector("#cust-m-title").textContent = c.fullName || c.name || "Customer";
    const body = contentEl.querySelector("#cust-m-body");
    body.innerHTML = `<div class="gate-loading" style="min-height:100px"><div class="spinner"></div></div>`;
    openModalEl(modal);

    let addresses = [];
    try {
      const aSnap = await getDocs(collection(db, "users", uid, "addresses"));
      addresses = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // Handled gracefully if rules restrict
    }

    const userOrders = (ordersByUid.get(uid) || []).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    body.innerHTML = `
      <div class="card" style="background:var(--bg-app)">
        <div class="form-grid-2">
          <div><div class="text-xs muted">Name</div><strong>${esc(c.fullName || c.name || "—")}</strong></div>
          <div><div class="text-xs muted">Email</div><strong>${esc(c.email || "—")}</strong></div>
          <div><div class="text-xs muted">Mobile</div><strong>${esc(c.mobile || "—")}</strong></div>
          <div><div class="text-xs muted">Joined</div><strong>${esc(formatDate(c.createdAt))}</strong></div>
        </div>
      </div>

      <div>
        <h3 class="text-sm" style="margin-bottom:8px">Saved Addresses (${addresses.length})</h3>
        ${
          addresses.length
            ? `<div class="grid-2">${addresses
                .map(
                  (a) => `<div class="card" style="padding:12px">
                    <strong>${esc(a.recipientName || "")} ${a.isPrimary ? `<span class="badge badge--success">Primary</span>` : ""}</strong>
                    <p class="text-xs muted" style="margin-top:4px">${esc(formatAddressText(a))}</p>
                    <p class="text-xs muted">Mobile: ${esc(a.mobile || "—")}</p>
                  </div>`
                )
                .join("")}</div>`
            : `<p class="text-xs muted">No saved addresses.</p>`
        }
      </div>

      <div>
        <h3 class="text-sm" style="margin-bottom:8px">Order History (${userOrders.length})</h3>
        ${
          userOrders.length
            ? `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Order</th><th>Date</th><th>Total</th><th>Status</th></tr></thead>
                <tbody>
                  ${userOrders
                    .map(
                      (o) => `<tr>
                        <td><a href="orders.html?id=${encodeURIComponent(o.id)}" class="mono" style="text-decoration:underline;font-weight:700">${esc(o.id.slice(0, 12))}</a></td>
                        <td class="text-xs muted">${esc(formatDate(o.createdAt))}</td>
                        <td><strong>${formatMoney(o.total)}</strong></td>
                        <td><span class="badge ${orderBadgeClass(o.status)}">${esc(o.status || "Pending")}</span></td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table></div>`
            : `<p class="text-xs muted">No orders placed yet.</p>`
        }
      </div>
    `;
  };

  contentEl.querySelector("#cust-search").addEventListener("input", debounce((e) => { search = e.target.value.trim().toLowerCase(); draw(); }, 150));

  try {
    await load();
    draw();
  } catch (err) {
    contentEl.innerHTML = `<div class="notice notice--danger">${ICONS.warning}<span>${esc(friendlyFirestoreError(err))}</span></div>`;
  }
}

initCustomers();
