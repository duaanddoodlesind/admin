/**
 * Admin Authentication Gate — Google Sign-In ONLY.
 * Strictly allows ONLY verified Google account `duaanddoodles.ind@gmail.com`.
 * Any unauthorized account is IMMEDIATELY signed out.
 * NOTE: Firestore Security Rules must enforce this exact same allowlist server-side.
 */
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
} from "../firebase.js";
import { AUTHORIZED_ADMIN_EMAIL } from "../config.js";

export function isAuthorizedAdmin(user) {
  if (!user) return false;
  const email = String(user.email || "").trim().toLowerCase();
  return user.emailVerified === true && email === AUTHORIZED_ADMIN_EMAIL.toLowerCase();
}

export async function signInAdminWithGoogle() {
  try {
    const res = await signInWithPopup(auth, googleProvider);
    if (!isAuthorizedAdmin(res.user)) {
      await signOut(auth);
      const err = new Error(
        `Access denied. "${res.user?.email || "This account"}" is not authorized to access the Dua and Doodles Admin Panel.`
      );
      err.code = "admin/unauthorized-email";
      throw err;
    }
    return res.user;
  } catch (err) {
    if (err?.code === "auth/popup-blocked" || err?.code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signOutAdmin() {
  await signOut(auth);
}

/**
 * Checks redirect results and resolves with the authorized admin User,
 * or signs out unauthorized users and redirects to index.html?error=unauthorized.
 */
export function requireAdminSession() {
  return new Promise((resolve) => {
    getRedirectResult(auth).catch(() => {});
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribe();
      if (!user) {
        window.location.replace("index.html");
        return;
      }
      if (!isAuthorizedAdmin(user)) {
        await signOut(auth).catch(() => {});
        window.location.replace("index.html?error=unauthorized");
        return;
      }
      resolve(user);
    });
  });
}

/**
 * Used ONLY on the login page (`index.html`).
 */
export function watchLoginPage(onState) {
  getRedirectResult(auth)
    .then(async (res) => {
      if (res?.user && !isAuthorizedAdmin(res.user)) {
        await signOut(auth);
        onState({ status: "denied", email: res.user.email || "" });
      }
    })
    .catch(() => {});

  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      onState({ status: "signed-out" });
      return;
    }
    if (!isAuthorizedAdmin(user)) {
      const attempted = user.email || "";
      await signOut(auth).catch(() => {});
      onState({ status: "denied", email: attempted });
      return;
    }
    onState({ status: "authorized", user });
  });
}
