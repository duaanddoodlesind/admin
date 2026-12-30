/**
 * Complete Order Management controller (`orders.html`).
 * - Strictly separates Payment Verification from Order Confirmation.
 * - Uses immutable historical order snapshots under `orders/{orderId}/items`.
 * - Reject/Cancel ALWAYS requires a written reason.
 * - Sends EmailJS Customer Order Confirmation (`template_wgrpxwf`) ONLY after
 *   payment verification AND order confirmation, with duplicate protection & retry.
 */
import {
  db,
  collection,
  doc,
  getDocs,
  updateDoc,
  serverTimestamp,
  arrayUnion,
} from "../firebase.js";
import {
  esc,
  formatMoney,
  formatDateTime,
  formatAddressText,
  getParam,
  debounce,
  orderBadgeClass,
  paymentLabel,
  isPaymentVerified,
  friendlyFirestoreError,
  showToast,
  optimizeImageUrl,
} from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell, openModalEl, closeModalEl, confirmAction, refreshNavBadges } from "../components/shell.js";
import { sendCustomerConfirmationEmail } from "../services/email.js";

async function initOrders() {
  const { user, contentEl } = await bootAdminShell({ title: "Orders" });

  let orders = [];
  let filter = getParam("filter") || "all";
  let search = "";

  const loadOrders = async () => {
    const snap = await getDocs(collection(db, "orders"));
    orders = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  };

  const renderShell = () => {
    const tabs = [
      ["all", "All"],
      ["pending_verification", "Pending Verification"],
      ["Pending", "Pending"],
      ["Confirmed", "Confirmed"],
      ["Shipped", "Shipped"],
      ["Delivered", "Delivered"],
      ["cancelled", "Cancelled / Rejected"],
    ];

    contentEl.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Orders</h1>
          <p>Manually verify UPI transactions, confirm orders, and update fulfillment status.</p>
        </div>
        <div class="page-header-actions">
          <button type="button" class="btn btn-sm" id="refresh-orders-btn">${ICONS.refresh}<span>Refresh</span></button>
        </div>
      </div>

      <div class="card form-stack">
        <div class="filter-tabs" id="order-tabs">
          ${tabs
            .map(
              ([val, label]) =>
                `<button type="button" class="tab-btn ${filter === val ? "is-active" : ""}" data-tab="${val}">${esc(label)}</button>`
            )
            .join("")}
        </div>
        <div class="toolbar">
          <div class="toolbar-search">
            <label for="orders-search" class="sr-only">Search orders</label>
            <input id="orders-search" class="input" type="search" placeholder="Search by Order ID, customer name, email, or mobile…" value="${esc(search)}">
          </div>
        </div>
        <div id="orders-table-mount"></div>
      </div>

      <!-- Order Detail Modal -->
      <div class="modal-overlay" id="order-detail-modal" role="dialog" aria-modal="true" aria-labelledby="od-modal-title" hidden>
        <div class="modal-dialog modal-dialog--wide">
          <div class="modal-head">
            <h2 id="od-modal-title">Order Details</h2>
            <button type="button" class="icon-btn" id="od-close-btn" aria-label="Close">${ICONS.close}</button>
          </div>
          <div class="modal-body" id="od-modal-body"></div>
          <div class="modal-foot" id="od-modal-foot">
            <button type="button" class="btn btn-sm" id="od-done-btn">Close</button>
          </div>
        </div>
      </div>
    `;

    const modal = contentEl.querySelector("#order-detail-modal");
    contentEl.querySelector("#od-close-btn").onclick = () => closeModalEl(modal);
    contentEl.querySelector("#od-done-btn").onclick = () => closeModalEl(modal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModalEl(modal);
    });

    contentEl.querySelector("#refresh-orders-btn").onclick = async () => {
      await loadOrders();
      refreshNavBadges();
      drawTable();
      showToast("Orders refreshed");
    };

    contentEl.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.onclick = () => {
        filter = btn.dataset.tab;
        contentEl.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("is-active", b === btn));
        drawTable();
      };
    });

    contentEl.querySelector("#orders-search").addEventListener(
      "input",
      debounce((e) => {
        search = e.target.value.trim().toLowerCase();
        drawTable();
      }, 150)
    );
  };

  const drawTable = () => {
    const mount = contentEl.querySelector("#orders-table-mount");
    const list = orders.filter((o) => {
      const s = String(o.status || "Pending");
      const sLow = s.toLowerCase();
      if (filter === "pending_verification" && (isPaymentVerified(o) || sLow.includes("cancel") || sLow.includes("reject"))) return false;
      else if (filter === "cancelled" && !sLow.includes("cancel") && !sLow.includes("reject")) return false;
      else if (!["all", "pending_verification", "cancelled"].includes(filter) && s !== filter) return false;

      if (search) {
        const hay = `${o.id} ${o.customerName || ""} ${o.email || ""} ${o.mobile || ""} ${o.itemsSummary || ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (!list.length) {
      mount.innerHTML = `<div class="empty-state">${ICONS.orders}<h3>No matching orders</h3><p>Try switching the filter or clearing your search.</p></div>`;
      return;
    }

    mount.innerHTML = `<div class="table-wrap">
      <table class="data-table data-table--responsive">
        <thead>
          <tr>
            <th>Order ID</th>
            <th>Date</th>
            <th>Customer</th>
            <th>Total</th>
            <th>Payment</th>
            <th>Order Status</th>
            <th style="text-align:right">Action</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map(
              (o) => `<tr>
                <td data-label="Order ID"><span class="mono" style="font-weight:700">${esc(o.id.slice(0, 12))}</span></td>
                <td data-label="Date" class="text-xs muted">${esc(formatDateTime(o.createdAt))}</td>
                <td data-label="Customer">
                  <div style="font-weight:700">${esc(o.customerName || "—")}</div>
                  <div class="text-xs muted">${esc(o.mobile || o.email || "")}</div>
                </td>
                <td data-label="Total"><strong>${formatMoney(o.total)}</strong></td>
                <td data-label="Payment"><span class="badge ${orderBadgeClass(o.paymentStatus)}">${esc(paymentLabel(o.paymentStatus))}</span></td>
                <td data-label="Status"><span class="badge ${orderBadgeClass(o.status)}">${esc(o.status || "Pending")}</span></td>
                <td data-no-label>
                  <div class="table-actions">
                    <button type="button" class="btn btn-sm" data-open-order="${esc(o.id)}">Manage</button>
                  </div>
                </td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>`;

    mount.querySelectorAll("[data-open-order]").forEach((btn) => {
      btn.onclick = () => openOrderModal(btn.dataset.openOrder);
    });
  };

  const openOrderModal = async (orderId) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    const modal = contentEl.querySelector("#order-detail-modal");
    const body = contentEl.querySelector("#od-modal-body");
    contentEl.querySelector("#od-modal-title").textContent = `Order #${order.id}`;
    body.innerHTML = `<div class="gate-loading" style="min-height:140px"><div class="spinner"></div><span>Loading order items…</span></div>`;
    openModalEl(modal);

    let items = [];
    try {
      const iSnap = await getDocs(collection(db, "orders", order.id, "items"));
      items = iSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      console.error("[order items]", err);
    }

    const renderBody = () => {
      const verified = isPaymentVerified(order);
      const status = String(order.status || "Pending");
      const statusLow = status.toLowerCase();
      const closed = statusLow.includes("cancel") || statusLow.includes("reject");
      const emailStatus = order.confirmationEmailStatus || "not_sent";

      body.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between">
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            <span class="badge ${orderBadgeClass(status)}">Order: ${esc(status)}</span>
            <span class="badge ${orderBadgeClass(order.paymentStatus)}">Payment: ${esc(paymentLabel(order.paymentStatus))}</span>
            <span class="badge ${emailStatus === "sent" ? "badge--success" : emailStatus === "failed" ? "badge--danger" : ""}">Email: ${esc(emailStatus === "sent" ? "Confirmation Sent" : emailStatus === "failed" ? "Failed" : "Not Sent")}</span>
          </div>
          <span class="text-xs muted">${esc(formatDateTime(order.createdAt))}</span>
        </div>

        ${
          closed
            ? `<div class="notice notice--danger">${ICONS.warning}<div><strong>${esc(status)}:</strong> ${esc(order.rejectionReason || order.cancellationReason || "No reason recorded.")}</div></div>`
            : ""
        }

        <div class="grid-2">
          <div class="card" style="padding:12px 14px">
            <h3 class="text-sm" style="margin-bottom:6px">Customer &amp; Delivery</h3>
            <p class="text-sm" style="color:var(--ink-secondary);line-height:1.55">
              <strong>${esc(order.customerName || "—")}</strong><br>
              ${esc(order.email || "—")}<br>
              Mobile: ${esc(order.mobile || "—")}<br>
              ${esc(formatAddressText(order.address))}
            </p>
          </div>
          <div class="card" style="padding:12px 14px">
            <h3 class="text-sm" style="margin-bottom:6px">Payment Snapshot</h3>
            <p class="text-sm" style="color:var(--ink-secondary);line-height:1.55">
              Subtotal: <strong>${formatMoney(order.subtotal)}</strong><br>
              Shipping: <strong>${formatMoney(order.shipping ?? order.shippingCharge ?? 0)}</strong><br>
              Total Payable: <strong>${formatMoney(order.total)}</strong><br>
              UPI ID Snapshot: <span class="mono">${esc(order.upiIdSnapshot || "—")}</span>
            </p>
            ${order.paymentNote ? `<div class="text-xs muted" style="margin-top:6px">Verification note: ${esc(order.paymentNote)}</div>` : ""}
          </div>
        </div>

        <div>
          <h3 class="text-sm" style="margin-bottom:8px">Historical Item Snapshots</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Item</th><th>Qty</th><th>Unit Price</th><th>Line Total</th></tr></thead>
              <tbody>
                ${items
                  .map((i) => {
                    const qty = Number(i.quantity ?? i.qty ?? 1);
                    const line = Number(i.lineTotal ?? Number(i.price || 0) * qty);
                    return `<tr>
                      <td>
                        <div class="table-product-cell">
                          <img class="table-thumb" src="${esc(optimizeImageUrl(i.imageUrl || i.image, 120))}" alt="">
                          <div>
                            <div style="font-weight:700">${esc(i.name)}</div>
                            ${i.variantName ? `<div class="text-xs muted">Variant: ${esc(i.variantName)}</div>` : ""}
                          </div>
                        </div>
                      </td>
                      <td>${qty}</td>
                      <td>${formatMoney(i.price)}</td>
                      <td><strong>${formatMoney(line)}</strong></td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>

        ${
          !closed
            ? `<div class="card" style="background:var(--bg-app);display:grid;gap:12px">
                <h3 class="text-sm">Payment Verification &amp; Fulfillment</h3>
                <div class="notice notice--warn text-xs">
                  ${ICONS.info}
                  <span>Customers send UPI screenshots on WhatsApp — not through this website. Always check your bank/UPI app independently before clicking <strong>Mark Payment Verified</strong>.</span>
                </div>

                <div class="field">
                  <label for="od-pay-note">Bank / UTR verification note (optional)</label>
                  <input id="od-pay-note" class="input" placeholder="e.g. UTR 4321… verified in HDFC app" value="${esc(order.paymentNote || "")}" ${verified ? "readonly" : ""}>
                </div>

                <div style="display:flex;flex-wrap:wrap;gap:8px">
                  ${
                    !verified
                      ? `<button type="button" class="btn btn-success btn-sm" id="btn-verify-pay">${ICONS.check}<span>1. Mark Payment Verified</span></button>`
                      : `<span class="badge badge--success" style="padding:6px 12px">${ICONS.check} Payment Verified</span>`
                  }
                  ${
                    verified && status === "Pending"
                      ? `<button type="button" class="btn btn-primary btn-sm" id="btn-confirm-order">2. Confirm Order &amp; Send Email</button>`
                      : ""
                  }
                  ${
                    status === "Confirmed"
                      ? `<button type="button" class="btn btn-primary btn-sm" id="btn-ship-order">${ICONS.truck}<span>Mark Shipped</span></button>`
                      : ""
                  }
                  ${
                    status === "Shipped"
                      ? `<button type="button" class="btn btn-success btn-sm" id="btn-deliver-order">${ICONS.check}<span>Mark Delivered</span></button>`
                      : ""
                  }
                  ${
                    verified && emailStatus !== "sent" && status !== "Pending"
                      ? `<button type="button" class="btn btn-sm" id="btn-retry-email">${ICONS.mail}<span>${emailStatus === "failed" ? "Retry Confirmation Email" : "Send Confirmation Email"}</span></button>`
                      : ""
                  }
                  ${
                    status !== "Delivered"
                      ? `<button type="button" class="btn btn-danger btn-sm" id="btn-reject-order">Reject / Cancel Order</button>`
                      : ""
                  }
                </div>

                ${order.confirmationEmailError ? `<div class="field-error">Last email error: ${esc(order.confirmationEmailError)}</div>` : ""}

                <div style="padding-top:10px;border-top:1px solid var(--border);display:grid;gap:8px">
                  <div class="text-xs" style="font-weight:800;color:var(--ink-muted);text-transform:uppercase">Optional Manual Shipping Note (No Courier API)</div>
                  <div class="form-grid-3">
                    <input id="od-courier" class="input" placeholder="Courier name" value="${esc(order.courierName || "")}">
                    <input id="od-tracking" class="input" placeholder="Tracking number" value="${esc(order.trackingNumber || "")}">
                    <button type="button" class="btn btn-sm" id="btn-save-tracking">Save Note</button>
                  </div>
                </div>
              </div>`
            : ""
        }

        ${
          Array.isArray(order.statusHistory) && order.statusHistory.length
            ? `<div>
                <h3 class="text-sm" style="margin-bottom:8px">Status History</h3>
                <div class="timeline">
                  ${order.statusHistory
                    .slice()
                    .reverse()
                    .map(
                      (h) => `<div class="timeline-item">
                        <strong>${esc(h.status || "")}${h.paymentStatus ? ` · ${esc(paymentLabel(h.paymentStatus))}` : ""}</strong>
                        ${h.note ? ` — ${esc(h.note)}` : ""}
                        <div class="muted">${esc(h.at || "")} ${h.by ? `by ${esc(h.by)}` : ""}</div>
                      </div>`
                    )
                    .join("")}
                </div>
              </div>`
            : ""
        }
      `;

      const pushHistory = (entry) => ({
        ...entry,
        at: new Date().toLocaleString("en-IN"),
        by: user.email,
      });

      const saveOrderPatch = async (patch, historyEntry = null) => {
        const ref = doc(db, "orders", order.id);
        const updatePayload = { ...patch, updatedAt: serverTimestamp() };
        if (historyEntry) updatePayload.statusHistory = arrayUnion(pushHistory(historyEntry));
        await updateDoc(ref, updatePayload);
        Object.assign(order, patch);
        if (historyEntry) {
          order.statusHistory = [...(order.statusHistory || []), pushHistory(historyEntry)];
        }
        drawTable();
        refreshNavBadges();
        renderBody();
      };

      body.querySelector("#btn-verify-pay")?.addEventListener("click", async () => {
        const note = body.querySelector("#od-pay-note").value.trim();
        const ok = await confirmAction({
          title: "Confirm Manual Payment Verification",
          message: `Have you independently confirmed receipt of ${formatMoney(order.total)} for Order #${order.id} in your bank/UPI app?`,
          confirmText: "Yes, Payment Received",
        });
        if (!ok.ok) return;
        try {
          await saveOrderPatch(
            {
              paymentStatus: "verified",
              paymentVerifiedAt: serverTimestamp(),
              paymentVerifiedBy: user.email,
              paymentNote: note,
            },
            { status: order.status || "Pending", paymentStatus: "verified", note: note || "Payment verified manually" }
          );
          showToast("Payment marked as verified", "success");
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      });

      const triggerConfirmationEmail = async ({ forceRetry = false } = {}) => {
        const res = await sendCustomerConfirmationEmail(order, items, { forceRetry });
        const attempts = Number(order.confirmationEmailAttempts || 0) + (res.duplicate ? 0 : 1);
        if (res.ok) {
          await saveOrderPatch({
            confirmationEmailStatus: "sent",
            confirmationEmailSentAt: serverTimestamp(),
            confirmationEmailError: "",
            confirmationEmailAttempts: attempts,
          });
          showToast("Confirmation email sent to customer", "success");
        } else if (!res.duplicate) {
          await saveOrderPatch({
            confirmationEmailStatus: "failed",
            confirmationEmailError: String(res.error || "Unknown error"),
            confirmationEmailAttempts: attempts,
          });
          showToast(`Email failed: ${res.error}`, "error");
        } else {
          showToast(res.error);
        }
      };

      body.querySelector("#btn-confirm-order")?.addEventListener("click", async () => {
        if (!isPaymentVerified(order)) {
          showToast("Verify payment before confirming the order.", "error");
          return;
        }
        const ok = await confirmAction({
          title: "Confirm Order & Notify Customer",
          message: `Confirm Order #${order.id} and send the confirmation email to ${order.email}?`,
          confirmText: "Confirm Order",
        });
        if (!ok.ok) return;
        try {
          await saveOrderPatch(
            { status: "Confirmed" },
            { status: "Confirmed", paymentStatus: "verified", note: "Order confirmed after payment verification" }
          );
          showToast("Order confirmed", "success");
          await triggerConfirmationEmail();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      });

      body.querySelector("#btn-retry-email")?.addEventListener("click", async () => {
        const ok = await confirmAction({
          title: "Send Confirmation Email",
          message: `Send confirmation email to ${order.email} for Order #${order.id}?`,
          confirmText: "Send Email",
        });
        if (!ok.ok) return;
        await triggerConfirmationEmail({ forceRetry: true });
      });

      body.querySelector("#btn-ship-order")?.addEventListener("click", async () => {
        const ok = await confirmAction({
          title: "Mark Order Shipped",
          message: `Mark Order #${order.id} as Shipped?`,
          confirmText: "Mark Shipped",
        });
        if (!ok.ok) return;
        try {
          await saveOrderPatch(
            { status: "Shipped" },
            { status: "Shipped", paymentStatus: order.paymentStatus, note: body.querySelector("#od-tracking").value.trim() || "Order shipped" }
          );
          showToast("Order marked Shipped", "success");
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      });

      body.querySelector("#btn-deliver-order")?.addEventListener("click", async () => {
        const ok = await confirmAction({
          title: "Mark Order Delivered",
          message: `Mark Order #${order.id} as Delivered? Customers will become eligible to submit product reviews.`,
          confirmText: "Mark Delivered",
        });
        if (!ok.ok) return;
        try {
          await saveOrderPatch(
            { status: "Delivered" },
            { status: "Delivered", paymentStatus: order.paymentStatus, note: "Order delivered" }
          );
          showToast("Order marked Delivered", "success");
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      });

      body.querySelector("#btn-reject-order")?.addEventListener("click", async () => {
        const res = await confirmAction({
          title: "Reject / Cancel Order",
          message: `Provide a required reason for cancelling or rejecting Order #${order.id}. This will be shown to the customer.`,
          confirmText: "Reject / Cancel",
          danger: true,
          requireReason: true,
          reasonLabel: "Cancellation / rejection reason",
        });
        if (!res.ok) return;
        try {
          const nextPay = isPaymentVerified(order) ? order.paymentStatus : "rejected";
          await saveOrderPatch(
            {
              status: "Rejected",
              paymentStatus: nextPay,
              rejectionReason: res.reason,
              cancellationReason: res.reason,
            },
            { status: "Rejected", paymentStatus: nextPay, note: res.reason }
          );
          showToast("Order rejected/cancelled", "success");
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      });

      body.querySelector("#btn-save-tracking")?.addEventListener("click", async () => {
        try {
          await saveOrderPatch({
            courierName: body.querySelector("#od-courier").value.trim(),
            trackingNumber: body.querySelector("#od-tracking").value.trim(),
          });
          showToast("Shipping note saved", "success");
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      });
    };

    renderBody();
  };

  try {
    await loadOrders();
    renderShell();
    drawTable();
    const deepId = getParam("id");
    if (deepId && orders.some((o) => o.id === deepId)) {
      openOrderModal(deepId);
    }
  } catch (err) {
    contentEl.innerHTML = `<div class="notice notice--danger">${ICONS.warning}<span>${esc(friendlyFirestoreError(err))}</span></div>`;
  }
}

initOrders();
