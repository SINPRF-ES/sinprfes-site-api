"use strict";
const form = document.getElementById("validacao");
const codigo = document.getElementById("codigo");
const resultado = document.getElementById("resultado");
const botao = document.getElementById("validar");
const fragmento = location.hash.slice(1).toUpperCase();
if (/^[A-F0-9]{32}$/.test(fragmento)) codigo.value = fragmento;
if (location.hash) history.replaceState(null, "", location.pathname);
form.addEventListener("submit", async event => {
  event.preventDefault();
  botao.disabled = true;
  resultado.textContent = "Verificando…";
  try {
    const res = await fetch("/api/comprovantes-filiacao/validar", {
      method: "POST", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigo: codigo.value.trim().toUpperCase(), nome: form.elements.nome.value, finalCpf: form.elements.finalCpf.value })
    });
    if (!res.ok) {
      resultado.textContent = "Validação temporariamente indisponível. Tente novamente.";
      return;
    }
    const data = await res.json();
    const dataBR = value => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
    resultado.textContent = data.valido === true
      ? "Comprovante autêntico e válido. Os dados informados conferem. Emissão: " + dataBR(data.emitidoEm) + ". Validade: " + dataBR(data.expiraEm) + "."
      : "Não foi possível validar o comprovante. Confira os dados ou solicite uma nova emissão ao titular.";
  } catch (_) {
    resultado.textContent = "Validação temporariamente indisponível. Tente novamente.";
  } finally { botao.disabled = false; }
});
