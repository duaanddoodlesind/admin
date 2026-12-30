/**
 * Admin Login Page Controller (`index.html`).
 * Google Sign-In ONLY — strictly restricted to verified `duaanddoodles.ind@gmail.com`.
 */
import { AUTHORIZED_ADMIN_EMAIL } from "../config.js";
import { getParam } from "../utils.js";
import { signInAdminWithGoogle, watchLoginPage } from "../services/auth.js";

const btn = document.getElementById("admin-google-btn");
const errBox = document.getElementById("login-error");
const statusText = document.getElementById("login-status");

function showError(msg) {
  errBox.textContent = msg;
  errBox.hidden = false;
}

if (getParam("error") === "unauthorized") {
  showError(`Access denied. Only ${AUTHORIZED_ADMIN_EMAIL} is authorized to access this Admin Panel.`);
}

watchLoginPage(({ status, email }) => {
  if (status === "authorized") {
    statusText.textContent = "Verified — opening dashboard…";
    window.location.replace("dashboard.html");
  } else if (status === "denied") {
    showError(`Access denied for "${email}". You have been signed out automatically.`);
    btn.disabled = false;
    statusText.hidden = true;
  } else {
    btn.disabled = false;
    statusText.hidden = true;
  }
});

btn.addEventListener("click", async () => {
  errBox.hidden = true;
  btn.disabled = true;
  statusText.textContent = "Waiting for Google sign-in…";
  statusText.hidden = false;

  try {
    const user = await signInAdminWithGoogle();
    if (user) {
      statusText.textContent = "Verified — opening dashboard…";
      window.location.replace("dashboard.html");
    }
  } catch (err) {
    statusText.hidden = true;
    btn.disabled = false;
    if (err?.code === "auth/popup-closed-by-user") return;
    if (err?.code === "admin/unauthorized-email") {
      showError(err.message);
      return;
    }
    showError(err?.message || "Could not sign in with Google. Please try again.");
  }
});
