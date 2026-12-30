/**
 * EmailJS Customer Order Confirmation service (Admin Panel ONLY).
 * Uses `template_wgrpxwf` on `service_t4fqk3k`.
 *
 * LIFECYCLE RULE:
 * - Send ONLY AFTER the administrator independently verifies UPI payment
 *   AND explicitly confirms the order.
 * - Never send merely because an order was opened or inspected.
 * - Failure never rolls back or corrupts the saved Firestore order.
 */
import { EMAILJS_CONFIG } from "../config.js";
import { formatMoney, formatDate, formatAddressText } from "../utils.js";

const sessionSent = new Set();
let sdkPromise = null;

function loadSdk() {
  if (window.emailjs) return Promise.resolve(window.emailjs);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js";
    s.async = true;
    s.onload = () => {
      if (window.emailjs) {
        window.emailjs.init({ publicKey: EMAILJS_CONFIG.publicKey });
        resolve(window.emailjs);
      } else {
        reject(new Error("EmailJS SDK unavailable."));
      }
    };
    s.onerror = () => reject(new Error("Could not load EmailJS SDK."));
    document.head.appendChild(s);
  });
  return sdkPromise;
}

export async function sendCustomerConfirmationEmail(order, items = [], { forceRetry = false } = {}) {
  const orderId = order?.orderId || order?.id;
  if (!orderId) return { ok: false, error: "Missing order ID." };
  if (!order.email) return { ok: false, error: "Order has no customer email address." };

  if (!forceRetry && (order.confirmationEmailStatus === "sent" || sessionSent.has(orderId))) {
    return { ok: false, duplicate: true, error: "Confirmation email has already been sent for this order." };
  }

  // Record in-flight to prevent rapid double-clicks
  sessionSent.add(orderId);

  try {
    const emailjs = await loadSdk();
    const dateStr = formatDate(order.createdAt || new Date());
    const shippingVal = Number(order.shipping ?? order.shippingCharge ?? 0);

    const itemsText = items.length
      ? items
          .map(
            (i) =>
              `${i.name}${i.variantName ? ` (${i.variantName})` : ""} x ${i.quantity ?? i.qty ?? 1} — ${formatMoney(i.price)}`
          )
          .join("\n")
      : order.itemsSummary || "";

    // Verify exact variable names in your EmailJS template dashboard (`template_wgrpxwf`).
    const params = {
      to_email: order.email,
      customer_email: order.email,
      email: order.email,
      customer_name: order.customerName || "Customer",
      to_name: order.customerName || "Customer",
      order_id: orderId,
      order_date: dateStr,
      date: dateStr,
      items: itemsText,
      subtotal: formatMoney(order.subtotal),
      shipping_charge: formatMoney(shippingVal),
      shipping: formatMoney(shippingVal),
      total_amount: formatMoney(order.total),
      total: formatMoney(order.total),
      address: formatAddressText(order.address),
      customer_mobile: order.mobile || "",
      status: "Confirmed",
      payment_status: "Payment Verified",
    };

    await emailjs.send(
      EMAILJS_CONFIG.serviceId,
      EMAILJS_CONFIG.customerConfirmationTemplateId,
      params
    );
    return { ok: true };
  } catch (err) {
    sessionSent.delete(orderId); // allow explicit retry on real failure
    console.error("[email.sendCustomerConfirmationEmail]", err);
    return {
      ok: false,
      error: err?.text || err?.message || "EmailJS failed to send confirmation email.",
    };
  }
}
