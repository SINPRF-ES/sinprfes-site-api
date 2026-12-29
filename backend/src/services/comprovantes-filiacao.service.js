"use strict";
const crypto = require("node:crypto");
const DIA_MS = 86400000;
const CODIGO_RE = /^[A-F0-9]{32}$/;
const BASE_VALIDACAO = "https://sinprfes.org.br/validar-comprovante.html";
const hashCodigo = codigo => crypto.createHash("sha256").update(codigo).digest("hex");
const normalizarNome = nome => typeof nome === "string" ? nome.normalize("NFD")
  .replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toUpperCase() : "";
const digitosCpf = cpf => String(cpf ?? "").replace(/\D/g, "");
function elegivel(row) {
  return Boolean(row && row.situacao_sindical === "FILIADO_SINPRF_ES" &&
    !row.arquivado_em && !row.bloqueado && normalizarNome(row.nome) &&
    digitosCpf(row.cpf).length === 11);
}
function cpfMascarado(cpf) {
  const final = digitosCpf(cpf).slice(-4);
  return "***.***.*" + final.slice(0, 2) + "-" + final.slice(2);
}
function dadosValidacaoValidos(body) {
  return typeof body?.codigo === "string" && CODIGO_RE.test(body.codigo) &&
    typeof body.nome === "string" && body.nome.length <= 250 && !!normalizarNome(body.nome) &&
    typeof body.finalCpf === "string" && /^\d{4}$/.test(body.finalCpf);
}
// O titular vem exclusivamente do middleware; o bloqueio da linha serializa emissão
// e mudança de situação sindical.
async function emitir({ pool, filiadoId, gerarPdf, agora = () => new Date(), gerarCodigo = () => crypto.randomBytes(16).toString("hex").toUpperCase() }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT id, nome, cpf, situacao_sindical, arquivado_em, bloqueado FROM filiados WHERE id = $1 FOR UPDATE",
      [filiadoId]);
    const membro = rows[0];
    if (!elegivel(membro)) {
      await client.query("ROLLBACK");
      return null;
    }
    const codigo = gerarCodigo();
    if (!CODIGO_RE.test(codigo)) throw new Error("Código inválido");
    const emitidoEm = agora();
    const expiraEm = new Date(emitidoEm.getTime() + 90 * DIA_MS);
    const pdf = await gerarPdf({
      nome: membro.nome, cpfMascarado: cpfMascarado(membro.cpf),
      emitidoEm, expiraEm, codigo, urlValidacao: BASE_VALIDACAO + "#" + codigo
    });
    if (!Buffer.isBuffer(pdf) || !pdf.length) throw new Error("PDF indisponível");
    await client.query(
      "INSERT INTO comprovantes_filiacao (codigo_hash, filiado_id, emitido_em, expira_em) VALUES ($1, $2, $3, $4)",
      [hashCodigo(codigo), membro.id, emitidoEm, expiraEm]);
    await client.query("COMMIT");
    return pdf;
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    throw err;
  } finally { client.release(); }
}
async function validar({ pool, body }) {
  if (!dadosValidacaoValidos(body)) return { valido: false };
  // Consulta exclusivamente pelo hash do token; nome e CPF são confirmação, nunca busca.
  const { rows } = await pool.query(
    `SELECT f.nome, f.cpf, c.emitido_em, c.expira_em
       FROM comprovantes_filiacao c JOIN filiados f ON f.id = c.filiado_id
      WHERE c.codigo_hash = $1 AND c.revogado_em IS NULL
        AND c.expira_em > CURRENT_TIMESTAMP
        AND f.situacao_sindical = 'FILIADO_SINPRF_ES' AND f.arquivado_em IS NULL`,
    [hashCodigo(body.codigo)]);
  const row = rows[0];
  if (!row || normalizarNome(row.nome) !== normalizarNome(body.nome) ||
      digitosCpf(row.cpf).length !== 11 || digitosCpf(row.cpf).slice(-4) !== body.finalCpf) return { valido: false };
  return { valido: true, emitidoEm: row.emitido_em, expiraEm: row.expira_em };
}
module.exports = { emitir, validar, elegivel, cpfMascarado, hashCodigo, dadosValidacaoValidos, BASE_VALIDACAO };
