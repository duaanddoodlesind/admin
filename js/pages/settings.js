/**
 * Website Settings controller (`settings.html`).
 * Reads and writes the single shared `settings/public` Firestore document.
 * NEVER invents a UPI ID — shows setup-required warning if blank.
 */
import { DEFAULT_SHIPPING_CHARGE, DEFAULT_STORE_NAME } from "../config.js";
import { db, doc, getDoc, setDoc, serverTimestamp } from "../firebase.js";
import { esc, friendlyFirestoreError, showToast } from "../utils.js";
import { ICONS } from "../../assets/icons.js";
import { bootAdminShell } from "../components/shell.js";
import { createImageUploader } from "../components/uploader.js";

async function initSettings() {
  const { contentEl } = await bootAdminShell({ title: "Website Settings" });

  let s = {};
  try {
    const snap = await getDoc(doc(db, "settings", "public"));
    s = snap.exists() ? snap.data() || {} : {};
  } catch (err) {
    contentEl.innerHTML = `<div class="notice notice--danger">${ICONS.warning}<span>${esc(friendlyFirestoreError(err))}</span></div>`;
    return;
  }

  const upiMissing = !String(s.upiId || "").trim();

  contentEl.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Website Settings</h1>
        <p>Centralized settings saved to <span class="mono">settings/public</span> and shared immediately with the customer website.</p>
      </div>
    </div>

    ${
      upiMissing
        ? `<div class="notice notice--warn">${ICONS.warning}<span><strong>Setup required:</strong> No UPI ID is configured yet. Enter your real fixed UPI ID below so checkout QR generation uses the right account.</span></div>`
        : ""
    }

    <form id="settings-form" class="form-stack">
      <div class="grid-2">
        <section class="card form-stack">
          <h2 class="text-md">Payment &amp; Shipping</h2>
          <div class="field">
            <label for="s-upi">Fixed UPI ID <span class="req">*</span></label>
            <input id="s-upi" class="input" value="${esc(s.upiId || "")}" placeholder="yourname@okbank" required>
            <span class="field-hint">Never leave blank or use a fake UPI ID. Used to generate local order-specific QR codes.</span>
          </div>
          <div class="field">
            <label for="s-payee">UPI Payee Display Name</label>
            <input id="s-payee" class="input" value="${esc(s.upiPayeeName || DEFAULT_STORE_NAME)}" placeholder="Dua and Doodles">
          </div>
          <div class="field">
            <label for="s-ship">Shipping Charge (₹) <span class="req">*</span></label>
            <input id="s-ship" class="input" type="number" min="0" step="1" required value="${esc(s.shippingCharge ?? DEFAULT_SHIPPING_CHARGE)}">
            <span class="field-hint">Default is ₹100. Customer checkout reads this value live from Firestore.</span>
          </div>
        </section>

        <section class="card form-stack">
          <h2 class="text-md">Contact &amp; Socials</h2>
          <div class="field">
            <label for="s-wa">WhatsApp Number (with country code)</label>
            <input id="s-wa" class="input" inputmode="numeric" value="${esc(s.whatsappNumber || "")}" placeholder="919876543210">
            <span class="field-hint">Customers are redirected here after UPI payment to attach their screenshot.</span>
          </div>
          <div class="field">
            <label for="s-email">Contact Email</label>
            <input id="s-email" class="input" type="email" value="${esc(s.email || "")}" placeholder="duaanddoodles.ind@gmail.com">
          </div>
          <div class="field">
            <label for="s-mobile">Contact Mobile</label>
            <input id="s-mobile" class="input" value="${esc(s.mobile || "")}" placeholder="Optional display number">
          </div>
          <div class="form-grid-2">
            <div class="field"><label for="s-ig-url">Instagram URL</label><input id="s-ig-url" class="input" value="${esc(s.instagramUrl || "")}" placeholder="https://instagram.com/..."></div>
            <div class="field"><label for="s-ig-handle">Instagram Handle</label><input id="s-ig-handle" class="input" value="${esc(s.instagramHandle || "")}" placeholder="@duaanddoodles"></div>
          </div>
        </section>
      </div>

      <section class="card form-stack">
        <h2 class="text-md">Brand &amp; Storefront Content</h2>
        <div class="form-grid-2">
          <div class="field">
            <label for="s-name">Store Name</label>
            <input id="s-name" class="input" value="${esc(s.storeName || DEFAULT_STORE_NAME)}">
          </div>
          <div class="field">
            <label for="s-announce">Announcement Bar Text</label>
            <input id="s-announce" class="input" value="${esc(s.announcement || "")}" placeholder="Leave empty to hide bar">
          </div>
        </div>
        <div class="field">
          <label for="s-about">Brand Introduction / About Text</label>
          <textarea id="s-about" class="textarea" style="min-height:104px" placeholder="Authentic brand introduction shown on homepage and About page">${esc(s.aboutText || "")}</textarea>
        </div>
        <div class="field">
          <label for="s-footer">Footer Short Tagline</label>
          <input id="s-footer" class="input" value="${esc(s.footerTagline || "")}">
        </div>
        <div class="field">
          <label>Optional Logo Override</label>
          <div id="s-logo-up"></div>
        </div>
      </section>

      <section class="card form-stack">
        <h2 class="text-md">Store Policies</h2>
        <div class="field"><label for="s-pol-ship">Shipping Policy</label><textarea id="s-pol-ship" class="textarea">${esc(s.shippingPolicy || "")}</textarea></div>
        <div class="field"><label for="s-pol-ret">Returns &amp; Cancellations Policy</label><textarea id="s-pol-ret" class="textarea">${esc(s.returnsPolicy || "")}</textarea></div>
        <div class="field"><label for="s-pol-priv">Privacy Policy</label><textarea id="s-pol-priv" class="textarea">${esc(s.privacyPolicy || "")}</textarea></div>
      </section>

      <div id="s-err" class="field-error" hidden></div>
      <div>
        <button type="submit" class="btn btn-primary" id="s-save-btn">Save Website Settings</button>
      </div>
    </form>
  `;

  const logoUp = createImageUploader({
    container: contentEl.querySelector("#s-logo-up"),
    initialImages: s.logoUrl ? [s.logoUrl] : [],
    max: 1,
    folder: "dua-and-doodles/brand",
    label: "Upload logo image (optional)",
  });

  contentEl.querySelector("#settings-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = contentEl.querySelector("#s-err");
    errEl.hidden = true;
    if (logoUp.isUploading()) {
      errEl.textContent = "Wait for logo upload to finish.";
      errEl.hidden = false;
      return;
    }
    const shipVal = Number(contentEl.querySelector("#s-ship").value);
    if (!Number.isFinite(shipVal) || shipVal < 0) {
      errEl.textContent = "Enter a valid shipping charge.";
      errEl.hidden = false;
      return;
    }

    const logoEntry = logoUp.getImages()[0] || null;
    const payload = {
      upiId: contentEl.querySelector("#s-upi").value.trim(),
      upiPayeeName: contentEl.querySelector("#s-payee").value.trim() || DEFAULT_STORE_NAME,
      shippingCharge: shipVal,
      whatsappNumber: contentEl.querySelector("#s-wa").value.replace(/\D/g, ""),
      email: contentEl.querySelector("#s-email").value.trim(),
      mobile: contentEl.querySelector("#s-mobile").value.trim(),
      instagramUrl: contentEl.querySelector("#s-ig-url").value.trim(),
      instagramHandle: contentEl.querySelector("#s-ig-handle").value.trim(),
      storeName: contentEl.querySelector("#s-name").value.trim() || DEFAULT_STORE_NAME,
      announcement: contentEl.querySelector("#s-announce").value.trim(),
      aboutText: contentEl.querySelector("#s-about").value.trim(),
      footerTagline: contentEl.querySelector("#s-footer").value.trim(),
      logoUrl: logoEntry ? logoEntry.secureUrl : "",
      shippingPolicy: contentEl.querySelector("#s-pol-ship").value.trim(),
      returnsPolicy: contentEl.querySelector("#s-pol-ret").value.trim(),
      privacyPolicy: contentEl.querySelector("#s-pol-priv").value.trim(),
      updatedAt: serverTimestamp(),
    };

    const btn = contentEl.querySelector("#s-save-btn");
    btn.disabled = true;
    try {
      await setDoc(doc(db, "settings", "public"), payload, { merge: true });
      showToast("Website settings saved", "success");
    } catch (err) {
      errEl.textContent = friendlyFirestoreError(err);
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
}

initSettings();
