/**
 * Shared Admin Panel utilities — escaping, formatting, Cloudinary URL optimization, toasts.
 * STRICT RULE: Zero localStorage, sessionStorage, custom IndexedDB, or custom cookies.
 */

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      case "'": return "&#39;";
      default: return ch;
    }
  });
}

export function formatMoney(amount) {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) return "₹0";
  const hasDec = Math.abs(n % 1) > 0.001;
  return "₹" + n.toLocaleString("en-IN", {
    minimumFractionDigits: hasDec ? 2 : 0,
    maximumFractionDigits: hasDec ? 2 : 0,
  });
}

export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function rawImageUrl(img, fallback = "images/logo.jpg") {
  if (!img) return fallback;
  if (typeof img === "string") return img.trim() || fallback;
  return img.secureUrl || img.secure_url || img.url || fallback;
}

export function normalizeImageEntry(img) {
  if (!img) return null;
  if (typeof img === "string") {
    const u = img.trim();
    return u ? { url: u, secureUrl: u, publicId: "" } : null;
  }
  const u = img.secureUrl || img.secure_url || img.url || "";
  if (!u) return null;
  return { url: u, secureUrl: u, publicId: img.publicId || img.public_id || "" };
}

export function optimizeImageUrl(img, width = 360, fallback = "images/logo.jpg") {
  const url = rawImageUrl(img, fallback);
  if (url.includes("res.cloudinary.com") && url.includes("/image/upload/")) {
    const [prefix, rest] = url.split("/image/upload/");
    if (!rest.startsWith("f_auto") && !rest.startsWith("q_auto")) {
      return `${prefix}/image/upload/f_auto,q_auto,w_${Math.round(width)},c_limit/${rest}`;
    }
  }
  return url;
}

export function formatDateTime(value) {
  if (!value) return "—";
  let d = null;
  if (typeof value?.toDate === "function") d = value.toDate();
  else if (typeof value?.seconds === "number") d = new Date(value.seconds * 1000);
  else if (value instanceof Date) d = value;
  else {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) d = parsed;
  }
  if (!d) return "—";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(value) {
  if (!value) return "—";
  let d = null;
  if (typeof value?.toDate === "function") d = value.toDate();
  else if (typeof value?.seconds === "number") d = new Date(value.seconds * 1000);
  else if (value instanceof Date) d = value;
  else {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) d = parsed;
  }
  if (!d) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function getParam(name) {
  return new URLSearchParams(window.location.search).get(name) || "";
}

export function debounce(fn, wait = 180) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

export function orderBadgeClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "delivered" || s === "confirmed" || s === "verified" || s === "paid" || s === "approved") {
    return "badge--success";
  }
  if (s === "shipped") return "badge--info";
  if (s.includes("cancel") || s.includes("reject") || s.includes("fail")) return "badge--danger";
  return "badge--pending";
}

export function paymentLabel(status) {
  const s = String(status || "pending_verification").toLowerCase();
  if (s === "verified" || s === "paid") return "Verified";
  if (s === "rejected") return "Rejected";
  return "Pending Verification";
}

export function isPaymentVerified(order) {
  const s = String(order?.paymentStatus || "").toLowerCase();
  return s === "verified" || s === "paid";
}

export function friendlyFirestoreError(err) {
  const code = err?.code || "";
  if (code === "permission-denied") {
    return "Permission denied by Firestore Security Rules. Verify you are signed in as duaanddoodles.ind@gmail.com and rules are deployed.";
  }
  if (code === "unavailable") return "Network unavailable. Check your connection and try again.";
  return err?.message || "An unexpected error occurred.";
}

export function showToast(message, type = "default", duration = 3200) {
  let region = document.getElementById("toast-region");
  if (!region) {
    region = document.createElement("div");
    region.id = "toast-region";
    region.className = "toast-region";
    region.setAttribute("aria-live", "polite");
    document.body.appendChild(region);
  }
  const el = document.createElement("div");
  el.className = `toast ${type === "success" ? "toast--success" : type === "error" ? "toast--error" : ""}`;
  el.textContent = message;
  region.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 180ms ease";
    setTimeout(() => el.remove(), 200);
  }, duration);
}

export function currentPageName() {
  return (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
}

export function formatAddressText(addr) {
  if (!addr) return "—";
  return [
    addr.house,
    addr.street,
    addr.landmark,
    [addr.city, addr.state].filter(Boolean).join(", "),
    addr.pin ? `PIN ${addr.pin}` : "",
    addr.country || "India",
  ]
    .filter(Boolean)
    .join(", ");
}
