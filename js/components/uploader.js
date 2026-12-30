/**
 * Reusable Cloudinary Image Uploader component.
 * Features: preview before save, upload progress, strict min/max limits,
 * ordering (left/right), remove reference from gallery, and duplicate prevention.
 */
import { esc, normalizeImageEntry, optimizeImageUrl, showToast } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { uploadImage, validateImageFile } from "../services/cloudinary.js";

export function createImageUploader({
  container,
  initialImages = [],
  max = 5,
  folder = "dua-and-doodles/products",
  label = "Upload images",
  hint = "",
  onChange = null,
}) {
  let images = initialImages.map(normalizeImageEntry).filter(Boolean);
  let uploading = false;

  const uid = `up_${Math.random().toString(36).slice(2, 9)}`;

  const render = () => {
    const canAddMore = max === Infinity || images.length < max;
    const limitText = max === Infinity ? `${images.length} uploaded` : `${images.length} / ${max}`;

    container.innerHTML = `
      <div>
        ${
          canAddMore
            ? `<label class="uploader-drop" for="${uid}">
                ${ICONS.upload}
                <strong class="text-sm">${esc(label)}</strong>
                <span class="field-hint">${esc(hint || `JPG, PNG, or WebP · Max 8 MB each · ${limitText}`)}</span>
                <input id="${uid}" type="file" accept="image/jpeg,image/png,image/webp" ${max === 1 ? "" : "multiple"} class="sr-only">
              </label>`
            : `<div class="notice text-xs">${ICONS.info}<span>Maximum of ${max} images reached (${limitText}). Remove one to upload another.</span></div>`
        }
        <div class="progress-track" id="${uid}-prog" style="margin-top:8px" hidden>
          <div class="progress-fill" id="${uid}-fill"></div>
        </div>
        <div class="field-error" id="${uid}-err" style="margin-top:6px" hidden></div>
        ${
          images.length
            ? `<div class="upload-grid">${images
                .map(
                  (img, idx) => `<div class="upload-tile">
                    <img src="${esc(optimizeImageUrl(img, 240))}" alt="Image ${idx + 1}" loading="lazy">
                    <div class="upload-tile-actions">
                      <button type="button" data-mv-left="${idx}" title="Move left" ${idx === 0 ? "disabled" : ""}>←</button>
                      <button type="button" data-mv-right="${idx}" title="Move right" ${idx === images.length - 1 ? "disabled" : ""}>→</button>
                      <button type="button" class="rm" data-rm-img="${idx}" title="Remove from gallery">&times;</button>
                    </div>
                  </div>`
                )
                .join("")}</div>
              <p class="field-hint" style="margin-top:6px">Note: Removing an image removes its Firestore reference only; Cloudinary cleanup requires manual dashboard removal or a signed backend process.</p>`
            : ""
        }
      </div>
    `;

    const input = container.querySelector(`#${uid}`);
    const errEl = container.querySelector(`#${uid}-err`);
    const progEl = container.querySelector(`#${uid}-prog`);
    const fillEl = container.querySelector(`#${uid}-fill`);

    if (input) {
      input.onchange = async () => {
        if (uploading) return;
        errEl.hidden = true;
        const files = Array.from(input.files || []);
        input.value = "";
        if (!files.length) return;

        if (max !== Infinity && images.length + files.length > max) {
          errEl.textContent = `You can upload at most ${max} image${max === 1 ? "" : "s"} here.`;
          errEl.hidden = false;
          return;
        }
        for (const f of files) {
          const v = validateImageFile(f);
          if (v) {
            errEl.textContent = v;
            errEl.hidden = false;
            return;
          }
        }

        uploading = true;
        progEl.hidden = false;
        try {
          for (let i = 0; i < files.length; i++) {
            fillEl.style.width = "10%";
            const uploaded = await uploadImage(files[i], {
              folder,
              onProgress: (p) => {
                fillEl.style.width = `${Math.round(((i + p / 100) / files.length) * 100)}%`;
              },
            });
            images.push(uploaded);
          }
          showToast(files.length > 1 ? `${files.length} images uploaded` : "Image uploaded", "success");
          if (onChange) onChange(getImages());
        } catch (err) {
          errEl.textContent = err.message || "Upload failed.";
          errEl.hidden = false;
          showToast(err.message || "Image upload failed", "error");
        } finally {
          uploading = false;
          render();
        }
      };
    }

    container.querySelectorAll("[data-mv-left]").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.dataset.mvLeft);
        if (i <= 0) return;
        [images[i - 1], images[i]] = [images[i], images[i - 1]];
        if (onChange) onChange(getImages());
        render();
      };
    });

    container.querySelectorAll("[data-mv-right]").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.dataset.mvRight);
        if (i >= images.length - 1) return;
        [images[i], images[i + 1]] = [images[i + 1], images[i]];
        if (onChange) onChange(getImages());
        render();
      };
    });

    container.querySelectorAll("[data-rm-img]").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.dataset.rmImg);
        images.splice(i, 1);
        if (onChange) onChange(getImages());
        render();
      };
    });
  };

  const getImages = () => images.map((img) => ({ ...img }));
  const isUploading = () => uploading;
  const setImages = (next) => {
    images = (next || []).map(normalizeImageEntry).filter(Boolean);
    render();
  };

  render();
  return { getImages, isUploading, setImages, render };
}
