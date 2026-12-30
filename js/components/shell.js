/**
 * Shared Admin Panel Shell.
 * Enforces strict verified Google admin session BEFORE revealing any admin interface.
 */
import { AUTHORIZED_ADMIN_EMAIL } from "../config.js";
import { db, collection, query, where, getDocs } from "../firebase.js";
import { esc, currentPageName } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { requireAdminSession, signOutAdmin } from "../services/auth.js";

const NAV_ITEMS = [
  { href: "dashboard.html", label: "Dashboard", icon: ICONS.dashboard, match: ["dashboard.html"] },
  { href: "orders.html", label: "Orders", icon: ICONS.orders, match: ["orders.html"], badgeId: "nav-pending-orders" },
  { href: "products.html", label: "Products", icon: ICONS.products, match: ["products.html", "product-editor.html"] },
  { href: "collections.html", label: "Collections", icon: ICONS.collections, match: ["collections.html"] },
  { href: "banners.html", label: "Banners", icon: ICONS.banners, match: ["banners.html"] },
  { href: "highlights.html", label: "Highlights", icon: ICONS.highlights, match: ["highlights.html"] },
  { href: "reviews.html", label: "Reviews", icon: ICONS.reviews, match: ["reviews.html"], badgeId: "nav-pending-reviews" },
  { href: "customers.html", label: "Customers", icon: ICONS.customers, match: ["customers.html"] },
  { href: "settings.html", label: "Website Settings", icon: ICONS.settings, match: ["settings.html"] },
];

export async function bootAdminShell({ title = "Dashboard" } = {}) {
  // Show gate loading state until auth + exact email verification completes
  document.body.innerHTML = `<div class="gate-loading" id="gate-loading">
    <div class="spinner" aria-hidden="true"></div>
    <span>Verifying admin session…</span>
  </div>`;

  const user = await requireAdminSession();

  // Save the original page content template? No — pages mount inside `#admin-page-content`
  // so we read any initial markup OR let pages use the returned `#admin-page-content` container!
  const page = currentPageName();
  const navHtml = NAV_ITEMS.map((item) => {
    const active = item.match.includes(page);
    return `<a href="${item.href}" ${active ? 'aria-current="page"' : ""}>
      ${item.icon}
      <span>${esc(item.label)}</span>
      ${item.badgeId ? `<span class="sidebar-nav-badge" id="${item.badgeId}" hidden>0</span>` : ""}
    </a>`;
  }).join("");

  document.body.innerHTML = `
    <div class="admin-shell">
      <div class="sidebar-backdrop" id="sidebar-backdrop" aria-hidden="true"></div>
      <aside class="admin-sidebar" id="admin-sidebar" aria-label="Admin navigation">
        <div class="sidebar-brand">
          <img src="images/mascot.jpg" alt="" width="34" height="34">
          <div class="sidebar-brand-text">
            <span class="sidebar-brand-name">Dua and Doodles</span>
            <span class="sidebar-brand-role">Admin Panel</span>
          </div>
          <button type="button" class="icon-btn sidebar-close-btn" id="close-sidebar-btn" aria-label="Close navigation">${ICONS.close}</button>
        </div>
        <nav class="sidebar-nav">${navHtml}</nav>
        <div class="sidebar-footer">
          <div class="sidebar-user">
            ${
              user.photoURL
                ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">`
                : ""
            }
            <div class="sidebar-user-meta">
              <div style="font-size:var(--text-xs);font-weight:800;color:var(--ink)">Admin</div>
              <div class="sidebar-user-email" title="${esc(user.email || AUTHORIZED_ADMIN_EMAIL)}">${esc(user.email || AUTHORIZED_ADMIN_EMAIL)}</div>
            </div>
          </div>
          <button type="button" class="btn btn-sm btn-block" id="admin-logout-btn">${ICONS.logout}<span>Sign out</span></button>
        </div>
      </aside>

      <div class="admin-main">
        <header class="admin-topbar">
          <div class="topbar-left">
            <button type="button" class="icon-btn topbar-menu-btn" id="open-sidebar-btn" aria-label="Open menu" aria-expanded="false" aria-controls="admin-sidebar">${ICONS.menu}</button>
            <span class="topbar-title">${esc(title)}</span>
          </div>
          <div class="topbar-actions" id="topbar-actions"></div>
        </header>
        <main class="admin-content" id="admin-content"></main>
      </div>
    </div>

    <!-- Reusable Confirm Dialog -->
    <div class="modal-overlay" id="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title" hidden>
      <div class="modal-dialog modal-dialog--sm">
        <div class="modal-head">
          <h2 id="confirm-title">Confirm Action</h2>
          <button type="button" class="icon-btn" id="confirm-close-btn" aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <p id="confirm-msg" class="text-sm" style="color:var(--ink-secondary)"></p>
          <div id="confirm-reason-wrap" class="field" hidden>
            <label for="confirm-reason-input" id="confirm-reason-label">Reason <span class="req">*</span></label>
            <textarea id="confirm-reason-input" class="textarea" style="min-height:76px" placeholder="Enter reason…"></textarea>
            <span class="field-error" id="confirm-reason-err" hidden>A reason is required.</span>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn btn-sm" id="confirm-cancel-btn">Cancel</button>
          <button type="button" class="btn btn-primary btn-sm" id="confirm-ok-btn">Confirm</button>
        </div>
      </div>
    </div>

    <!-- Reusable Image Lightbox -->
    <div class="modal-overlay" id="lightbox-modal" role="dialog" aria-modal="true" aria-label="Image preview" hidden>
      <div class="modal-dialog" style="background:#1e110f;border-color:#1e110f;max-width:720px">
        <div style="position:relative">
          <button type="button" class="icon-btn" id="lightbox-close-btn" aria-label="Close preview" style="position:absolute;top:10px;right:10px;background:rgba(255,255,255,0.9);color:var(--ink)">${ICONS.close}</button>
          <img id="lightbox-img" src="" alt="Preview" style="width:100%;max-height:82svh;object-fit:contain;display:block">
        </div>
      </div>
    </div>
  `;

  // Drawer interactions
  const sidebar = document.getElementById("admin-sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const openBtn = document.getElementById("open-sidebar-btn");
  const closeBtn = document.getElementById("close-sidebar-btn");
  const setDrawer = (open) => {
    sidebar.classList.toggle("is-open", open);
    backdrop.classList.toggle("is-open", open);
    openBtn?.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
  };
  openBtn.onclick = () => setDrawer(true);
  closeBtn.onclick = () => setDrawer(false);
  backdrop.onclick = () => setDrawer(false);

  document.getElementById("admin-logout-btn").onclick = async () => {
    await signOutAdmin();
    window.location.replace("index.html");
  };

  // Global lightbox trigger
  document.getElementById("lightbox-close-btn").onclick = () => closeModalEl(document.getElementById("lightbox-modal"));
  document.getElementById("lightbox-modal").addEventListener("click", (e) => {
    if (e.target.id === "lightbox-modal") closeModalEl(e.currentTarget);
  });
  document.addEventListener("click", (e) => {
    const lb = e.target.closest("[data-lightbox]");
    if (lb) {
      document.getElementById("lightbox-img").src = lb.dataset.lightbox;
      openModalEl(document.getElementById("lightbox-modal"));
    }
  });

  // Load live pending badge counts quietly
  refreshNavBadges();

  return {
    user,
    contentEl: document.getElementById("admin-content"),
    topbarActionsEl: document.getElementById("topbar-actions"),
  };
}

export async function refreshNavBadges() {
  try {
    const [pendingOrdersSnap, pendingReviewsSnap] = await Promise.all([
      getDocs(query(collection(db, "orders"), where("paymentStatus", "==", "pending_verification"))),
      getDocs(query(collection(db, "reviews"), where("status", "==", "pending"))),
    ]);
    const oBadge = document.getElementById("nav-pending-orders");
    const rBadge = document.getElementById("nav-pending-reviews");
    const activePendingOrders = pendingOrdersSnap.docs.filter((d) => {
      const s = String(d.data()?.status || "").toLowerCase();
      return !s.includes("cancel") && !s.includes("reject");
    }).length;
    if (oBadge) {
      oBadge.textContent = activePendingOrders > 99 ? "99+" : String(activePendingOrders);
      oBadge.hidden = activePendingOrders === 0;
    }
    if (rBadge) {
      rBadge.textContent = pendingReviewsSnap.size > 99 ? "99+" : String(pendingReviewsSnap.size);
      rBadge.hidden = pendingReviewsSnap.size === 0;
    }
  } catch {
    // Non-blocking badge refresh
  }
}

export function openModalEl(el) {
  if (!el) return;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add("is-open"));
  document.body.style.overflow = "hidden";
}

export function closeModalEl(el) {
  if (!el) return;
  el.classList.remove("is-open");
  setTimeout(() => {
    el.hidden = true;
    if (!document.querySelector(".modal-overlay.is-open")) {
      document.body.style.overflow = "";
    }
  }, 190);
}

/**
 * Accessible confirmation modal. If `requireReason: true`, resolves to `{ ok: true, reason }`
 * or `{ ok: false }` when cancelled.
 */
export function confirmAction({
  title = "Confirm action",
  message = "Are you sure?",
  confirmText = "Confirm",
  danger = false,
  requireReason = false,
  reasonLabel = "Reason",
} = {}) {
  return new Promise((resolve) => {
    const modal = document.getElementById("confirm-modal");
    const titleEl = document.getElementById("confirm-title");
    const msgEl = document.getElementById("confirm-msg");
    const okBtn = document.getElementById("confirm-ok-btn");
    const cancelBtn = document.getElementById("confirm-cancel-btn");
    const closeBtn = document.getElementById("confirm-close-btn");
    const reasonWrap = document.getElementById("confirm-reason-wrap");
    const reasonInput = document.getElementById("confirm-reason-input");
    const reasonLabelEl = document.getElementById("confirm-reason-label");
    const reasonErr = document.getElementById("confirm-reason-err");

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmText;
    okBtn.className = `btn btn-sm ${danger ? "btn-danger" : "btn-primary"}`;
    reasonWrap.hidden = !requireReason;
    reasonInput.value = "";
    reasonErr.hidden = true;
    reasonLabelEl.innerHTML = `${esc(reasonLabel)} <span class="req">*</span>`;

    const finish = (val) => {
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      closeBtn.onclick = null;
      closeModalEl(modal);
      resolve(val);
    };

    cancelBtn.onclick = () => finish({ ok: false });
    closeBtn.onclick = () => finish({ ok: false });
    okBtn.onclick = () => {
      if (requireReason) {
        const reason = reasonInput.value.trim();
        if (reason.length < 3) {
          reasonErr.hidden = false;
          reasonInput.focus();
          return;
        }
        finish({ ok: true, reason });
      } else {
        finish({ ok: true, reason: "" });
      }
    };

    openModalEl(modal);
    if (requireReason) setTimeout(() => reasonInput.focus(), 60);
  });
}
