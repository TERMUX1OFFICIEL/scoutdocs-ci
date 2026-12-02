const crypto = require("crypto");
const {
  noStore,
  reply,
  methodOnly,
  supabase,
  config,
  safeName,
  authorize,
  isConfigured,
} = require("./lib/supabase");

const MAX_PDF_SIZE = 20 * 1024 * 1024;

module.exports = async (request, response) => {
  noStore(response);
  if (methodOnly(request, response, "POST")) return;
  if (!authorize(request, response, { admin: true })) return;
  if (!isConfigured())
    return reply(response, 503, { error: "Le service n'est pas configuré." });

  const { name, size, contentType } = request.body || {};
  const filename = safeName(name);
  if (
    !filename ||
    !Number.isSafeInteger(size) ||
    size < 5 ||
    size > MAX_PDF_SIZE ||
    !["application/pdf", ""].includes(contentType)
  )
    return reply(response, 400, { error: "Fichier non autorisé." });

  const path = `${Date.now()}-${crypto.randomBytes(16).toString("hex")}-${filename}`;
  try {
    const { bucket } = config();
    const { data, error } = await supabase()
      .storage.from(bucket)
      .createSignedUploadUrl(path, { upsert: false });
    if (error) throw error;
    reply(response, 200, { bucket, path: data.path, token: data.token });
  } catch (error) {
    reply(response, 500, {
      error: "Impossible de préparer l’envoi sécurisé.",
      detail: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};
