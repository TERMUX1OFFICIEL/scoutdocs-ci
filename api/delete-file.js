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
} = require("./lib/supabase");

module.exports = async (request, response) => {
  noStore(response);
  if (methodOnly(request, response, "POST")) return;
  if (!authorize(request, response, { admin: true })) return;
  if (!isConfigured())
    return reply(response, 503, { error: "Le service n'est pas configuré." });

  const filename = safeName((request.body || {}).name);
  const objectPath = (request.body || {}).objectPath;
  if (
    !filename ||
    !safeObjectKey(objectPath) ||
    !objectPath.endsWith(`-${filename}`)
  )
    return reply(response, 400, { error: "Requête invalide." });

  try {
    const { bucket } = config();
    const service = supabase();
    const pathParts = objectPath.split("/");
    let directory = "";
    for (const part of pathParts.slice(0, -1)) {
      const { data, error } = await service.storage
        .from(bucket)
        .list(directory, { search: part, limit: 1000 });
      if (error) throw error;
      const folder = (data || []).find(
        (item) => item.name === part && !item.id,
      );
      if (!folder)
        return reply(response, 404, { error: "Fichier introuvable." });
      directory = directory ? `${directory}/${part}` : part;
    }
    const leaf = pathParts[pathParts.length - 1];
    const { data, error: listError } = await service.storage
      .from(bucket)
      .list(directory, { search: leaf, limit: 1000 });
    if (listError) throw listError;
    if (!(data || []).some((item) => item.id && item.name === leaf))
      return reply(response, 404, { error: "Fichier introuvable." });
    const { error } = await service.storage.from(bucket).remove([objectPath]);
    if (error) throw error;
    reply(response, 200, { deleted: true });
  } catch (error) {
    reply(response, 500, {
      error: "Impossible de supprimer ce reçu.",
      detail:
        process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};
