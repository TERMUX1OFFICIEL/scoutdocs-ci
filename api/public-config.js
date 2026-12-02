const { noStore, reply, methodOnly, isConfigured } = require("./lib/supabase");

module.exports = (request, response) => {
  noStore(response);
  if (methodOnly(request, response, "GET")) return;
  reply(response, 200, {
    configured: isConfigured(),
    maxFileSize: 20 * 1024 * 1024,
    bucketName: process.env.SUPABASE_BUCKET_NAME || "scoutdocs-receipts",
  });
};
