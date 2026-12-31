/**
 * Product & Replacement Variant Editor (`product-editor.html`).
 * - Fixed 6 categories ONLY (cannot add/delete categories).
 * - Maximum 5 product images.
 * - ZERO stock/inventory fields.
 * - Variants completely REPLACE base product price, images (1–5), short & full descriptions.
 */
import { CATEGORIES, IMAGE_LIMITS } from "../config.js";
import {
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from "../firebase.js";
import { esc, slugify, formatMoney, getParam, optimizeImageUrl, friendlyFirestoreError, showToast } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell, openModalEl, closeModalEl, confirmAction } from "../components/shell.js";
import { createImageUploader } from "../components/uploader.js";

async function initProductEditor() {
  let productId = getParam("id") || "";
  const { contentEl } = await bootAdminShell({ title: productId ? "Edit Product" : "Add Product" });

  let product = {
    name: "",
    slug: "",
    category: CATEGORIES[0].id,
    price: "",
    baseOptionLabel: "",
    shortDescription: "",
    fullDescription: "",
    images: [],
    published: false,
    featured: false,
    newArrival: false,
    bestSeller: false,
    sortOrder: 0,
  };
  let variants = [];

  if (productId) {
    try {
      const snap = await getDoc(doc(db, "products", productId));
      if (!snap.exists()) {
        contentEl.innerHTML = `<div class="empty-state"><h3>Product not found</h3><a href="products.html" class="btn btn-primary btn-sm">Back to Products</a></div>`;
        return;
      }
      product = { id: snap.id, ...snap.data() };
      const vSnap = await getDocs(collection(db, "products", productId, "variants"));
      variants = vSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => Number(a.sortOrder ?? 999) - Number(b.sortOrder ?? 999));
    } catch (err) {
      contentEl.innerHTML = `<div class="notice notice--danger">${ICONS.warning}<span>${esc(friendlyFirestoreError(err))}</span></div>`;
      return;
    }
  }

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <a href="products.html" class="text-xs muted" style="display:inline-flex;align-items:center;gap:4px;font-weight:700;margin-bottom:4px">${ICONS.arrowLeft} Back to Products</a>
        <h1 id="pe-heading">${productId ? "Edit Product" : "New Product"}</h1>
      </div>
    </div>

    <form id="product-form" class="grid-editor">
      <div class="form-stack">
        <div class="card form-stack">
          <h2 class="text-md">Basic Details</h2>
          <div class="field">
            <label for="pe-name">Product name <span class="req">*</span></label>
            <input id="pe-name" class="input" required value="${esc(product.name || "")}" placeholder="e.g. Floral Prayer Journal">
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="pe-slug">Slug</label>
              <input id="pe-slug" class="input" value="${esc(product.slug || "")}" placeholder="auto-generated-from-name">
            </div>
            <div class="field">
              <label for="pe-cat">Category (fixed 6) <span class="req">*</span></label>
              <select id="pe-cat" class="select" required>
                ${CATEGORIES.map((c) => `<option value="${esc(c.id)}" ${product.category === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="pe-price">Base price (₹) <span class="req">*</span></label>
              <input id="pe-price" class="input" type="number" step="0.01" min="0" required value="${esc(product.price ?? "")}" placeholder="299">
            </div>
            <div class="field">
              <label for="pe-order">Display order</label>
              <input id="pe-order" class="input" type="number" step="1" value="${esc(product.sortOrder ?? 0)}">
            </div>
          </div>
          <div class="field">
            <label for="pe-base-label">Base option label (optional)</label>
            <input id="pe-base-label" class="input" maxlength="80" value="${esc(product.baseOptionLabel || "")}" placeholder="e.g. Muslimah Journal, All Four (defaults to Original)">
            <span class="field-hint">Shown instead of "Original" when this product has variants. Uses the main product images above — no separate image upload needed.</span>
          </div>
          <div class="field">
            <label for="pe-short">Short description</label>
            <textarea id="pe-short" class="textarea" style="min-height:68px" placeholder="Brief summary shown under the price">${esc(product.shortDescription || "")}</textarea>
          </div>
          <div class="field">
            <label for="pe-full">Full description</label>
            <textarea id="pe-full" class="textarea" style="min-height:130px" placeholder="Size, paper GSM, binding, included items…">${esc(product.fullDescription || product.description || "")}</textarea>
          </div>
        </div>

        <div class="card form-stack">
          <div>
            <h2 class="text-md">Product Images (Max ${IMAGE_LIMITS.productMax})</h2>
            <p class="field-hint">First image is used as the primary card thumbnail. Use arrows to reorder.</p>
          </div>
          <div id="pe-uploader"></div>
        </div>
      </div>

      <div class="form-stack">
        <div class="card form-stack">
          <h2 class="text-md">Visibility &amp; Merchandising</h2>
          <label class="checkbox-row"><input type="checkbox" id="pe-published" ${product.published ? "checked" : ""}> Published (visible on storefront)</label>
          <label class="checkbox-row"><input type="checkbox" id="pe-featured" ${product.featured ? "checked" : ""}> Featured Product</label>
          <label class="checkbox-row"><input type="checkbox" id="pe-new" ${product.newArrival ? "checked" : ""}> New Arrival</label>
          <label class="checkbox-row"><input type="checkbox" id="pe-best" ${product.bestSeller ? "checked" : ""}> Best Seller</label>
          <div id="pe-err" class="field-error" hidden></div>
          <button type="submit" class="btn btn-primary btn-block" id="pe-save-btn">${productId ? "Save Changes" : "Create Product"}</button>
        </div>

        <div class="card form-stack">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div>
              <h2 class="text-md">Replacement Variants</h2>
              <p class="field-hint">Each variant completely replaces base price, images &amp; description (never added together).</p>
            </div>
          </div>
          <div id="variants-mount"></div>
          <button type="button" class="btn btn-sm" id="add-variant-btn" ${productId ? "" : "disabled"}>${ICONS.plus}<span>Add Variant</span></button>
          ${!productId ? `<p class="field-hint">Save this product first to add replacement variants.</p>` : ""}
        </div>
      </div>
    </form>

    <!-- Variant Modal -->
    <div class="modal-overlay" id="variant-modal" role="dialog" aria-modal="true" aria-labelledby="vm-title" hidden>
      <div class="modal-dialog">
        <div class="modal-head">
          <h2 id="vm-title">Variant</h2>
          <button type="button" class="icon-btn" id="vm-close" aria-label="Close">${ICONS.close}</button>
        </div>
        <form id="variant-form">
          <div class="modal-body">
            <div class="notice text-xs">${ICONS.info}<span>Variant price is a <strong>replacement price</strong> (e.g. if base is ₹299 and Small is ₹250, customers pay ₹250 — NOT ₹549).</span></div>
            <div class="form-grid-2">
              <div class="field"><label for="v-name">Variant name <span class="req">*</span></label><input id="v-name" class="input" required placeholder="e.g. Small, A5, Blush Pink"></div>
              <div class="field"><label for="v-price">Replacement price (₹) <span class="req">*</span></label><input id="v-price" class="input" type="number" step="0.01" min="0" required placeholder="250"></div>
            </div>
            <div class="form-grid-2">
              <div class="field"><label for="v-order">Sort order</label><input id="v-order" class="input" type="number" value="0"></div>
              <div class="field" style="justify-content:center;padding-top:16px">
                <label class="checkbox-row"><input type="checkbox" id="v-active" checked> Active</label>
              </div>
            </div>
            <div class="field"><label for="v-short">Variant short description</label><textarea id="v-short" class="textarea" style="min-height:64px"></textarea></div>
            <div class="field"><label for="v-full">Variant full description</label><textarea id="v-full" class="textarea" style="min-height:92px"></textarea></div>
            <div class="field">
              <label>Variant images (${IMAGE_LIMITS.variantMin}–${IMAGE_LIMITS.variantMax} required) <span class="req">*</span></label>
              <div id="v-uploader"></div>
            </div>
            <div id="v-err" class="field-error" hidden></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn btn-sm" id="vm-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm" id="vm-save">Save Variant</button>
          </div>
        </form>
      </div>
    </div>
  `;

  // Auto-slugify name when slug empty or matches prior auto slug
  const nameIn = contentEl.querySelector("#pe-name");
  const slugIn = contentEl.querySelector("#pe-slug");
  nameIn.addEventListener("input", () => {
    if (!productId && !slugIn.dataset.touched) slugIn.value = slugify(nameIn.value);
  });
  slugIn.addEventListener("input", () => {
    slugIn.dataset.touched = "1";
  });

  const uploader = createImageUploader({
    container: contentEl.querySelector("#pe-uploader"),
    initialImages: product.images || [],
    max: IMAGE_LIMITS.productMax,
    folder: "dua-and-doodles/products",
    label: "Upload product images",
  });

  const syncVariantCountMeta = async () => {
    if (!productId) return;
    const activeCount = variants.filter((v) => v.active !== false).length;
    await updateDoc(doc(db, "products", productId), {
      variantCount: activeCount,
      hasVariants: activeCount > 0,
      updatedAt: serverTimestamp(),
    });
  };

  const renderVariants = () => {
    const mount = contentEl.querySelector("#variants-mount");
    if (!variants.length) {
      mount.innerHTML = `<p class="text-xs muted">No variants added. Customers will see the base product info and price.</p>`;
      return;
    }
    mount.innerHTML = `<div class="form-stack" style="gap:8px">${variants
      .map(
        (v) => `<div style="display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-app)">
          <img class="table-thumb" src="${esc(optimizeImageUrl(v.images?.[0], 100))}" alt="">
          <div style="flex:1;min-width:0">
            <div style="font-weight:700;font-size:var(--text-sm)">${esc(v.name)} · ${formatMoney(v.price)}</div>
            <div class="text-xs muted">${v.active !== false ? "Active" : "Inactive"} · ${(v.images || []).length} img(s) · Order ${Number(v.sortOrder ?? 0)}</div>
          </div>
          <div style="display:flex;gap:4px">
            <button type="button" class="btn btn-sm" data-edit-v="${esc(v.id)}">${ICONS.edit}</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-v="${esc(v.id)}">${ICONS.trash}</button>
          </div>
        </div>`
      )
      .join("")}</div>`;

    mount.querySelectorAll("[data-edit-v]").forEach((b) => {
      b.onclick = () => openVariantModal(variants.find((x) => x.id === b.dataset.editV));
    });
    mount.querySelectorAll("[data-del-v]").forEach((b) => {
      b.onclick = async () => {
        const v = variants.find((x) => x.id === b.dataset.delV);
        if (!v) return;
        const ok = await confirmAction({
          title: "Remove Variant",
          message: `Remove variant "${v.name}"? Older orders keep their historical variant snapshot.`,
          confirmText: "Remove",
          danger: true,
        });
        if (!ok.ok) return;
        try {
          await deleteDoc(doc(db, "products", productId, "variants", v.id));
          variants = variants.filter((x) => x.id !== v.id);
          await syncVariantCountMeta();
          showToast("Variant removed", "success");
          renderVariants();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      };
    });
  };

  renderVariants();

  // Variant Modal Logic
  const vModal = contentEl.querySelector("#variant-modal");
  let vUploader = null;
  let editingVariantId = null;

  const openVariantModal = (variant = null) => {
    editingVariantId = variant?.id || null;
    contentEl.querySelector("#vm-title").textContent = variant ? `Edit Variant: ${variant.name}` : "Add Replacement Variant";
    contentEl.querySelector("#v-name").value = variant?.name || "";
    contentEl.querySelector("#v-price").value = variant?.price ?? "";
    contentEl.querySelector("#v-order").value = variant?.sortOrder ?? variants.length;
    contentEl.querySelector("#v-active").checked = variant ? variant.active !== false : true;
    contentEl.querySelector("#v-short").value = variant?.shortDescription || "";
    contentEl.querySelector("#v-full").value = variant?.fullDescription || "";
    contentEl.querySelector("#v-err").hidden = true;

    vUploader = createImageUploader({
      container: contentEl.querySelector("#v-uploader"),
      initialImages: variant?.images || [],
      max: IMAGE_LIMITS.variantMax,
      folder: `dua-and-doodles/products/${productId}/variants`,
      label: "Upload variant images (1–5)",
    });
    openModalEl(vModal);
  };

  contentEl.querySelector("#vm-close").onclick = () => closeModalEl(vModal);
  contentEl.querySelector("#vm-cancel").onclick = () => closeModalEl(vModal);
  contentEl.querySelector("#add-variant-btn").onclick = () => openVariantModal(null);

  contentEl.querySelector("#variant-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = contentEl.querySelector("#v-err");
    errEl.hidden = true;
    if (vUploader.isUploading()) {
      errEl.textContent = "Please wait for image uploads to finish.";
      errEl.hidden = false;
      return;
    }
    const imgs = vUploader.getImages();
    if (imgs.length < IMAGE_LIMITS.variantMin || imgs.length > IMAGE_LIMITS.variantMax) {
      errEl.textContent = `Please upload between ${IMAGE_LIMITS.variantMin} and ${IMAGE_LIMITS.variantMax} images for this variant.`;
      errEl.hidden = false;
      return;
    }
    const price = Number(contentEl.querySelector("#v-price").value);
    if (!Number.isFinite(price) || price < 0) {
      errEl.textContent = "Enter a valid replacement price.";
      errEl.hidden = false;
      return;
    }

    const payload = {
      name: contentEl.querySelector("#v-name").value.trim(),
      price,
      sortOrder: parseInt(contentEl.querySelector("#v-order").value, 10) || 0,
      active: contentEl.querySelector("#v-active").checked,
      shortDescription: contentEl.querySelector("#v-short").value.trim(),
      fullDescription: contentEl.querySelector("#v-full").value.trim(),
      images: imgs,
      updatedAt: serverTimestamp(),
    };

    const btn = contentEl.querySelector("#vm-save");
    btn.disabled = true;
    try {
      const colRef = collection(db, "products", productId, "variants");
      if (editingVariantId) {
        await updateDoc(doc(colRef, editingVariantId), payload);
        const idx = variants.findIndex((x) => x.id === editingVariantId);
        if (idx >= 0) variants[idx] = { id: editingVariantId, ...payload };
      } else {
        const created = await addDoc(colRef, { ...payload, createdAt: serverTimestamp() });
        variants.push({ id: created.id, ...payload });
      }
      variants.sort((a, b) => Number(a.sortOrder ?? 999) - Number(b.sortOrder ?? 999));
      await syncVariantCountMeta();
      renderVariants();
      closeModalEl(vModal);
      showToast("Variant saved", "success");
    } catch (err) {
      errEl.textContent = friendlyFirestoreError(err);
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };

  // Save Product Form
  contentEl.querySelector("#product-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = contentEl.querySelector("#pe-err");
    errEl.hidden = true;
    if (uploader.isUploading()) {
      errEl.textContent = "Please wait for image uploads to finish.";
      errEl.hidden = false;
      return;
    }

    const name = nameIn.value.trim();
    const price = Number(contentEl.querySelector("#pe-price").value);
    const images = uploader.getImages();
    if (images.length > IMAGE_LIMITS.productMax) {
      errEl.textContent = `Maximum ${IMAGE_LIMITS.productMax} product images allowed.`;
      errEl.hidden = false;
      return;
    }

    const payload = {
      name,
      slug: slugify(slugIn.value || name),
      category: contentEl.querySelector("#pe-cat").value,
      price,
      baseOptionLabel: contentEl.querySelector("#pe-base-label").value.trim(),
      shortDescription: contentEl.querySelector("#pe-short").value.trim(),
      fullDescription: contentEl.querySelector("#pe-full").value.trim(),
      description: contentEl.querySelector("#pe-full").value.trim(),
      images,
      published: contentEl.querySelector("#pe-published").checked,
      featured: contentEl.querySelector("#pe-featured").checked,
      newArrival: contentEl.querySelector("#pe-new").checked,
      bestSeller: contentEl.querySelector("#pe-best").checked,
      sortOrder: parseInt(contentEl.querySelector("#pe-order").value, 10) || 0,
      updatedAt: serverTimestamp(),
    };

    const btn = contentEl.querySelector("#pe-save-btn");
    btn.disabled = true;
    try {
      if (productId) {
        await updateDoc(doc(db, "products", productId), payload);
        showToast("Product updated", "success");
      } else {
        const ref = await addDoc(collection(db, "products"), {
          ...payload,
          variantCount: 0,
          hasVariants: false,
          createdAt: serverTimestamp(),
        });
        productId = ref.id;
        window.history.replaceState({}, "", `product-editor.html?id=${encodeURIComponent(productId)}`);
        contentEl.querySelector("#pe-heading").textContent = "Edit Product";
        btn.textContent = "Save Changes";
        contentEl.querySelector("#add-variant-btn").disabled = false;
        showToast("Product created! You can now add replacement variants.", "success");
      }
    } catch (err) {
      errEl.textContent = friendlyFirestoreError(err);
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
}

initProductEditor();
