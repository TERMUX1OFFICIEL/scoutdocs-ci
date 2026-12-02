(() => {
  const { request, setMessage, friendlyError, renderFileRow } =
    window.ScoutDocs;
  const count = document.querySelector("#viewer-count");
  const list = document.querySelector("#viewer-files");
  const message = document.querySelector("#viewer-message");
  const load = async () => {
    count.textContent = "Chargement des reçus…";
    list.replaceChildren();
    setMessage(message, "");
    try {
      const data = await request("/api/list-files");
      count.textContent = `${data.files.length} reçu${data.files.length === 1 ? "" : "s"}`;
      if (!data.files.length) {
        list.innerHTML =
          '<div class="empty-state">Aucun reçu n’a encore été déposé. Revenez plus tard ou actualisez la liste.</div>';
        return;
      }
      data.files.forEach((file) =>
        list.append(
          renderFileRow(file),
        ),
      );
    } catch (error) {
      count.textContent = "Accès non disponible";
      setMessage(message, friendlyError(error.message), "error");
    }
  };
  document.querySelector("#viewer-refresh").addEventListener("click", load);
  load();
})();
