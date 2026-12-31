/**
 * Review Moderation controller (`reviews.html`).
 * Admin can ONLY approve or reject customer reviews — never alters rating or review text.
 */
import { db, collection, doc, getDocs, updateDoc, serverTimestamp } from "../firebase.js";
import { esc, formatDateTime, optimizeImageUrl, orderBadgeClass, friendlyFirestoreError, showToast } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell, confirmAction, refreshNavBadges } from "../components/shell.js";

async function initReviews() {
  const { user, contentEl } = await bootAdminShell({ title: "Reviews" });

  let reviews = [];
  let filter = "pending";

  const load = async () => {
    const snap = await getDocs(collection(db, "reviews"));
    reviews = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  };

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Review Moderation</h1>
        <p>Only approved reviews appear publicly on the customer storefront. Original ratings and text are never altered.</p>
      </div>
    </div>
    <div class="card form-stack">
      <div class="filter-tabs" id="rev-tabs">
        <button type="button" class="tab-btn is-active" data-rtab="pending">Pending</button>
        <button type="button" class="tab-btn" data-rtab="approved">Approved</button>
        <button type="button" class="tab-btn" data-rtab="rejected">Rejected</button>
        <button type="button" class="tab-btn" data-rtab="all">All</button>
      </div>
      <div id="reviews-mount"></div>
    </div>
  `;

  contentEl.querySelectorAll("[data-rtab]").forEach((btn) => {
    btn.onclick = () => {
      filter = btn.dataset.rtab;
      contentEl.querySelectorAll("[data-rtab]").forEach((b) => b.classList.toggle("is-active", b === btn));
      draw();
    };
  });

  const draw = () => {
    const mount = contentEl.querySelector("#reviews-mount");
    const list = reviews.filter((r) => {
      if (filter === "all") return true;
      return String(r.status || "pending").toLowerCase() === filter;
    });

    if (!list.length) {
      mount.innerHTML = `<div class="empty-state">${ICONS.reviews}<h3>No ${esc(filter === "all" ? "" : filter)} reviews</h3><p>Customer reviews submitted after order delivery will appear here.</p></div>`;
      return;
    }

    mount.innerHTML = `<div class="form-stack">${list
      .map((r) => {
        const rating = Math.max(1, Math.min(5, Number(r.rating || 5)));
        const photos = Array.isArray(r.photos) ? r.photos : [];
        const status = String(r.status || "pending").toLowerCase();
        return `<article class="card" style="display:grid;gap:10px;background:var(--bg-app)">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px">
            <div>
              <div style="font-weight:800">${esc(r.customerName || "Customer")} <span class="text-xs muted">· ${esc(formatDateTime(r.createdAt))}</span></div>
              <div class="text-xs muted">Product: <strong>${esc(r.productName || r.productId || "—")}</strong>${r.variantName ? ` (${esc(r.variantName)})` : ""} · Order <span class="mono">${esc(String(r.orderId || "—").slice(0, 10))}</span></div>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="stars" aria-label="${rating} out of 5 hearts">${Array.from({ length: 5 }).map((_, i) => `<span style="color:${i < rating ? "#f4a6be" : "#efe3e7"}">${ICONS.heart}</span>`).join("")}</span>
              <span class="badge ${orderBadgeClass(status)}">${esc(status)}</span>
            </div>
          </div>

          ${r.comment ? `<p class="text-sm" style="color:var(--ink-secondary)">${esc(r.comment)}</p>` : `<p class="text-xs muted">Rating only (no written comment).</p>`}

          ${
            photos.length
              ? `<div class="photo-strip">${photos
                  .map(
                    (p) => `<button type="button" data-lightbox="${esc(optimizeImageUrl(p, 1200))}" aria-label="View review photo">
                      <img src="${esc(optimizeImageUrl(p, 200))}" alt="Customer review photo" loading="lazy">
                    </button>`
                  )
                  .join("")}</div>`
              : ""
          }

          <div style="display:flex;flex-wrap:wrap;gap:8px;padding-top:6px;border-top:1px solid var(--border)">
            ${
              status !== "approved"
                ? `<button type="button" class="btn btn-success btn-sm" data-approve="${esc(r.id)}">${ICONS.check}<span>Approve</span></button>`
                : ""
            }
            ${
              status !== "rejected"
                ? `<button type="button" class="btn btn-danger btn-sm" data-reject="${esc(r.id)}">Reject</button>`
                : ""
            }
          </div>
        </article>`;
      })
      .join("")}</div>`;

    const moderate = async (id, nextStatus) => {
      const r = reviews.find((x) => x.id === id);
      if (!r) return;
      if (nextStatus === "rejected") {
        const ok = await confirmAction({
          title: "Reject Review",
          message: `Hide this review by ${r.customerName || "customer"} from the storefront?`,
          confirmText: "Reject Review",
          danger: true,
        });
        if (!ok.ok) return;
      }
      try {
        await updateDoc(doc(db, "reviews", id), {
          status: nextStatus,
          approved: nextStatus === "approved",
          moderatedAt: serverTimestamp(),
          moderatedBy: user.email,
          updatedAt: serverTimestamp(),
        });
        r.status = nextStatus;
        r.approved = nextStatus === "approved";
        refreshNavBadges();
        showToast(nextStatus === "approved" ? "Review approved" : "Review rejected", "success");
        draw();
      } catch (err) {
        showToast(friendlyFirestoreError(err), "error");
      }
    };

    mount.querySelectorAll("[data-approve]").forEach((b) => (b.onclick = () => moderate(b.dataset.approve, "approved")));
    mount.querySelectorAll("[data-reject]").forEach((b) => (b.onclick = () => moderate(b.dataset.reject, "rejected")));
  };

  try {
    await load();
    draw();
  } catch (err) {
    contentEl.innerHTML = `<div class="notice notice--danger">${ICONS.warning}<span>${esc(friendlyFirestoreError(err))}</span></div>`;
  }
}

initReviews();
