(() => {
  const { request, setMessage, friendlyError, renderFileRow } = window.ScoutDocs;
  const cryptoApi = window.crypto;
  const loginPanel = document.querySelector("#admin-login");
  const workspace = document.querySelector("#admin-workspace");
  const loginForm = document.querySelector("#login-form");
  const loginMessage = document.querySelector("#login-message");
  const picker = document.querySelector("#pdf-files");
  const dropZone = document.querySelector("#drop-zone");
  const uploadButton = document.querySelector("#upload-button");
  const selection = document.querySelector("#file-selection");
  const progress = document.querySelector("#upload-progress");
  const uploadMessage = document.querySelector("#upload-message");
  const filesContainer = document.querySelector("#admin-files");
  const count = document.querySelector("#admin-count");
  let adminCode = "";
  let adminSession = "";
  let sessionProof = "";
  let chosenFiles = [];

  const refresh = async () => {
    count.textContent = "Chargement de la liste…";
    try {
      const data = await request("/api/list-files?includeViewLink=1", { adminCode });
      filesContainer.replaceChildren();
      count.textContent = `${data.files.length} reçu${data.files.length === 1 ? "" : "s"}`;
      if (!data.files.length) filesContainer.innerHTML = '<div class="empty-state">Aucun reçu n’a encore été ajouté.</div>';
      else data.files.forEach((file) => filesContainer.append(renderFileRow(file, { adminCode, admin: true, onDelete: removeFile })));
      const share = document.querySelector("#share-link");
      const sharePanel = document.querySelector("#share-panel");
      if (data.viewerUrl && share && sharePanel) { share.value = data.viewerUrl; sharePanel.hidden = false; }
    } catch (error) {
      count.textContent = friendlyError(error.message);
      filesContainer.replaceChildren();
    }
  };

  async function removeFile(file) {
    if (!window.confirm(`Supprimer définitivement « ${file.name} » ?`)) return;
    try {
      await request("/api/delete-file", { method: "POST", adminCode, body: { name: file.name, objectPath: file.objectPath } });
      setMessage(uploadMessage, "Le reçu a été supprimé.", "success");
      await refresh();
    } catch (error) { setMessage(uploadMessage, friendlyError(error.message), "error"); }
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const candidate = new FormData(loginForm).get("code");
    if (!candidate) return;
    const button = loginForm.querySelector("button");
    button.disabled = true;
    setMessage(loginMessage, "Vérification du code…");
    try {
      const login = await request("/api/login", { method: "POST", body: { code: String(candidate) } });
      adminCode = String(candidate);
      adminSession = login.session;
      sessionProof = login.proof;
      window.ScoutDocsAdminSession = { id: adminSession, proof: sessionProof };
      loginPanel.hidden = true;
      workspace.hidden = false;
      await refresh();
    } catch (error) { setMessage(loginMessage, friendlyError(error.message), "error"); }
    finally { button.disabled = false; }
  });

  const acceptFiles = (files) => {
    chosenFiles = Array.from(files || []);
    selection.textContent = chosenFiles.length ? `${chosenFiles.length} fichier${chosenFiles.length === 1 ? "" : "s"} sélectionné${chosenFiles.length === 1 ? "" : "s"}` : "Aucun fichier sélectionné";
    uploadButton.disabled = chosenFiles.length === 0;
    setMessage(uploadMessage, "");
  };
  picker.addEventListener("change", () => acceptFiles(picker.files));
  dropZone.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); picker.click(); } });
  ["dragenter", "dragover"].forEach((name) => dropZone.addEventListener(name, (event) => { event.preventDefault(); dropZone.classList.add("is-dragging"); }));
  ["dragleave", "drop"].forEach((name) => dropZone.addEventListener(name, (event) => { event.preventDefault(); dropZone.classList.remove("is-dragging"); }));
  dropZone.addEventListener("drop", (event) => acceptFiles(event.dataTransfer.files));

  const isPdf = async (file) => {
    if (file.size > 20 * 1024 * 1024 || file.size < 5 || !file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) return false;
    return String.fromCharCode(...new Uint8Array(await file.slice(0, 5).arrayBuffer())) === "%PDF-";
  };

  const uploadWithProgress = (file, contentHash, onProgress) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload-file");
    xhr.setRequestHeader("X-Admin-Code", adminCode);
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-File-Size", String(file.size));
    xhr.setRequestHeader("X-Operation-Id", "receipts");
    xhr.setRequestHeader("X-Content-SHA256", contentHash);
    xhr.setRequestHeader("Content-Type", "application/pdf");
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => {
      let data;
      try { data = JSON.parse(xhr.responseText); } catch { return reject(new Error("Réponse serveur invalide.")); }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(friendlyError(data.error)));
    };
    xhr.onerror = () => reject(new Error("Connexion interrompue pendant l’envoi."));
    xhr.send(file);
  });

  uploadButton.addEventListener("click", async () => {
    if (!chosenFiles.length || !adminCode) return;
    const batch = chosenFiles;
    uploadButton.disabled = true;
    picker.disabled = true;
    progress.replaceChildren();
    setMessage(uploadMessage, "");
    let succeeded = 0;
    let rejected = 0;
    for (const file of batch) {
      const item = document.createElement("div");
      item.className = "progress-item";
      const safeName = window.ScoutDocs.escapeHtml(file.name);
      item.innerHTML = `<div class="progress-head"><span class="progress-name" title="${safeName}">${safeName}</span><span class="progress-status">Vérification…</span></div><div class="progress-track"><div class="progress-bar"></div></div>`;
      progress.append(item);
      const status = item.querySelector(".progress-status");
      const bar = item.querySelector(".progress-bar");
      try {
        if (!(await isPdf(file))) throw new Error("Fichier non autorisé.");
        status.textContent = "Calcul de la signature du fichier…";
        const digest = await cryptoApi.subtle.digest("SHA-256", await file.arrayBuffer());
        const contentHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        status.textContent = "Envoi sécurisé…";
        const result = await uploadWithProgress(file, contentHash, (percent) => { status.textContent = `Envoi ${percent} %`; bar.style.width = `${percent}%`; });
        succeeded++;
        status.textContent = "Déposé avec succès";
        status.classList.add("is-done");
        bar.style.width = "100%";
        item.dataset.objectPath = result.objectPath;
      } catch (error) {
        rejected++;
        status.textContent = friendlyError(error.message);
        status.classList.add("is-error");
      }
    }
    setMessage(uploadMessage, `${succeeded} reçu${succeeded === 1 ? "" : "s"} envoyé${succeeded === 1 ? "" : "s"}${rejected ? ` · ${rejected} échec${rejected === 1 ? "" : "s"}` : ""}.`, rejected ? "error" : "success");
    acceptFiles([]);
    picker.value = "";
    picker.disabled = false;
    uploadButton.disabled = true;
    await refresh();
  });

  document.querySelector("#admin-refresh").addEventListener("click", refresh);
  document.querySelector("#admin-logout").addEventListener("click", () => {
    adminCode = "";
    adminSession = "";
    sessionProof = "";
    window.ScoutDocsAdminSession = null;
    workspace.hidden = true;
    loginPanel.hidden = false;
    loginForm.reset();
    setMessage(loginMessage, "Session fermée.");
  });
  const copyButton = document.querySelector("#copy-link");
  if (copyButton) copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(document.querySelector("#share-link").value);
      copyButton.textContent = "Lien copié";
      setTimeout(() => { copyButton.textContent = "Copier le lien"; }, 1800);
    } catch { setMessage(uploadMessage, "Copiez le lien manuellement depuis le champ prévu à cet effet.", "error"); }
  });
})();
