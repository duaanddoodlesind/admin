/**
 * Products list controller (`products.html`).
 * ZERO stock/inventory fields; 5 fixed categories only.
 */
import { CATEGORIES, CATEGORY_MAP } from "../config.js";
import { db, collection, doc, getDocs, updateDoc, deleteDoc, serverTimestamp } from "../firebase.js";
import { esc, formatMoney, optimizeImageUrl, debounce, friendlyFirestoreError, showToast } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell, confirmAction } from "../components/shell.js";

async function initProducts() {
  const { contentEl, topbarActionsEl } = await bootAdminShell({ title: "Products" });
  topbarActionsEl.innerHTML = `<a href="product-editor.html" class="btn btn-primary btn-sm">${ICONS.plus}<span>Add Product</span></a>`;

  let products = [];
  let search = "";
  let catFilter = "";
  let pubFilter = "all";

  const load = async () => {
    const snap = await getDocs(collection(db, "products"));
    products = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.seconds || b.createdAt?.seconds || 0) - (a.updatedAt?.seconds || a.createdAt?.seconds || 0));
  };

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Products</h1>
        <p>Manage published products, flags, and replacement variants across the 5 fixed categories.</p>
      </div>
      <div class="page-header-actions">
        <a href="product-editor.html" class="btn btn-primary btn-sm">${ICONS.plus}<span>New Product</span></a>
      </div>
    </div>

    <div class="card form-stack">
      <div class="toolbar">
        <div class="toolbar-search">
          <input id="p-search" type="search" class="input" placeholder="Search products by name…">
        </div>
        <div class="toolbar-select">
          <select id="p-cat" class="select" aria-label="Filter by category">
            <option value="">All 5 categories</option>
            ${CATEGORIES.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}
          </select>
        </div>
        <div class="toolbar-select">
          <select id="p-pub" class="select" aria-label="Filter by publish status">
            <option value="all">All statuses</option>
            <option value="published">Published only</option>
            <option value="draft">Unpublished drafts</option>
          </select>
        </div>
      </div>
      <div id="products-mount"></div>
    </div>
  `;

  const draw = () => {
    const mount = contentEl.querySelector("#products-mount");
    const list = products.filter((p) => {
      if (catFilter && p.category !== catFilter) return false;
      if (pubFilter === "published" && p.published !== true) return false;
      if (pubFilter === "draft" && p.published === true) return false;
      if (search && !String(p.name || "").toLowerCase().includes(search)) return false;
      return true;
    });

    if (!list.length) {
      mount.innerHTML = `<div class="empty-state">${ICONS.products}<h3>No products found</h3><p>Add your first stationery product to start selling.</p><a href="product-editor.html" class="btn btn-primary btn-sm">${ICONS.plus}<span>Add Product</span></a></div>`;
      return;
    }

    mount.innerHTML = `<div class="table-wrap">
      <table class="data-table data-table--responsive">
        <thead>
          <tr><th>Product</th><th>Category</th><th>Base Price</th><th>Flags</th><th>Status</th><th style="text-align:right">Actions</th></tr>
        </thead>
        <tbody>
          ${list
            .map(
              (p) => `<tr>
                <td data-no-label>
                  <div class="table-product-cell">
                    <img class="table-thumb" src="${esc(optimizeImageUrl(p.images?.[0], 120))}" alt="">
                    <div style="min-width:0">
                      <div style="font-weight:700">${esc(p.name)}</div>
                      <div class="text-xs muted">${p.variantCount ? `${p.variantCount} variant(s)` : "No variants"}</div>
                    </div>
                  </div>
                </td>
                <td data-label="Category">${esc(CATEGORY_MAP[p.category]?.name || p.category || "—")}</td>
                <td data-label="Base Price"><strong>${formatMoney(p.price)}</strong></td>
                <td data-label="Flags">
                  <div style="display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end">
                    ${p.featured ? `<span class="badge badge--info">Featured</span>` : ""}
                    ${p.newArrival ? `<span class="badge badge--pending">New</span>` : ""}
                    ${p.bestSeller ? `<span class="badge badge--success">Best Seller</span>` : ""}
                    ${!p.featured && !p.newArrival && !p.bestSeller ? `<span class="text-xs muted">—</span>` : ""}
                  </div>
                </td>
                <td data-label="Status">
                  <span class="badge ${p.published ? "badge--success" : ""}">${p.published ? "Published" : "Draft"}</span>
                </td>
                <td data-no-label>
                  <div class="table-actions">
                    <a href="product-editor.html?id=${encodeURIComponent(p.id)}" class="btn btn-sm">${ICONS.edit}<span>Edit</span></a>
                    <button type="button" class="btn btn-sm" data-toggle-pub="${esc(p.id)}">${p.published ? "Unpublish" : "Publish"}</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-prod="${esc(p.id)}" aria-label="Delete ${esc(p.name)}">${ICONS.trash}</button>
                  </div>
                </td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>`;

    mount.querySelectorAll("[data-toggle-pub]").forEach((btn) => {
      btn.onclick = async () => {
        const p = products.find((x) => x.id === btn.dataset.togglePub);
        if (!p) return;
        const next = !p.published;
        try {
          await updateDoc(doc(db, "products", p.id), { published: next, updatedAt: serverTimestamp() });
          p.published = next;
          showToast(next ? "Product published" : "Product unpublished", "success");
          draw();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      };
    });

    mount.querySelectorAll("[data-del-prod]").forEach((btn) => {
      btn.onclick = async () => {
        const p = products.find((x) => x.id === btn.dataset.delProd);
        if (!p) return;
        const ok = await confirmAction({
          title: "Delete Product",
          message: `Remove "${p.name}" from the catalog? Existing historical orders remain completely unchanged.`,
          confirmText: "Delete Product",
          danger: true,
        });
        if (!ok.ok) return;
        try {
          // Delete child variant docs first, then product doc
          const vSnap = await getDocs(collection(db, "products", p.id, "variants"));
          await Promise.all(vSnap.docs.map((vd) => deleteDoc(vd.ref)));
          await deleteDoc(doc(db, "products", p.id));
          products = products.filter((x) => x.id !== p.id);
          showToast("Product deleted (existing order snapshots preserved)", "success");
          draw();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      };
    });
  };

  contentEl.querySelector("#p-search").addEventListener("input", debounce((e) => { search = e.target.value.trim().toLowerCase(); draw(); }, 150));
  contentEl.querySelector("#p-cat").onchange = (e) => { catFilter = e.target.value; draw(); };
  contentEl.querySelector("#p-pub").onchange = (e) => { pubFilter = e.target.value; draw(); };

  try {
    await load();
    draw();
  } catch (err) {
    contentEl.innerHTML = `<div class="notice notice--danger">${ICONS.warning}<span>${esc(friendlyFirestoreError(err))}</span></div>`;
  }
}

initProducts();
