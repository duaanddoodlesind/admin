/**
 * Instagram-style Highlights & Unlimited Stories controller (`highlights.html`).
 * Each highlight has 1 cover image and unlimited story images in `highlights/{id}/stories/{storyId}`.
 */
import { db, collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp } from "../firebase.js";
import { esc, optimizeImageUrl, friendlyFirestoreError, showToast } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell, openModalEl, closeModalEl, confirmAction } from "../components/shell.js";
import { createImageUploader } from "../components/uploader.js";

async function initHighlights() {
  const { contentEl, topbarActionsEl } = await bootAdminShell({ title: "Highlights" });
  topbarActionsEl.innerHTML = `<button type="button" class="btn btn-primary btn-sm" id="top-add-hl">${ICONS.plus}<span>New Highlight</span></button>`;

  let highlights = [];
  const load = async () => {
    const snap = await getDocs(collection(db, "highlights"));
    highlights = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(a.sortOrder ?? 999) - Number(b.sortOrder ?? 999));
  };

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Highlights &amp; Stories</h1>
        <p>Manage Instagram-style story circles shown on the customer homepage (1 cover image, unlimited stories).</p>
      </div>
      <div class="page-header-actions">
        <button type="button" class="btn btn-primary btn-sm" id="add-hl-btn">${ICONS.plus}<span>New Highlight</span></button>
      </div>
    </div>
    <div id="hl-mount"></div>

    <!-- Highlight Metadata Modal -->
    <div class="modal-overlay" id="hl-modal" role="dialog" aria-modal="true" aria-labelledby="hlm-title" hidden>
      <div class="modal-dialog">
        <div class="modal-head">
          <h2 id="hlm-title">Highlight</h2>
          <button type="button" class="icon-btn" id="hlm-close" aria-label="Close">${ICONS.close}</button>
        </div>
        <form id="hl-form">
          <div class="modal-body">
            <div class="form-grid-2">
              <div class="field"><label for="hl-title">Highlight title <span class="req">*</span></label><input id="hl-title" class="input" required placeholder="e.g. Packaging, New Drop"></div>
              <div class="field"><label for="hl-order">Display order</label><input id="hl-order" class="input" type="number" value="0"></div>
            </div>
            <div class="field">
              <label>Cover image (1 image) <span class="req">*</span></label>
              <div id="hl-cover-up"></div>
            </div>
            <label class="checkbox-row"><input type="checkbox" id="hl-active" checked> Active on storefront</label>
            <div id="hl-err" class="field-error" hidden></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn btn-sm" id="hlm-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm" id="hlm-save">Save Highlight</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Stories Manager Modal -->
    <div class="modal-overlay" id="stories-modal" role="dialog" aria-modal="true" aria-labelledby="stm-title" hidden>
      <div class="modal-dialog modal-dialog--wide">
        <div class="modal-head">
          <h2 id="stm-title">Manage Stories</h2>
          <button type="button" class="icon-btn" id="stm-close" aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="modal-body" id="stm-body"></div>
        <div class="modal-foot">
          <button type="button" class="btn btn-sm" id="stm-done">Done</button>
        </div>
      </div>
    </div>
  `;

  const hlModal = contentEl.querySelector("#hl-modal");
  const stModal = contentEl.querySelector("#stories-modal");
  let coverUp = null;
  let editingId = null;

  const draw = () => {
    const mount = contentEl.querySelector("#hl-mount");
    if (!highlights.length) {
      mount.innerHTML = `<div class="empty-state">${ICONS.highlights}<h3>No highlights yet</h3><p>Create story highlights for behind-the-scenes, packaging, or new releases.</p></div>`;
      return;
    }
    mount.innerHTML = `<div class="media-grid">${highlights
      .map(
        (h) => `<article class="media-card">
          <div class="media-card-img media-card-img--square"><img src="${esc(optimizeImageUrl(h.coverImage || h.image, 400))}" alt="${esc(h.title || "Highlight")}" loading="lazy"></div>
          <div class="media-card-body">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <strong class="text-sm">${esc(h.title || "Untitled")}</strong>
              <span class="badge ${h.active !== false ? "badge--success" : ""}">${h.active !== false ? "Active" : "Hidden"}</span>
            </div>
            <div class="text-xs muted">${Number(h.storyCount ?? 0)} story slide(s) · Order ${Number(h.sortOrder ?? 0)}</div>
            <div class="media-card-actions">
              <button type="button" class="btn btn-primary btn-sm" data-stories="${esc(h.id)}">Stories</button>
              <button type="button" class="btn btn-sm" data-edit-hl="${esc(h.id)}">${ICONS.edit}</button>
              <button type="button" class="btn btn-danger btn-sm" data-del-hl="${esc(h.id)}">${ICONS.trash}</button>
            </div>
          </div>
        </article>`
      )
      .join("")}</div>`;

    mount.querySelectorAll("[data-edit-hl]").forEach((b) => {
      b.onclick = () => openHlModal(highlights.find((x) => x.id === b.dataset.editHl));
    });
    mount.querySelectorAll("[data-stories]").forEach((b) => {
      b.onclick = () => openStoriesModal(highlights.find((x) => x.id === b.dataset.stories));
    });
    mount.querySelectorAll("[data-del-hl]").forEach((b) => {
      b.onclick = async () => {
        const h = highlights.find((x) => x.id === b.dataset.delHl);
        if (!h) return;
        const ok = await confirmAction({
          title: "Delete Highlight",
          message: `Delete "${h.title}" and all its story slides?`,
          confirmText: "Delete",
          danger: true,
        });
        if (!ok.ok) return;
        try {
          const sSnap = await getDocs(collection(db, "highlights", h.id, "stories"));
          await Promise.all(sSnap.docs.map((sd) => deleteDoc(sd.ref)));
          await deleteDoc(doc(db, "highlights", h.id));
          highlights = highlights.filter((x) => x.id !== h.id);
          showToast("Highlight deleted", "success");
          draw();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      };
    });
  };

  const openHlModal = (h = null) => {
    editingId = h?.id || null;
    contentEl.querySelector("#hlm-title").textContent = h ? "Edit Highlight" : "New Highlight";
    contentEl.querySelector("#hl-title").value = h?.title || "";
    contentEl.querySelector("#hl-order").value = h?.sortOrder ?? highlights.length;
    contentEl.querySelector("#hl-active").checked = h ? h.active !== false : true;
    contentEl.querySelector("#hl-err").hidden = true;
    coverUp = createImageUploader({
      container: contentEl.querySelector("#hl-cover-up"),
      initialImages: h?.coverImage ? [h.coverImage] : [],
      max: 1,
      folder: "dua-and-doodles/highlights/covers",
      label: "Upload highlight cover image",
    });
    openModalEl(hlModal);
  };

  const openStoriesModal = async (h) => {
    if (!h) return;
    contentEl.querySelector("#stm-title").textContent = `Stories — ${h.title}`;
    const body = contentEl.querySelector("#stm-body");
    body.innerHTML = `<div class="gate-loading" style="min-height:100px"><div class="spinner"></div></div>`;
    openModalEl(stModal);

    const colRef = collection(db, "highlights", h.id, "stories");
    let stories = [];
    const reload = async () => {
      const snap = await getDocs(colRef);
      stories = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => Number(a.sortOrder ?? 999) - Number(b.sortOrder ?? 999));
      await updateDoc(doc(db, "highlights", h.id), { storyCount: stories.length, updatedAt: serverTimestamp() });
      h.storyCount = stories.length;
      draw();
    };

    const renderStories = () => {
      body.innerHTML = `
        <div class="card" style="background:var(--bg-app);display:grid;gap:10px">
          <strong class="text-sm">Add New Story Slides (Unlimited)</strong>
          <div class="field"><label for="st-caption">Caption for next upload (optional)</label><input id="st-caption" class="input" placeholder="Short caption shown at the bottom of the story"></div>
          <div id="st-new-up"></div>
        </div>
        <div class="form-stack" style="gap:8px">
          <strong class="text-sm">Current Stories (${stories.length})</strong>
          ${
            stories.length
              ? stories
                  .map(
                    (s, idx) => `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface)">
                      <img class="table-thumb" src="${esc(optimizeImageUrl(s.image || s.imageUrl, 120))}" alt="">
                      <div style="flex:1;min-width:0">
                        <div class="text-sm" style="font-weight:700">${esc(s.caption || `Slide ${idx + 1}`)}</div>
                        <div class="text-xs muted">Order ${idx + 1}</div>
                      </div>
                      <div style="display:flex;gap:4px">
                        <button type="button" class="btn btn-sm" data-s-up="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                        <button type="button" class="btn btn-sm" data-s-dn="${idx}" ${idx === stories.length - 1 ? "disabled" : ""}>↓</button>
                        <button type="button" class="btn btn-danger btn-sm" data-s-rm="${esc(s.id)}">${ICONS.trash}</button>
                      </div>
                    </div>`
                  )
                  .join("")
              : `<p class="text-xs muted">No story slides yet. Upload images above to add them.</p>`
          }
        </div>
      `;

      const up = createImageUploader({
        container: body.querySelector("#st-new-up"),
        initialImages: [],
        max: Infinity,
        folder: `dua-and-doodles/highlights/${h.id}/stories`,
        label: "Upload story images (auto-adds as slides)",
        onChange: async (imgs) => {
          if (!imgs.length) return;
          const caption = body.querySelector("#st-caption").value.trim();
          try {
            let nextOrder = stories.length;
            for (const img of imgs) {
              await addDoc(colRef, {
                image: img,
                caption,
                active: true,
                sortOrder: nextOrder++,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            up.setImages([]);
            await reload();
            renderStories();
            showToast(`${imgs.length} story slide(s) added`, "success");
          } catch (err) {
            showToast(friendlyFirestoreError(err), "error");
          }
        },
      });

      const swapStories = async (a, b) => {
        try {
          await Promise.all([
            updateDoc(doc(colRef, stories[a].id), { sortOrder: b }),
            updateDoc(doc(colRef, stories[b].id), { sortOrder: a }),
          ]);
          await reload();
          renderStories();
        } catch (err) {
          showToast(friendlyFirestoreError(err), "error");
        }
      };

      body.querySelectorAll("[data-s-up]").forEach((btn) => {
        btn.onclick = () => {
          const i = Number(btn.dataset.sUp);
          if (i > 0) swapStories(i, i - 1);
        };
      });
      body.querySelectorAll("[data-s-dn]").forEach((btn) => {
        btn.onclick = () => {
          const i = Number(btn.dataset.sDn);
          if (i < stories.length - 1) swapStories(i, i + 1);
        };
      });
      body.querySelectorAll("[data-s-rm]").forEach((btn) => {
        btn.onclick = async () => {
          try {
            await deleteDoc(doc(colRef, btn.dataset.sRm));
            await reload();
            renderStories();
            showToast("Story removed", "success");
          } catch (err) {
            showToast(friendlyFirestoreError(err), "error");
          }
        };
      });
    };

    try {
      await reload();
      renderStories();
    } catch (err) {
      body.innerHTML = `<div class="notice notice--danger">${esc(friendlyFirestoreError(err))}</div>`;
    }
  };

  contentEl.querySelector("#add-hl-btn").onclick = () => openHlModal(null);
  topbarActionsEl.querySelector("#top-add-hl").onclick = () => openHlModal(null);
  contentEl.querySelector("#hlm-close").onclick = () => closeModalEl(hlModal);
  contentEl.querySelector("#hlm-cancel").onclick = () => closeModalEl(hlModal);
  contentEl.querySelector("#stm-close").onclick = () => closeModalEl(stModal);
  contentEl.querySelector("#stm-done").onclick = () => closeModalEl(stModal);

  contentEl.querySelector("#hl-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = contentEl.querySelector("#hl-err");
    errEl.hidden = true;
    if (coverUp.isUploading()) {
      errEl.textContent = "Wait for cover image upload to finish.";
      errEl.hidden = false;
      return;
    }
    const cover = coverUp.getImages()[0];
    if (!cover) {
      errEl.textContent = "Please upload a cover image.";
      errEl.hidden = false;
      return;
    }
    const active = contentEl.querySelector("#hl-active").checked;
    const payload = {
      title: contentEl.querySelector("#hl-title").value.trim(),
      coverImage: cover,
      sortOrder: parseInt(contentEl.querySelector("#hl-order").value, 10) || 0,
      active,
      published: active,
      updatedAt: serverTimestamp(),
    };
    const btn = contentEl.querySelector("#hlm-save");
    btn.disabled = true;
    try {
      if (editingId) {
        await updateDoc(doc(db, "highlights", editingId), payload);
        showToast("Highlight updated", "success");
      } else {
        await addDoc(collection(db, "highlights"), { ...payload, storyCount: 0, createdAt: serverTimestamp() });
        showToast("Highlight created", "success");
      }
      await load();
      draw();
      closeModalEl(hlModal);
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

initHighlights();
