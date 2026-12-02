const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const noStore = (response) => {
  response.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private",
  );
  response.setHeader("Pragma", "no-cache");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'",
  );
};

const reply = (response, status, payload) =>
  response.status(status).json(payload);

const methodOnly = (request, response, allowed) => {
  if (request.method === allowed) return false;
  response.setHeader("Allow", allowed);
  reply(response, 405, { error: "Méthode non autorisée." });
  return true;
};

const config = () => ({
  url: process.env.SUPABASE_URL,
  key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  bucket: process.env.SUPABASE_BUCKET_NAME || "scoutdocs-receipts",
});

const supabase = () => {
  const { url, key } = config();
  if (!url || !key) throw new Error("Le service n'est pas configuré.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
};

const safeName = (value) => {
  if (typeof value !== "string") return null;
  const filename = value
    .normalize("NFKC")
    .split(/[\\/]/)
    .pop()
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "");
  if (
    !filename ||
    filename.length > 160 ||
    !filename.toLowerCase().endsWith(".pdf")
  )
    return null;
  return filename;
};

const safeObjectKey = (value) =>
  typeof value === "string" &&
  /^\d+-[a-f0-9]{32}-[\p{L}\p{N}._ -]{1,160}\.pdf$/iu.test(
    value,
  )
    ? value
    : null;
const displayName = (key) =>
  safeObjectKey(key)?.replace(/^\d+-[a-f0-9]{32}-/i, "") || null;

const constantTimeEqual = (left, right) => {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer)
  );
};

const hasAdmin = (request) =>
  constantTimeEqual(
    request.headers["x-admin-code"],
    process.env.ADMIN_ACCESS_CODE,
  );
const viewToken = (request) => {
  const expected = process.env.VIEW_LINK_TOKEN;
  return Boolean(
    expected &&
    expected.length >= 64 &&
    constantTimeEqual(request.headers["x-viewer-token"], expected),
  );
};

const isConfigured = () =>
  Boolean(
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(
      process.env.SUPABASE_URL || "",
    ) &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.SUPABASE_ANON_KEY &&
    (process.env.SUPABASE_BUCKET_NAME || "scoutdocs-receipts") ===
      "scoutdocs-receipts" &&
    process.env.ADMIN_ACCESS_CODE &&
    process.env.ADMIN_ACCESS_CODE.length >= 12 &&
    process.env.VIEW_LINK_TOKEN &&
    process.env.VIEW_LINK_TOKEN.length >= 64,
  );

const validAdminSession = (request) => {
  const adminCode = request.headers["x-admin-code"];
  const session = request.headers["x-admin-session"];
  const proof = request.headers["x-admin-session-proof"];
  if (!hasAdmin(request) || typeof session !== "string" || !/^[a-f0-9-]{36}$/i.test(session) || typeof proof !== "string") return false;
  const expected = crypto.createHmac("sha256", process.env.ADMIN_ACCESS_CODE).update(`${session}:${adminCode}`).digest("hex");
  return constantTimeEqual(expected, proof);
};

const authorize = (request, response, { admin = false, session = false } = {}) => {
  if (!session && admin && !hasAdmin(request)) {
    reply(response, 401, { error: "Accès refusé." });
    return false;
  }
  if (session && !validAdminSession(request)) {
    reply(response, 401, { error: "Accès refusé." });
    return false;
  }
  const adminAllowed = hasAdmin(request);
  const viewerAllowed = viewToken(request);
  if (admin && !adminAllowed) {
    reply(response, 401, { error: "Accès refusé." });
    return false;
  }
  if (!admin && !adminAllowed && !viewerAllowed) {
    reply(response, 401, { error: "Lien de consultation invalide." });
    return false;
  }
  return true;
};

const createViewerUrl = (request) => {
  const origin = request.headers.origin;
  const host = request.headers["x-forwarded-host"] || request.headers.host;
  const protocol = request.headers["x-forwarded-proto"] || "https";
  const base = origin || `${protocol}://${host}`;
  return `${base.replace(/\/$/, "")}/consultation.html#${encodeURIComponent(process.env.VIEW_LINK_TOKEN)}`;
};

module.exports = {
  noStore,
  reply,
  methodOnly,
  config,
  supabase,
  safeName,
  safeObjectKey,
  displayName,
  hasAdmin,
  viewToken,
  isConfigured,
  authorize,
  createViewerUrl,
};
