(() => {
  const escapeHtml = (value) =>
    String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);

  const formatDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "Date inconnue"
      : new Intl.DateTimeFormat("fr-FR", {
          dateStyle: "long",
          timeStyle: "short",
        }).format(date);
  };

  const friendlyError = (message) => {
    const messages = {
      "Accès refusé.": "Code administrateur incorrect ou accès expiré.",
      "Lien de consultation invalide.": "Le lien privé est invalide ou a été révoqué.",
      "Le service n'est pas configuré.": "Le service n’est pas encore configuré côté hébergement.",
      "Requête invalide.": "La demande est invalide. Réessayez.",
      "Fichier introuvable.": "Ce reçu n’existe plus ou a déjà été supprimé.",
      "Impossible de joindre le serveur.": "Le serveur est momentanément inaccessible. Réessayez.",
      "Impossible de charger les reçus.": "La liste des reçus n’a pas pu être chargée. Réessayez dans un instant.",
      "Impossible de préparer l’envoi sécurisé.": "Le dépôt n’a pas pu être préparé. Vérifiez que le stockage privé est disponible.",
      "Impossible de supprimer ce reçu.": "La suppression n’a pas abouti. Réessayez ou contactez l’administrateur du site.",
      "Fichier non autorisé.": "Seuls les fichiers PDF de 20 Mo maximum sont acceptés.",
    };
    return messages[message] || message || "Une erreur inattendue est survenue. Réessayez.";
  };

  const request = async (path, { method = "GET", adminCode, body } = {}) => {
    const headers = { Accept: "application/json" };
    if (adminCode) headers["X-Admin-Code"] = adminCode;
    if (window.ScoutDocsAdminSession) {
      headers["X-Admin-Session"] = window.ScoutDocsAdminSession.id;
      headers["X-Admin-Session-Proof"] = window.ScoutDocsAdminSession.proof;
    }
    const viewerToken = location.hash.slice(1);
    if (viewerToken && !adminCode) headers["X-Viewer-Token"] = decodeURIComponent(viewerToken);
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let response;
    try {
      response = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        credentials: "same-origin",
      });
    } catch {
      throw new Error("Impossible de joindre le serveur.");
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Impossible de joindre le serveur.");
    }
    if (!response.ok) throw new Error(friendlyError(data.error));
    return data;
  };

  const setMessage = (element, message, kind = "") => {
    element.textContent = message;
    element.className = `message${kind ? ` message-${kind}` : ""}`;
  };

  const renderFileRow = (file, { adminCode, admin, onDelete } = {}) => {
    const row = document.createElement("article");
    row.className = "file-row";
    const name = escapeHtml(file.name);
    const date = escapeHtml(formatDate(file.createdAt));
    row.innerHTML = `<span class="pdf-mark" aria-hidden="true">PDF</span><div class="file-meta"><div class="file-name" title="${name}">${name}</div><div class="file-date">Ajouté le ${date}</div></div><div class="file-actions"><button class="file-action" type="button" data-action="preview">Voir</button><button class="file-action" type="button" data-action="download">Télécharger</button>${admin ? '<button class="file-action file-action-danger" type="button" data-action="delete">Supprimer</button>' : ""}</div>`;

    const withFreshUrl = async (download, callback) => {
      try {
        const { files } = await request(`/api/list-files?file=${encodeURIComponent(file.name)}${download ? "&download=1" : ""}`, { adminCode });
        const fresh = files.find((item) => item.name === file.name);
        if (fresh && fresh.url) callback(fresh.url);
        else window.alert("Ce reçu n’est plus disponible.");
      } catch (error) {
        window.alert(friendlyError(error.message));
      }
    };

    row
      .querySelector('[data-action="preview"]')
      .addEventListener("click", () =>
        withFreshUrl(false, (url) => window.open(url, "_blank", "noopener,noreferrer")),
      );
    row
      .querySelector('[data-action="download"]')
      .addEventListener("click", () =>
        withFreshUrl(true, (url) => {
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = file.name;
          anchor.rel = "noopener noreferrer";
          document.body.append(anchor);
          anchor.click();
          anchor.remove();
        }),
      );
    if (admin) {
      row
        .querySelector('[data-action="delete"]')
        .addEventListener("click", () => onDelete(file));
    }
    return row;
  };

  window.ScoutDocs = {
    escapeHtml,
    formatDate,
    request,
    setMessage,
    friendlyError,
    renderFileRow,
  };
})();
