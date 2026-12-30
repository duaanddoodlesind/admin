/**
 * Cloudinary direct unsigned upload service for Admin Panel.
 * IMPORTANT: Never expose Cloudinary API secrets or call delete endpoints from browser code.
 * Removing an image from Firestore removes its website reference ONLY; delete unused assets
 * manually in the Cloudinary dashboard or through a signed backend endpoint.
 */
import { CLOUDINARY_CONFIG } from "../config.js";

const inFlight = new Set();

export function validateImageFile(file) {
  if (!file) return "No file selected.";
  const type = String(file.type || "").toLowerCase();
  const extOk = /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || "");
  if (!CLOUDINARY_CONFIG.allowedTypes.includes(type) && !extOk) {
    return `"${file.name}" is not a supported image format (JPG, PNG, or WebP).`;
  }
  if (file.size > CLOUDINARY_CONFIG.maxFileBytes) {
    return `"${file.name}" exceeds the 8 MB limit.`;
  }
  return null;
}

export function uploadImage(file, { folder = "dua-and-doodles", onProgress } = {}) {
  const err = validateImageFile(file);
  if (err) return Promise.reject(new Error(err));

  const dedupeKey = `${file.name}_${file.size}_${file.lastModified}_${folder}`;
  if (inFlight.has(dedupeKey)) {
    return Promise.reject(new Error(`"${file.name}" is already uploading.`));
  }
  inFlight.add(dedupeKey);

  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", CLOUDINARY_CONFIG.uploadPreset);
    if (folder) fd.append("folder", folder);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", CLOUDINARY_CONFIG.uploadEndpoint);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === "function") {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      inFlight.delete(dedupeKey);
      try {
        const data = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          resolve({
            url: data.secure_url,
            secureUrl: data.secure_url,
            publicId: data.public_id || "",
          });
        } else {
          reject(new Error(data?.error?.message || "Cloudinary upload failed."));
        }
      } catch {
        reject(new Error("Unexpected response from Cloudinary."));
      }
    };

    xhr.onerror = () => {
      inFlight.delete(dedupeKey);
      reject(new Error("Network error during image upload."));
    };

    xhr.send(fd);
  });
}
