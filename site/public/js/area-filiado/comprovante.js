"use strict";
document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("btn-gerar-comprovante");
  const status = document.getElementById("comprovante-status");
  if (!btn || !status) return;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    status.textContent = "Gerando seu comprovante…";
    try {
      const res = await window.Api.apiFetch("/api/comprovantes-filiacao/me", { method: "POST", cache: "no-store" });
      if (!res.ok || !res.headers.get("content-type")?.includes("application/pdf")) {
        status.textContent = res.status === 403 ? "Seu cadastro não permite a emissão do comprovante." : "Não foi possível emitir o comprovante. Tente novamente.";
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "comprovante-filiacao.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      status.textContent = "Comprovante gerado. Confira o download.";
    } catch (_) {
      status.textContent = "Não foi possível emitir o comprovante. Tente novamente.";
    } finally { btn.disabled = false; }
  });
});
