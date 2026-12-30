/**
 * Flexible Banner management controller (`banners.html`).
 * Supports unlimited banner entries, desktop + optional mobile images,
 * text overlay fields, destination link, display order, and active toggle.
 */
import { db, collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp } from "../firebase.js";
import { esc, optimizeImageUrl, friendlyFirestoreError, showToast } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell, openModalEl, closeModalEl, confirmAction } from "../components/shell.js";
import { createImageUploader } from "../components/uploader.js";

async function initBanners() {
  const { contentEl, topbarActionsEl } = await bootAdminShell({ title: "Banners" });
  topbarActionsEl.innerHTML = `<button type="button" class="btn btn-primary btn-sm" id="top-add-banner">${ICONS.plus}<span>Add Banner</span></button>`;

  let banners = [];
  const load = async () => {
    const snap = await getDocs(collection(db, "banners"));
    banners = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(a.sortOrder ?? 999) - Number(b.sortOrder ?? 999));
  };

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Homepage Banners</h1>
        <p>Add unlimited hero banners with flexible fields. Order controls carousel sequence.</p>
      </div>
      <div class="page-header-actions">
        <button type="button" class="btn btn-primary btn-sm" id="add-banner-btn">${ICONS.plus}<span>Add Banner</span></button>
      </div>
    </div>
    <div id="banners-mount"></div>

    <div class="modal-overlay" id="banner-modal" role="dialog" aria-modal="true" aria-labelledby="bm-title" hidden>
      <div class="modal-dialog">
        <div class="modal-head">
          <h2 id="bm-title">Banner</h2>
          <button type="button" class="icon-btn" id="bm-close" aria-label="Close">${ICONS.close}</button>
        </div>
        <form id="banner-form">
          <div class="modal-body">
            <div class="field">
              <label>Desktop / primary banner image <span class="req">*</span></label>
              <div id="b-desktop-up"></div>
            </div>
            <div class="field">
              <label>Mobile banner image (optional)</label>
              <div id="b-mobile-up"></div>
            </div>
            <div class="field"><label for="b-title">Heading / overlay title (optional)</label><input id="b-title" class="input" placeholder="Leave blank for pure artwork banners"></div>
            <div class="field"><label for="b-sub">Subtitle (optional)</label><input id="b-sub" class="input"></div>
            <div class="form-grid-2">
              <div class="field"><label for="b-cta">Button text (optional)</label><input id="b-cta" class="input" placeholder="e.g. Shop Now"></div>
              <div class="field"><label for="b-link">Destination URL / path</label><input id="b-link" class="input" placeholder="shop.html"></div>
            </div>
            <div class="form-grid-2">
              <div class="field"><label for="b-alt">Image alt text</label><input id="b-alt" class="input" placeholder="Describe the banner"></div>
              <div class="field"><label for="b-order">Sort order</label><input id="b-order" class="input" type="number" value="0"></div>
            </div>
            <label class="checkbox-row"><input type="checkbox" id="b-active" checked> Active (visible on homepage)</label>
            <div id="b-err" class="field-error" hidden></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn btn-sm" id="bm-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm" id="bm-save">Save Banner</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const modal = contentEl.querySelector("#banner-modal");
  let desktopUp = null;
  let mobileUp = null;
  let editingId = null;

  const draw = () => {
    const mount = contentEl.querySelector("#banners-mount");
    if (!banners.length) {
      mount.innerHTML = `<div class="empty-state">${ICONS.banners}<h3>No banners uploaded</h3><p>Add hero banners anytime. While empty, the storefront displays the clean brand hero with your logo.</p></div>`;
      return;
    }
    mount.innerHTML = `<div class="media-grid">${banners
      .map(
        (b) => `<article class="media-card">
          <div class="media-card-img"><img src="${esc(optimizeImageUrl(b.image || b.desktopImage, 640))}" alt="${esc(b.alt || b.title || "Banner")}" loading="lazy"></div>
          <div class="media-card-body">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <strong class="text-sm">${esc(b.title || b.alt || "Artwork Banner")}</strong>
              <span class="badge ${b.active !== false ? "badge--success" : ""}">${b.active !== false ? "Active" : "Inactive"}</span>
            </div>
            <div class="text-xs muted">Order ${Number(b.sortOrder ?? 0)} ${b.link ? `· Links to ${esc(b.link)}` : ""}</div>
            <div class="media-card-actions">
              <button type="button" class="btn btn-sm" data-edit-b="${esc(b.id)}">${ICONS.edit}<span>Edit</span></button>
              <button type="button" class="btn btn-sm" data-toggle-b="${esc(b.id)}">${b.active !== false ? "Hide" : "Activate"}</button>
              <button type="button" class="btn btn-danger btn-sm" data-del-b="${esc(b.id)}">${ICONS.trash}</button>
            </div>
          </div>
        </article>`
      )
      .join("")}</div>`;

    mount.querySelectorAll("[data-edit-b]").forEach((btn) => {
      btn.onclick = () => openModal(banners.find((x) => x.id === btn.dataset.editB));
    });
    mount.querySelectorAll("[data-toggle-b]").forEach((btn) => {
      btn.onclick = async () => {
        const b = banners.find((x) => x.id === btn.dataset.toggleB);
        if (!b) return;
        const next = b.active === false;
        try {
          await updateDoc(doc(db, "banners", b.id), { active: next, published: next, updatedAt: serverTimestamp() });
          b.active = next;
          showToast(next ? "Banner activated" : "Banner hidden", "success");
          draw();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      };
    });
    mount.querySelectorAll("[data-del-b]").forEach((btn) => {
      btn.onclick = async () => {
        const b = banners.find((x) => x.id === btn.dataset.delB);
        if (!b) return;
        const ok = await confirmAction({
          title: "Delete Banner",
          message: "Remove this banner from the homepage? (Cloudinary asset remains until manually cleaned up.)",
          confirmText: "Delete",
          danger: true,
        });
        if (!ok.ok) return;
        try {
          await deleteDoc(doc(db, "banners", b.id));
          banners = banners.filter((x) => x.id !== b.id);
          showToast("Banner deleted", "success");
          draw();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      };
    });
  };

  const openModal = (b = null) => {
    editingId = b?.id || null;
    contentEl.querySelector("#bm-title").textContent = b ? "Edit Banner" : "Add Banner";
    contentEl.querySelector("#b-title").value = b?.title || "";
    contentEl.querySelector("#b-sub").value = b?.subtitle || "";
    contentEl.querySelector("#b-cta").value = b?.ctaText || "";
    contentEl.querySelector("#b-link").value = b?.link || "";
    contentEl.querySelector("#b-alt").value = b?.alt || "";
    contentEl.querySelector("#b-order").value = b?.sortOrder ?? banners.length;
    contentEl.querySelector("#b-active").checked = b ? b.active !== false : true;
    contentEl.querySelector("#b-err").hidden = true;

    desktopUp = createImageUploader({
      container: contentEl.querySelector("#b-desktop-up"),
      initialImages: b?.image ? [b.image] : [],
      max: 1,
      folder: "dua-and-doodles/banners",
      label: "Upload desktop banner image",
    });
    mobileUp = createImageUploader({
      container: contentEl.querySelector("#b-mobile-up"),
      initialImages: b?.mobileImage ? [b.mobileImage] : [],
      max: 1,
      folder: "dua-and-doodles/banners/mobile",
      label: "Upload optional mobile image",
    });

    openModalEl(modal);
  };

  contentEl.querySelector("#add-banner-btn").onclick = () => openModal(null);
  topbarActionsEl.querySelector("#top-add-banner").onclick = () => openModal(null);
  contentEl.querySelector("#bm-close").onclick = () => closeModalEl(modal);
  contentEl.querySelector("#bm-cancel").onclick = () => closeModalEl(modal);

  contentEl.querySelector("#banner-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = contentEl.querySelector("#b-err");
    errEl.hidden = true;
    if (desktopUp.isUploading() || mobileUp.isUploading()) {
      errEl.textContent = "Wait for image uploads to finish.";
      errEl.hidden = false;
      return;
    }
    const img = desktopUp.getImages()[0];
    if (!img) {
      errEl.textContent = "Please upload a primary banner image.";
      errEl.hidden = false;
      return;
    }
    const active = contentEl.querySelector("#b-active").checked;
    const payload = {
      image: img,
      mobileImage: mobileUp.getImages()[0] || null,
      title: contentEl.querySelector("#b-title").value.trim(),
      subtitle: contentEl.querySelector("#b-sub").value.trim(),
      ctaText: contentEl.querySelector("#b-cta").value.trim(),
      link: contentEl.querySelector("#b-link").value.trim(),
      alt: contentEl.querySelector("#b-alt").value.trim(),
      sortOrder: parseInt(contentEl.querySelector("#b-order").value, 10) || 0,
      active,
      published: active,
      updatedAt: serverTimestamp(),
    };

    const btn = contentEl.querySelector("#bm-save");
    btn.disabled = true;
    try {
      if (editingId) {
        await updateDoc(doc(db, "banners", editingId), payload);
        showToast("Banner updated", "success");
      } else {
        await addDoc(collection(db, "banners"), { ...payload, createdAt: serverTimestamp() });
        showToast("Banner added", "success");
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

initBanners();
