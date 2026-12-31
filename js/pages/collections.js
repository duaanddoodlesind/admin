/**
 * Dynamic Collections management controller (`collections.html`).
 * Separate from the 6 fixed primary categories.
 */
import { db, collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp } from "../firebase.js";
import { esc, slugify, optimizeImageUrl, friendlyFirestoreError, showToast } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell, openModalEl, closeModalEl, confirmAction } from "../components/shell.js";
import { createImageUploader } from "../components/uploader.js";

async function initCollections() {
  const { contentEl, topbarActionsEl } = await bootAdminShell({ title: "Collections" });
  topbarActionsEl.innerHTML = `<button type="button" class="btn btn-primary btn-sm" id="top-add-col">${ICONS.plus}<span>New Collection</span></button>`;

  let collections = [];
  let products = [];

  const load = async () => {
    const [cSnap, pSnap] = await Promise.all([
      getDocs(collection(db, "collections")),
      getDocs(collection(db, "products")),
    ]);
    collections = cSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(a.sortOrder ?? 999) - Number(b.sortOrder ?? 999));
    products = pSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Collections</h1>
        <p>Create seasonal or special collections. Main 6 product categories remain fixed.</p>
      </div>
      <div class="page-header-actions">
        <button type="button" class="btn btn-primary btn-sm" id="add-col-btn">${ICONS.plus}<span>Create Collection</span></button>
      </div>
    </div>
    <div id="collections-mount"></div>

    <div class="modal-overlay" id="col-modal" role="dialog" aria-modal="true" aria-labelledby="cm-title" hidden>
      <div class="modal-dialog modal-dialog--wide">
        <div class="modal-head">
          <h2 id="cm-title">Collection</h2>
          <button type="button" class="icon-btn" id="cm-close" aria-label="Close">${ICONS.close}</button>
        </div>
        <form id="col-form">
          <div class="modal-body">
            <div class="form-grid-2">
              <div class="field"><label for="c-title">Collection title <span class="req">*</span></label><input id="c-title" class="input" required placeholder="e.g. Ramadan Reflection Edit"></div>
              <div class="field"><label for="c-order">Display order</label><input id="c-order" class="input" type="number" value="0"></div>
            </div>
            <div class="field"><label for="c-desc">Description</label><textarea id="c-desc" class="textarea" style="min-height:72px"></textarea></div>
            <div class="field">
              <label>Cover image</label>
              <div id="c-uploader"></div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:16px">
              <label class="checkbox-row"><input type="checkbox" id="c-active" checked> Active</label>
              <label class="checkbox-row"><input type="checkbox" id="c-published" checked> Published</label>
            </div>
            <div class="field">
              <label>Assign Products</label>
              <div class="picker-list" id="c-products-picker"></div>
            </div>
            <div id="c-err" class="field-error" hidden></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn btn-sm" id="cm-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm" id="cm-save">Save Collection</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const modal = contentEl.querySelector("#col-modal");
  let uploader = null;
  let editingId = null;

  const draw = () => {
    const mount = contentEl.querySelector("#collections-mount");
    if (!collections.length) {
      mount.innerHTML = `<div class="empty-state">${ICONS.collections}<h3>No collections yet</h3><p>Create seasonal or themed collections to group your products.</p></div>`;
      return;
    }
    mount.innerHTML = `<div class="media-grid">${collections
      .map((c) => {
        const count = Array.isArray(c.productIds) ? c.productIds.length : 0;
        const live = c.active !== false && c.published !== false;
        return `<article class="media-card">
          <div class="media-card-img"><img src="${esc(optimizeImageUrl(c.coverImage || c.image, 540))}" alt="${esc(c.title || c.name || "Collection")}" loading="lazy"></div>
          <div class="media-card-body">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <h3 style="font-size:var(--text-md)">${esc(c.title || c.name || "Untitled")}</h3>
              <span class="badge ${live ? "badge--success" : ""}">${live ? "Active" : "Hidden"}</span>
            </div>
            ${c.description ? `<p class="text-xs muted">${esc(c.description)}</p>` : ""}
            <div class="text-xs muted">${count} product(s) · Order ${Number(c.sortOrder ?? 0)}</div>
            <div class="media-card-actions">
              <button type="button" class="btn btn-sm" data-edit-col="${esc(c.id)}">${ICONS.edit}<span>Edit</span></button>
              <button type="button" class="btn btn-danger btn-sm" data-del-col="${esc(c.id)}">${ICONS.trash}</button>
            </div>
          </div>
        </article>`;
      })
      .join("")}</div>`;

    mount.querySelectorAll("[data-edit-col]").forEach((b) => {
      b.onclick = () => openModal(collections.find((x) => x.id === b.dataset.editCol));
    });
    mount.querySelectorAll("[data-del-col]").forEach((b) => {
      b.onclick = async () => {
        const c = collections.find((x) => x.id === b.dataset.delCol);
        if (!c) return;
        const ok = await confirmAction({
          title: "Delete Collection",
          message: `Delete "${c.title || c.name}"? Products inside it will NOT be deleted.`,
          confirmText: "Delete",
          danger: true,
        });
        if (!ok.ok) return;
        try {
          await deleteDoc(doc(db, "collections", c.id));
          collections = collections.filter((x) => x.id !== c.id);
          showToast("Collection deleted", "success");
          draw();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      };
    });
  };

  const openModal = (col = null) => {
    editingId = col?.id || null;
    contentEl.querySelector("#cm-title").textContent = col ? "Edit Collection" : "Create Collection";
    contentEl.querySelector("#c-title").value = col?.title || col?.name || "";
    contentEl.querySelector("#c-order").value = col?.sortOrder ?? collections.length;
    contentEl.querySelector("#c-desc").value = col?.description || "";
    contentEl.querySelector("#c-active").checked = col ? col.active !== false : true;
    contentEl.querySelector("#c-published").checked = col ? col.published !== false : true;
    contentEl.querySelector("#c-err").hidden = true;

    const selected = new Set(Array.isArray(col?.productIds) ? col.productIds : []);
    contentEl.querySelector("#c-products-picker").innerHTML = products.length
      ? products
          .map(
            (p) => `<label class="picker-item">
              <input type="checkbox" value="${esc(p.id)}" ${selected.has(p.id) ? "checked" : ""}>
              <img src="${esc(optimizeImageUrl(p.images?.[0], 100))}" alt="">
              <span style="font-size:var(--text-sm);font-weight:700;flex:1">${esc(p.name)}</span>
              <span class="text-xs muted">${p.published ? "Published" : "Draft"}</span>
            </label>`
          )
          .join("")
      : `<div style="padding:14px" class="text-xs muted">No products created yet.</div>`;

    uploader = createImageUploader({
      container: contentEl.querySelector("#c-uploader"),
      initialImages: col?.coverImage ? [col.coverImage] : [],
      max: 1,
      folder: "dua-and-doodles/collections",
      label: "Upload collection cover image",
    });

    openModalEl(modal);
  };

  contentEl.querySelector("#add-col-btn").onclick = () => openModal(null);
  topbarActionsEl.querySelector("#top-add-col").onclick = () => openModal(null);
  contentEl.querySelector("#cm-close").onclick = () => closeModalEl(modal);
  contentEl.querySelector("#cm-cancel").onclick = () => closeModalEl(modal);

  contentEl.querySelector("#col-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = contentEl.querySelector("#c-err");
    errEl.hidden = true;
    if (uploader.isUploading()) {
      errEl.textContent = "Wait for cover image upload to complete.";
      errEl.hidden = false;
      return;
    }

    const title = contentEl.querySelector("#c-title").value.trim();
    const cover = uploader.getImages()[0] || null;
    const productIds = Array.from(contentEl.querySelectorAll("#c-products-picker input:checked")).map((el) => el.value);

    const payload = {
      title,
      name: title,
      slug: slugify(title),
      description: contentEl.querySelector("#c-desc").value.trim(),
      sortOrder: parseInt(contentEl.querySelector("#c-order").value, 10) || 0,
      active: contentEl.querySelector("#c-active").checked,
      published: contentEl.querySelector("#c-published").checked,
      coverImage: cover,
      productIds,
      updatedAt: serverTimestamp(),
    };

    const btn = contentEl.querySelector("#cm-save");
    btn.disabled = true;
    try {
      if (editingId) {
        await updateDoc(doc(db, "collections", editingId), payload);
        showToast("Collection updated", "success");
      } else {
        await addDoc(collection(db, "collections"), { ...payload, createdAt: serverTimestamp() });
        showToast("Collection created", "success");
      }
      await load();
      draw();
      closeModalEl(modal);
    } catch (err) {
      errEl.textContent = friendlyFirestoreError(err);
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };

  try {
    await load();
    draw();
  } catch (err) {
    contentEl.innerHTML = `<div class="notice notice--danger">${ICONS.warning}<span>${esc(friendlyFirestoreError(err))}</span></div>`;
  }
}

initCollections();
