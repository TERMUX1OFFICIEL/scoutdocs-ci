const crypto = require("crypto");
const {
  noStore,
  reply,
  methodOnly,
  isConfigured,
  constantTimeEqual,
} = require("./lib/supabase");

const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;

module.exports = (request, response) => {
  noStore(response);
  if (methodOnly(request, response, "POST")) return;
  if (!isConfigured())
    return reply(response, 503, { error: "Le service n'est pas configuré." });

  const clientKey = String(
    request.headers["x-forwarded-for"] || request.socket.remoteAddress || "unknown",
  ).split(",")[0].trim();
  const now = Date.now();
  const state = attempts.get(clientKey);
  if (state && state.expiresAt > now && state.count >= MAX_ATTEMPTS)
    return reply(response, 429, { error: "Trop de tentatives. Réessayez dans quelques minutes." });
  if (state && state.expiresAt <= now) attempts.delete(clientKey);

  const code = request.body && request.body.code;
  if (!constantTimeEqual(code, process.env.ADMIN_ACCESS_CODE)) {
    const current = attempts.get(clientKey);
    attempts.set(clientKey, {
      count: (current && current.expiresAt > now ? current.count : 0) + 1,
      expiresAt: now + WINDOW_MS,
    });
    return reply(response, 401, { error: "Accès refusé." });
  }

  attempts.delete(clientKey);
  const session = crypto.randomUUID();
  const proof = crypto.createHmac("sha256", process.env.ADMIN_ACCESS_CODE)
    .update(`${session}:${code}`).digest("hex");
  reply(response, 200, { session, proof });
};
