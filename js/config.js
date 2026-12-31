/**
 * Dua and Doodles Admin Panel — Shared Configuration
 * Synchronized with Customer Website (`dua-and-doodles` Firebase project).
 * NEVER store service-account keys, Cloudinary secrets, or EmailJS private keys here.
 */

export const AUTHORIZED_ADMIN_EMAIL = "duaanddoodles.ind@gmail.com";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBokrVtqY5Kpyr1Zx7Eq0RVNCaCS52gX9w",
  authDomain: "dua-and-doodles.firebaseapp.com",
  projectId: "dua-and-doodles",
  storageBucket: "dua-and-doodles.firebasestorage.app",
  messagingSenderId: "897015292369",
  appId: "1:897015292369:web:8aaa44482ffc9a4b4f40f0",
  measurementId: "G-MEZH1GXM66",
};

export const CLOUDINARY_CONFIG = {
  cloudName: "dyt6fwvw0",
  uploadEndpoint: "https://api.cloudinary.com/v1_1/dyt6fwvw0/image/upload",
  uploadPreset: "Wb_mobile_products",
  maxFileBytes: 8 * 1024 * 1024,
  allowedTypes: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"],
};

export const EMAILJS_CONFIG = {
  serviceId: "service_t4fqk3k",
  // Sent by Admin Panel ONLY after manual UPI payment verification + order confirmation.
  customerConfirmationTemplateId: "template_wgrpxwf",
  // Sent by Customer Website upon Pending order creation (referenced here for clarity).
  adminNewOrderTemplateId: "template_fvayvfv",
  publicKey: "eGYLReEf8nP5k2z7w",
};

// Fixed primary categories — cannot be added or deleted from Admin Panel.
export const CATEGORIES = [
  { id: "journals-planners", name: "Journals & Planners" },
  { id: "bookmarks", name: "Bookmarks" },
  { id: "notebooks-notepads", name: "Notebooks & Notepads" },
  { id: "sticker-sheets", name: "Sticker Sheets" },
  { id: "keychains", name: "Keychains" },
  { id: "cards", name: "Cards" },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

export const IMAGE_LIMITS = {
  productMax: 5,
  variantMin: 1,
  variantMax: 5,
  reviewMinIfProvided: 2,
};

export const DEFAULT_SHIPPING_CHARGE = 100;
export const DEFAULT_STORE_NAME = "Dua and Doodles";

export const ORDER_STATUSES = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled", "Rejected"];
export const ORDER_FLOW = ["Pending", "Confirmed", "Shipped", "Delivered"];
