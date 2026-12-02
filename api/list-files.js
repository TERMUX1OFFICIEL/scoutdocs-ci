const {
  noStore,
  reply,
  methodOnly,
  supabase,
  config,
  safeName,
  safeObjectKey,
  displayName,
  authorize,
  isConfigured,
  hasAdmin,
  createViewerUrl,
} = require("./lib/supabase");

module.exports = async (request, response) => {
  noStore(response);
  if (methodOnly(request, response, "GET")) return;
  if (!authorize(request, response)) return;
  if (!isConfigured())
    return reply(response, 503, { error: "Le service n'est pas configuré." });

  try {
    const { bucket } = config();
    const { data, error } = await supabase()
      .storage.from(bucket)
      .list("", {
        limit: 1000,
        sortBy: { column: "created_at", order: "desc" },
      });
    if (error) throw error;

    const allFiles = (data || []).filter((item) => item.id);
    const rawRequested =
      typeof request.query.file === "string" ? request.query.file : "";
    const requestedName = safeName(rawRequested);
    if (rawRequested && !requestedName)
      return reply(response, 400, { error: "Requête invalide." });

    const selectedItems = allFiles.filter((item) => {
      const filename = displayName(item.name);
      return filename && (!requestedName || filename === requestedName);
    });
    if (requestedName && !selectedItems.length)
      return reply(response, 404, { error: "Fichier introuvable." });

    const files = [];
    for (const item of selectedItems) {
      const filename = displayName(item.name);
      if (!filename || !safeObjectKey(item.name)) continue;
      const { data: signed, error: signError } = await supabase()
        .storage.from(bucket)
        .createSignedUrl(item.name, 5 * 60, {
          download: request.query.download === "1" ? filename : false,
        });
      if (signError) continue;
      files.push({
        name: filename,
        objectPath: item.name,
        createdAt: item.created_at || item.updated_at || null,
        url: signed.signedUrl,
      });
    }

    const result = { files };
    if (hasAdmin(request) && request.query.includeViewLink === "1")
      result.viewerUrl = createViewerUrl(request);
    reply(response, 200, result);
  } catch (error) {
    reply(response, 500, {
      error: "Impossible de charger les reçus.",
      detail:
        process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};
