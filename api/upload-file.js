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
const hasPdfSignature = (buffer) => buffer.subarray(0, 5).toString("ascii") === "%PDF-";

module.exports = async (request, response) => {
  noStore(response);
  if (methodOnly(request, response, "POST")) return;
  if (!authorize(request, response, { admin: true, session: true })) return;
  if (!isConfigured())
    return reply(response, 503, { error: "Le service n'est pas configuré." });

  let filename;
  try { filename = safeName(decodeURIComponent(request.headers["x-file-name"] || "")); }
  catch { return reply(response, 400, { error: "Requête invalide." }); }
  const expectedSize = Number(request.headers["x-file-size"]);
  const operationId = String(request.headers["x-operation-id"] || "");
  const contentHash = request.headers["x-content-sha256"];
  const session = request.headers["x-admin-session"];
  const suppliedProof = request.headers["x-admin-session-proof"];
  const expectedProof = crypto.createHmac("sha256", process.env.ADMIN_ACCESS_CODE || "")
    .update(`${session}:${request.headers["x-admin-code"]}`).digest("hex");
  if (typeof suppliedProof !== "string" || suppliedProof.length !== expectedProof.length || !crypto.timingSafeEqual(Buffer.from(expectedProof), Buffer.from(suppliedProof)))
    return reply(response, 401, { error: "Accès refusé." });
  
  if (!filename || !Number.isSafeInteger(expectedSize) || expectedSize < 5 || expectedSize > MAX_PDF_SIZE || request.headers["content-type"] !== "application/pdf")
    return reply(response, 400, { error: "Fichier non autorisé." });
  if (!/^[a-z0-9-]{1,80}$/i.test(operationId) || typeof contentHash !== "string" || !/^[a-f0-9]{64}$/i.test(contentHash))
    return reply(response, 400, { error: "Requête invalide." });

  const chunks = [];
  let totalSize = 0;
  try {
    const contentLength = Number(request.headers["content-length"]);
    if (!Number.isSafeInteger(contentLength) || contentLength !== expectedSize)
      return reply(response, 400, { error: "Requête invalide." });
    for await (const chunk of request) {
      totalSize += chunk.length;
      if (totalSize > MAX_PDF_SIZE) {
        response.status(413).json({ error: "Fichier non autorisé." });
        request.destroy();
        return;
      }
      chunks.push(chunk);
    }
    const file = Buffer.concat(chunks, totalSize);
    if (file.length !== expectedSize || !hasPdfSignature(file))
      return reply(response, 400, { error: "Fichier non autorisé." });
    const actualHash = crypto.createHash("sha256").update(file).digest("hex");
    const actualBuffer = Buffer.from(actualHash);
    const declaredBuffer = Buffer.from(contentHash);
    if (actualBuffer.length !== declaredBuffer.length || !crypto.timingSafeEqual(actualBuffer, declaredBuffer))
      return reply(response, 400, { error: "Le contenu du fichier est invalide." });

    const objectName = `${Date.now()}-${crypto.randomBytes(16).toString("hex")}-${filename}`;
    const { bucket } = config();
    const metadata = { uploadedAt: new Date().toISOString(), originalName: filename };
    const { error } = await supabase().storage.from(bucket).upload(objectName, file, {
      contentType: "application/pdf",
      upsert: false,
      cacheControl: "0",
      metadata,
    });
    if (error) throw error;
    reply(response, 201, { uploaded: true, name: filename, objectPath: objectName });
  } catch (error) {
    reply(response, 500, {
      error: "Impossible d’enregistrer ce reçu.",
      detail: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};
