const pool = require("../config/db");
const log = require("../utils/log");
const cloudinary = require("../services/cloudinary.service");
const { v4: uuidv4 } = require("uuid");
const { handleDbError } = require("../utils/dbError");
const { parseUuid } = require("../utils/parseUuid");
const { ehPerfilGestao } = require("../shared/canon");

const NOTICIAS_POR_PAGINA = 3;
const REVISOES_POR_PAGINA_PADRAO = 20;
const REVISOES_POR_PAGINA_MAX = 50;
const HEX_SHA256_RE = /^[0-9a-f]{64}$/;

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Hex(input) {
  const str = String(input ?? "");
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
  bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = (rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0;
      const s1 = (rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, "0")).join("");
}

function normalizeDateToken(value) {
  if (!value) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? str : d.toISOString();
  }
  return str;
}

function editorialFingerprint(row) {
  if (!row) return "";
  return sha256Hex(JSON.stringify([
    String(row.titulo ?? ""),
    String(row.subtitulo ?? ""),
    String(row.conteudo ?? ""),
    normalizeDateToken(row.data_noticia),
  ]));
}

function setNoStoreHeaders(res) {
  if (res && typeof res.set === "function") {
    res.set("Cache-Control", "no-store, private");
    res.set("Pragma", "no-cache");
    res.set("Vary", "Authorization, Cookie");
  }
}

function parsePositiveIntParam(raw, defaultValue) {
  if (raw === undefined || raw === null || raw === "") return defaultValue;
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) return null;
  const value = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(value) || value < 1) return null;
  return value;
}

function formatRevisaoSummary(row) {
  return {
    id: row.id,
    noticia_id: row.noticia_id,
    revisao_numero: row.revisao_numero,
    origem: row.origem,
    is_baseline: row.origem === "BASELINE",
    titulo: row.titulo,
    subtitulo: row.subtitulo,
    data_noticia: row.data_noticia,
    resumo: row.resumo || "",
    conteudo_tamanho: Number(row.conteudo_tamanho || 0),
    autoria_registrada: Boolean(row.editor_ref),
    editor_ref: row.editor_ref || null,
    criado_em: row.criado_em,
  };
}

function formatRevisaoDetail(row) {
  return {
    id: row.id,
    noticia_id: row.noticia_id,
    revisao_numero: row.revisao_numero,
    origem: row.origem,
    is_baseline: row.origem === "BASELINE",
    titulo: row.titulo ?? "",
    subtitulo: row.subtitulo ?? "",
    conteudo: row.conteudo ?? "",
    data_noticia: row.data_noticia,
    autoria_registrada: Boolean(row.editor_ref),
    editor_ref: row.editor_ref || null,
    criado_em: row.criado_em,
  };
}

function verificarEscopoNoticia(req) {
  return !req.audienciaEscopo || req.audienciaEscopo === "PUBLICA";
}

async function gerarPublicRefNoticia(client, noticia) {
  if (noticia.public_ref) return noticia.public_ref;

  const date = new Date(noticia.published_at || noticia.created_at || new Date());
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const datePart = `${yyyy}${mm}${dd}`;
  const prefix = `${datePart}-noticia-`;

  // Busca o último sequencial do dia para este prefixo
  const { rows } = await client.query(
    `SELECT public_ref
     FROM noticias
     WHERE public_ref LIKE $1 || '%'
     ORDER BY public_ref DESC
     LIMIT 1`,
    [prefix]
  );

  let nextSeq = 1;
  if (rows.length > 0) {
    const lastRef = rows[0].public_ref;
    const parts = lastRef.split("-");
    const lastSeqString = parts[parts.length - 1];
    const lastSeq = parseInt(lastSeqString, 10);
    if (!isNaN(lastSeq)) {
      nextSeq = lastSeq + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(2, "0")}`;
}

async function garantirPublicRef(client, noticia) {
  if (!noticia || noticia.public_ref) {
    return noticia;
  }

  const publicRef = await gerarPublicRefNoticia(client, noticia);
  const { rows } = await client.query(
    `UPDATE noticias
     SET public_ref = $1
     WHERE id = $2
     RETURNING *`,
    [publicRef, noticia.id]
  );
  return rows[0] || noticia;
}

function parseNoticiaId(req, res, requestId) {
    const id = parseUuid(String(req.params.id || ""));
    if (!id) {
        res.status(400).json({ success: false, message: "ID de notícia inválido.", requestId });
        return null;
    }
    return id;
}

function verificarGestao(req) {
  const perfil = (req.user?.perfil_acesso || "").toUpperCase();
  return ehPerfilGestao(perfil) || perfil === "COMUNICADOR";
}

exports.listar = async (req, res) => {
  const start = Date.now();
  const method = "GET";
  const endpoint = "/api/noticias";
  const requestId = req.requestId || uuidv4();
  const atorId = req.user?.id;
  const profile = req.user?.perfil_acesso;
  const queryParams = req.query;

  let query = "";
  let params = [];

  try {
    const { status, pagina, status_editorial } = req.query;
    const statusEditorialNorm = status_editorial ? String(status_editorial).toUpperCase() : null;
    const isGestao = verificarGestao(req);
    const isAutenticado = Boolean(atorId);

    if (statusEditorialNorm && !['ATUAL', 'ARQUIVADA'].includes(statusEditorialNorm)) {
      return res.status(400).json({
        success: false,
        message: "Parâmetro 'status_editorial' inválido. Use ATUAL ou ARQUIVADA.",
        code: "INVALID_QUERY_PARAMS",
        requestId
      });
    }

    if (status && typeof status !== 'string') {
      const receivedValue = typeof status === 'object' ? JSON.stringify(status) : String(status);
      log.warn("NOTICIAS_GET_INVALID_PARAMS", { requestId, atorId, queryParams, receivedStatusType: typeof status, receivedStatusValue: receivedValue.substring(0, 500) });
      return res.status(400).json({ success: false, message: "Parâmetro 'status' inválido. Deve ser uma string.", code: "INVALID_QUERY_PARAMS", requestId });
    }

    query = `
      SELECT n.*, f.nome as autor_nome
      FROM noticias n
      LEFT JOIN filiados f ON n.autor_id = f.id
    `;

    const paginaSolicitada = Number.parseInt(String(pagina || "1"), 10);
    const paginaAtual = Number.isNaN(paginaSolicitada) || paginaSolicitada < 1 ? 1 : paginaSolicitada;

    if (!isAutenticado || !isGestao) {
      // Público ou Filiado comum: apenas PUBLICADA
      query += ` WHERE n.status = 'PUBLICADA'`;
      if (statusEditorialNorm) {
        params.push(statusEditorialNorm);
        query += ` AND n.status_editorial = $${params.length}`;
      }
    } else {
      query += " WHERE 1=1";
      if (status) {
        params.push(status.toUpperCase());
        query += ` AND n.status = $${params.length}`;
      }
      if (statusEditorialNorm) {
        params.push(statusEditorialNorm);
        query += ` AND n.status_editorial = $${params.length}`;
      }
    }

    query += " ORDER BY COALESCE(n.sort_date, n.published_at, n.created_at) DESC, n.created_at DESC";

    const forcarPaginacao = Boolean(pagina);
    const paginacaoPublica = !isAutenticado || !isGestao || forcarPaginacao;

    let total = null;
    if (paginacaoPublica) {
      const countQuery = `SELECT COUNT(*)::int AS total FROM (${query}) noticias_filtradas`;
      const countResult = await pool.query(countQuery, params);
      total = countResult.rows[0]?.total || 0;
      params.push(NOTICIAS_POR_PAGINA);
      query += ` LIMIT $${params.length}`;
      params.push((paginaAtual - 1) * NOTICIAS_POR_PAGINA);
      query += ` OFFSET $${params.length}`;
    }

    let { rows: noticias } = await pool.query(query, params);

    const noticiasSemRef = noticias.filter((n) => n.status === "PUBLICADA" && !n.public_ref);
    if (noticiasSemRef.length > 0) {
      const client = await pool.connect();
      try {
        for (const noticia of noticiasSemRef) {
          const noticiaAtualizada = await garantirPublicRef(client, noticia);
          noticias = noticias.map((item) => (item.id === noticiaAtualizada.id ? noticiaAtualizada : item));
        }
      } finally {
        client.release();
      }
    }

    if (noticias.length > 0) {
      const ids = noticias.map(n => n.id);
      const { rows: allMidias } = await pool.query(
        "SELECT * FROM noticia_midias WHERE noticia_id = ANY($1) ORDER BY ordem ASC",
        [ids]
      );

      const midiasMap = new Map();
      allMidias.forEach(m => {
        if (!midiasMap.has(m.noticia_id)) {
          midiasMap.set(m.noticia_id, []);
        }
        midiasMap.get(m.noticia_id).push(m);
      });

      noticias.forEach(n => {
        n.midias = midiasMap.get(n.id) || [];
      });
    }

    log.info("NOTICIAS_GET_SUCCESS", { endpoint, method, requestId, atorId, durationMs: Date.now() - start, count: noticias.length });

    if (!paginacaoPublica) {
      return res.json(noticias);
    }

    const totalPaginas = Math.max(1, Math.ceil(total / NOTICIAS_POR_PAGINA));
    return res.json({
      items: noticias,
      pagination: {
        page: paginaAtual,
        perPage: NOTICIAS_POR_PAGINA,
        totalItems: total,
        totalPages: totalPaginas,
      },
    });
  } catch (err) {
    log.error("NOTICIAS_GET_FAILED", { endpoint, method, requestId, atorId, profile, queryParams, durationMs: Date.now() - start, errorMessage: err.message });
    return res.status(500).json({ success: false, message: "Erro interno ao processar notícias.", requestId });
  }
};

exports.detalhar = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;

  const method = "GET";
  const endpoint = `/api/noticias/${id}`;
  const atorId = req.user?.id;
  const profile = req.user?.perfil_acesso;

  try {
    const { rows: newsRows } = await pool.query(
      `SELECT n.*, f.nome as autor_nome
       FROM noticias n
       LEFT JOIN filiados f ON n.autor_id = f.id
       WHERE n.id = $1`,
      [id]
    );

    if (newsRows.length === 0) {
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    const noticia = newsRows[0];
    const isGestao = verificarGestao(req);

    const podeVisualizar = isGestao || noticia.status === "PUBLICADA";

    if (!podeVisualizar) {
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    const { rows: midiaRows } = await pool.query(
      "SELECT * FROM noticia_midias WHERE noticia_id = $1 ORDER BY ordem ASC",
      [id]
    );

    noticia.midias = midiaRows;

    const responseBody = isGestao
      ? { ...noticia, versao_conteudo: editorialFingerprint(noticia), requestId }
      : { ...noticia, requestId };

    log.info("NOTICIAS_DETAIL_SUCCESS", { endpoint, method, requestId, atorId, profile, id, durationMs: Date.now() - start });
    return res.json(responseBody);
  } catch (err) {
    return handleDbError(err, res, requestId, "Erro ao detalhar notícia.");
  }
};

exports.criar = async (req, res) => {
  const start = Date.now();
  const method = "POST";
  const endpoint = "/api/noticias";
  const requestId = req.requestId || uuidv4();
  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  const profile = req.user?.perfil_acesso;

  try {
    const { titulo, conteudo, capa_url, subtitulo, destaque, data_noticia } = req.body;

    if (!titulo || !conteudo) {
      return res.status(400).json({ success: false, message: "Título e conteúdo são obrigatórios.", requestId });
    }

    const publishedAtBase = data_noticia || new Date().toISOString();
    const client = await pool.connect();
    let createdRow;

    try {
      await client.query("BEGIN");

      const { rows: createdRows } = await client.query(
        `INSERT INTO noticias (titulo, subtitulo, conteudo, status, autor_id, capa_url, destaque, data_noticia, status_editorial, is_editable, sort_date)
         VALUES ($1, $2, $3, 'RASCUNHO', $4, $5, $6, COALESCE($7, NOW()), 'ATUAL', true, COALESCE($7, NOW()))
         RETURNING *`,
        [titulo, subtitulo || null, conteudo, req.user.id, capa_url, Boolean(destaque), publishedAtBase]
      );

      createdRow = createdRows[0];
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    log.info("NOTICIAS_CREATE_SUCCESS", { endpoint, method, requestId, atorId, profile, durationMs: Date.now() - start });
    return res.status(201).json({ ...createdRow, versao_conteudo: editorialFingerprint(createdRow), requestId });
  } catch (err) {
    return handleDbError(err, res, requestId, "Erro ao criar notícia.");
  }
};

exports.atualizar = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;

  const method = "PUT";
  const endpoint = `/api/noticias/${id}`;
  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  const profile = req.user?.perfil_acesso;

  let client;
  let inTransaction = false;

  try {
    const { titulo, subtitulo, conteudo, capa_url, status, destaque, data_noticia } = req.body;

    client = await pool.connect();
    await client.query("BEGIN");
    inTransaction = true;

    const { rows: estadoRows } = await client.query(
      "SELECT id, status, status_editorial, is_editable, titulo, subtitulo, conteudo, data_noticia FROM noticias WHERE id = $1 FOR UPDATE",
      [id]
    );

    if (estadoRows.length === 0) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    const noticiaAlvo = estadoRows[0];
    if (noticiaAlvo.status_editorial === "ARQUIVADA" || noticiaAlvo.is_editable === false) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return res.status(409).json({ success: false, message: "Esta notícia está arquivada e não pode mais ser editada.", code: "ARCHIVED_NEWS_IMMUTABLE", requestId });
    }

    if (status !== undefined && status !== noticiaAlvo.status) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return res.status(400).json({ success: false, message: "Use a ação específica de publicação.", requestId });
    }
    if (req.body.expected_status !== undefined && req.body.expected_status !== noticiaAlvo.status) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return res.status(409).json({
        success: false,
        message: "O estado editorial desta notícia mudou em outra sessão. Suas alterações locais foram preservadas.",
        code: "EDITORIAL_STATE_CONFLICT",
        requestId,
      });
    }
    const expectedStatus = req.body.expected_status || noticiaAlvo.status;
    if (!["RASCUNHO", "PUBLICADA"].includes(expectedStatus)) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return res.status(409).json({ success: false, message: "Estado editorial inválido.", requestId });
    }
    if (req.body.expected_versao !== undefined) {
      if (typeof req.body.expected_versao !== "string" || !HEX_SHA256_RE.test(req.body.expected_versao)) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return res.status(400).json({
          success: false,
          message: "Versão editorial esperada inválida.",
          code: "INVALID_EDITORIAL_VERSION",
          requestId,
        });
      }
      const versaoAtual = editorialFingerprint(noticiaAlvo);
      if (req.body.expected_versao !== versaoAtual) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return res.status(409).json({
          success: false,
          message: "Esta notícia foi alterada por outra sessão antes de salvar. Suas alterações locais foram preservadas.",
          code: "EDITORIAL_CONFLICT",
          requestId,
        });
      }
    }

    await client.query("SELECT set_config('app.editorial_actor_id', $1, true)", [String(atorId).slice(0, 128)]);

    const { rows } = await client.query(
      `UPDATE noticias
       SET titulo = COALESCE($1, titulo),
           subtitulo = COALESCE($2, subtitulo),
           conteudo = COALESCE($3, conteudo),
           capa_url = COALESCE($4, capa_url),
           destaque = COALESCE($5, destaque),
           data_noticia = COALESCE($6, data_noticia),
           sort_date = COALESCE($6, sort_date)
       WHERE id = $7 AND status = $8 AND status_editorial = 'ATUAL' AND is_editable = true
       RETURNING *`,
      [titulo, subtitulo, conteudo, capa_url, destaque, data_noticia, id, expectedStatus]
    );

    if (rows.length === 0) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return res.status(409).json({
        success: false,
        message: "Não foi possível atualizar devido a alteração concorrente de estado. Suas alterações locais foram preservadas.",
        code: "EDITORIAL_CONFLICT",
        requestId,
      });
    }

    const noticiaAtualizada = rows[0];
    await client.query("COMMIT");
    inTransaction = false;

    log.info("NOTICIAS_UPDATE_SUCCESS", { endpoint, method, requestId, atorId, profile, id, durationMs: Date.now() - start });
    return res.json({ ...noticiaAtualizada, versao_conteudo: editorialFingerprint(noticiaAtualizada), requestId });
  } catch (err) {
    if (inTransaction) {
      try { await client.query("ROLLBACK"); } catch {}
    }
    log.error("NOTICIAS_UPDATE_FAILED", { endpoint, method, requestId, atorId, profile, id, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao atualizar notícia.");
  } finally {
    client?.release();
  }
};

exports.listarRevisoes = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  setNoStoreHeaders(res);

  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  if (!verificarGestao(req) || !verificarEscopoNoticia(req)) {
    return res.status(403).json({ success: false, message: "Acesso negado.", requestId });
  }

  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;

  const pagina = parsePositiveIntParam(req.query?.pagina, 1);
  const limiteSolicitado = parsePositiveIntParam(req.query?.limite, REVISOES_POR_PAGINA_PADRAO);
  if (pagina === null || limiteSolicitado === null) {
    return res.status(400).json({
      success: false,
      message: "Parâmetros de paginação inválidos.",
      code: "INVALID_QUERY_PARAMS",
      requestId,
    });
  }
  const limite = Math.min(limiteSolicitado, REVISOES_POR_PAGINA_MAX);
  const offset = (pagina - 1) * limite;

  const endpoint = `/api/noticias/${id}/revisoes`;
  try {
    const { rows: parentRows } = await pool.query("SELECT id FROM noticias WHERE id = $1", [id]);
    if (parentRows.length === 0) {
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    const { rows: countRows } = await pool.query(
      "SELECT COUNT(*)::int AS total FROM noticias_revisoes WHERE noticia_id = $1",
      [id]
    );
    const total = Number(countRows[0]?.total || 0);

    const { rows } = await pool.query(
      `SELECT id, noticia_id, revisao_numero, origem, titulo, subtitulo, data_noticia, editor_ref, criado_em,
              char_length(COALESCE(conteudo, ''))::int AS conteudo_tamanho,
              left(regexp_replace(COALESCE(conteudo, ''), '\\s+', ' ', 'g'), 140) AS resumo
       FROM noticias_revisoes
       WHERE noticia_id = $1
       ORDER BY revisao_numero DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [id, limite, offset]
    );

    const totalPages = Math.max(1, Math.ceil(total / limite));
    log.info("NOTICIAS_REVISIONS_LIST_SUCCESS", { endpoint, method: "GET", requestId, atorId, id, count: rows.length, durationMs: Date.now() - start });
    return res.json({
      items: rows.map(formatRevisaoSummary),
      pagination: {
        page: pagina,
        perPage: limite,
        totalItems: total,
        totalPages,
      },
      requestId,
    });
  } catch (err) {
    if (err?.code === "42P01") {
      return res.status(503).json({
        success: false,
        code: "REVISION_HISTORY_UNAVAILABLE",
        message: "Histórico de revisões ainda não disponível neste ambiente.",
        requestId,
      });
    }
    log.error("NOTICIAS_REVISIONS_LIST_FAILED", { endpoint, method: "GET", requestId, atorId, id, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao listar revisões da notícia.");
  }
};

exports.detalharRevisao = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  setNoStoreHeaders(res);

  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  if (!verificarGestao(req) || !verificarEscopoNoticia(req)) {
    return res.status(403).json({ success: false, message: "Acesso negado.", requestId });
  }

  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;
  const revisaoId = parseUuid(String(req.params.revisaoId || ""));
  if (!revisaoId) {
    return res.status(400).json({ success: false, message: "ID de revisão inválido.", requestId });
  }

  const endpoint = `/api/noticias/${id}/revisoes/${revisaoId}`;
  try {
    const { rows } = await pool.query(
      `SELECT id, noticia_id, revisao_numero, origem, titulo, subtitulo, conteudo, data_noticia, editor_ref, criado_em
       FROM noticias_revisoes
       WHERE id = $1 AND noticia_id = $2`,
      [revisaoId, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Revisão não encontrada para esta notícia.", requestId });
    }

    log.info("NOTICIAS_REVISION_DETAIL_SUCCESS", { endpoint, method: "GET", requestId, atorId, id, revisaoId, durationMs: Date.now() - start });
    return res.json({ ...formatRevisaoDetail(rows[0]), requestId });
  } catch (err) {
    if (err?.code === "42P01") {
      return res.status(503).json({
        success: false,
        code: "REVISION_HISTORY_UNAVAILABLE",
        message: "Histórico de revisões ainda não disponível neste ambiente.",
        requestId,
      });
    }
    log.error("NOTICIAS_REVISION_DETAIL_FAILED", { endpoint, method: "GET", requestId, atorId, id, revisaoId, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao detalhar revisão da notícia.");
  }
};

exports.publicar = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;

  const method = "POST";
  const endpoint = `/api/noticias/${id}/publicar`;
  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  const profile = req.user?.perfil_acesso;

  try {
    const client = await pool.connect();
    let publishRows;
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('cms-publish-noticias'))");
      const { rows: target } = await client.query(
        "SELECT status, status_editorial, is_editable FROM noticias WHERE id = $1 FOR UPDATE", [id]
      );
      if (!target.length || target[0].status_editorial !== "ATUAL" || target[0].is_editable !== true || target[0].status !== "RASCUNHO") {
        await client.query("ROLLBACK");
        return res.status(409).json({ success: false, message: "Somente um rascunho editável pode ser publicado.", requestId });
      }


      // Rotação Editorial na Publicação: Garante que apenas esta seja ATUAL
      const { rows: atuais } = await client.query(
        `SELECT id FROM noticias
         WHERE status_editorial = 'ATUAL' AND status = 'PUBLICADA'
           AND id <> $1
         FOR UPDATE`,
        [id]
      );

      if (atuais.length > 0) {
        const idsToArchive = atuais.map(r => r.id);
        await client.query(
          `UPDATE noticias
           SET status_editorial = 'ARQUIVADA',
               is_editable = false,
               archived_at = NOW(),
               sort_date = COALESCE(sort_date, published_at, created_at)
           WHERE id = ANY($1)`,
          [idsToArchive]
        );
      }

      const { rows: baseRows } = await client.query(
        `UPDATE noticias
         SET status = 'PUBLICADA',
             published_at = COALESCE(published_at, NOW()),
             status_editorial = 'ATUAL',
             is_editable = true,
             archived_at = NULL,
             sort_date = COALESCE(sort_date, published_at, created_at)
         WHERE id = $1
         RETURNING *`,
        [id]
      );

      if (baseRows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
      }

      const noticiaBase = baseRows[0];
      const publicRef = await gerarPublicRefNoticia(client, noticiaBase);

      const { rows: publishedRows } = await client.query(
        `UPDATE noticias SET public_ref = $1 WHERE id = $2 RETURNING *`,
        [publicRef, noticiaBase.id]
      );

      publishRows = publishedRows;
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    log.info("NOTICIAS_PUBLISH_SUCCESS", { endpoint, method, requestId, atorId, profile, id, durationMs: Date.now() - start });
    return res.json({ ...publishRows[0], requestId });
  } catch (err) {
    log.error("NOTICIAS_PUBLISH_FAILED", { endpoint, method, requestId, atorId, profile, id, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao publicar notícia.");
  }
};

exports.detalharPublicaPorRef = async (req, res) => {
  const requestId = req.requestId || uuidv4();
  const publicRef = String(req.params.publicRef || "").trim();

  if (!publicRef) {
    return res.status(400).json({ success: false, message: "Referência pública inválida.", requestId });
  }
  if (!/^\d{8}-noticia-\d+$/i.test(publicRef)) {
    return res.status(400).json({ success: false, message: "Referência pública inválida para notícia.", requestId });
  }

  try {
    const { rows: newsRows } = await pool.query(
      `SELECT n.*, f.nome AS autor_nome
       FROM noticias n
       LEFT JOIN filiados f ON n.autor_id = f.id
       WHERE n.public_ref = $1
         AND n.status = 'PUBLICADA'
       LIMIT 1`,
      [publicRef]
    );

    if (newsRows.length === 0) {
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    const noticia = newsRows[0];
    const { rows: midiaRows } = await pool.query(
      "SELECT * FROM noticia_midias WHERE noticia_id = $1 ORDER BY ordem ASC",
      [noticia.id]
    );

    noticia.midias = midiaRows;
    return res.json({ ...noticia, requestId });
  } catch (err) {
    return handleDbError(err, res, requestId, "Erro ao detalhar notícia.");
  }
};

exports.arquivar = async (req, res) => {
  const requestId = req.requestId || uuidv4();
  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;

  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows } = await client.query(
      `SELECT id, status, status_editorial FROM noticias WHERE id = $1 FOR UPDATE`,
      [id]
    );

    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    const noticia = rows[0];

    if (noticia.status_editorial === "ARQUIVADA" || noticia.status !== "PUBLICADA") {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "A notícia já está arquivada.", requestId });
    }

    await client.query(
      `UPDATE noticias
       SET status_editorial = 'ARQUIVADA',
           is_editable = false,
           archived_at = NOW(),
           sort_date = COALESCE(sort_date, published_at, created_at)
       WHERE id = $1`,
      [id]
    );

    await client.query("COMMIT");
    log.info("NOTICIAS_ARCHIVE_SUCCESS", { requestId, atorId, id });
    return res.json({ success: true, requestId });
  } catch (err) {
    await client.query("ROLLBACK");
    log.error("NOTICIAS_ARCHIVE_FAILED", { requestId, atorId, id, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao arquivar notícia atual.");
  } finally {
    client.release();
  }
};

exports.excluir = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;

  const method = "DELETE";
  const endpoint = `/api/noticias/${id}`;
  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  const profile = req.user?.perfil_acesso;

  try {
    const { rows: lockRows } = await pool.query("SELECT status_editorial FROM noticias WHERE id = $1", [id]);
    if (lockRows.length === 0) {
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    if (lockRows[0].status_editorial === "ARQUIVADA") {
      return res.status(409).json({ success: false, message: "Notícia arquivada não pode ser excluída.", code: "ARCHIVED_NEWS_IMMUTABLE", requestId });
    }

    const { rowCount } = await pool.query("DELETE FROM noticias WHERE id = $1 AND status = 'RASCUNHO' AND status_editorial = 'ATUAL'", [id]);

    if (rowCount === 0) {
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    log.info("NOTICIAS_DELETE_SUCCESS", { endpoint, method, requestId, atorId, profile, id, durationMs: Date.now() - start });
    return res.json({ success: true, requestId });
  } catch (err) {
    log.error("NOTICIAS_DELETE_FAILED", { endpoint, method, requestId, atorId, profile, id, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao excluir notícia.");
  }
};

exports.adicionarMidia = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;

  const method = "POST";
  const endpoint = `/api/noticias/${id}/midias`;
  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  const profile = req.user?.perfil_acesso;

  try {
    const { rows: estadoRows } = await pool.query(
      "SELECT status_editorial, is_editable FROM noticias WHERE id = $1",
      [id]
    );

    if (estadoRows.length === 0) {
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    if (estadoRows[0].status_editorial === "ARQUIVADA" || estadoRows[0].is_editable === false) {
      return res.status(409).json({ success: false, message: "Notícia arquivada não permite adição de mídias.", requestId });
    }

    const { tipo, ordem } = req.body;

    if (!req.file) {
      return res.status(400).json({ success: false, message: "Arquivo não enviado.", requestId });
    }

    const resourceType = tipo === "VIDEO" ? "video" : "image";
    const result = await cloudinary.uploadFileBuffer(req.file.buffer, {
      resource_type: resourceType,
      folder: "noticias",
      standardizeImage: false,
    });

    const { rows } = await pool.query(
      `INSERT INTO noticia_midias (noticia_id, tipo, url, ordem)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [id, tipo || (resourceType === "video" ? "VIDEO" : "IMAGEM"), result.secure_url, ordem || 0]
    );

    log.info("NOTICIAS_ADD_MEDIA_SUCCESS", { endpoint, method, requestId, atorId, profile, id, durationMs: Date.now() - start });
    return res.status(201).json({ ...rows[0], requestId });
  } catch (err) {
    log.error("NOTICIAS_ADD_MEDIA_FAILED", { endpoint, method, requestId, atorId, profile, id, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao adicionar mídia.");
  }
};

exports.removerMidia = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  const midiaId = parseUuid(String(req.params.midiaId || ""));
  if (!midiaId) {
      return res.status(400).json({ success: false, message: "ID de mídia inválido.", requestId });
  }

  const method = "DELETE";
  const endpoint = `/api/noticias/midias/${midiaId}`;
  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  const profile = req.user?.perfil_acesso;

  try {
    const { rows: midiaRows } = await pool.query(
      "SELECT n.status_editorial, n.is_editable FROM noticias n JOIN noticia_midias nm ON n.id = nm.noticia_id WHERE nm.id = $1",
      [midiaId]
    );

    if (midiaRows.length > 0) {
      if (midiaRows[0].status_editorial === "ARQUIVADA" || midiaRows[0].is_editable === false) {
        return res.status(409).json({ success: false, message: "Mídia de notícia arquivada não pode ser removida.", requestId });
      }
    }

    const { rowCount } = await pool.query("DELETE FROM noticia_midias WHERE id = $1", [midiaId]);

    if (rowCount === 0) {
      return res.status(404).json({ success: false, message: "Mídia não encontrada.", requestId });
    }

    log.info("NOTICIAS_REMOVE_MEDIA_SUCCESS", { endpoint, method, requestId, atorId, profile, midiaId, durationMs: Date.now() - start });
    return res.json({ success: true, requestId });
  } catch (err) {
    log.error("NOTICIAS_REMOVE_MEDIA_FAILED", { endpoint, method, requestId, atorId, profile, midiaId, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao remover mídia.");
  }
};

exports.adicionarMidiaExterna = async (req, res) => {
  const start = Date.now();
  const requestId = req.requestId || uuidv4();
  const id = parseNoticiaId(req, res, requestId);
  if (id === null) return;

  const method = "POST";
  const endpoint = `/api/noticias/${id}/midias_external`;
  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  const profile = req.user?.perfil_acesso;

  try {
    if (!verificarGestao(req)) {
      return res.status(403).json({ success: false, message: "Acesso negado.", requestId });
    }

    const { rows: estadoRows } = await pool.query(
      "SELECT status_editorial, is_editable FROM noticias WHERE id = $1",
      [id]
    );

    if (estadoRows.length === 0) {
      return res.status(404).json({ success: false, message: "Notícia não encontrada.", requestId });
    }

    if (estadoRows[0].status_editorial === "ARQUIVADA" || estadoRows[0].is_editable === false) {
      return res.status(409).json({ success: false, message: "Notícia arquivada não permite adição de mídias externas.", requestId });
    }

    const { tipo, url, ordem } = req.body;

    if (!url) {
      return res.status(400).json({ success: false, message: "URL da mídia não fornecida.", requestId });
    }

    const { rows } = await pool.query(
      `INSERT INTO noticia_midias (noticia_id, tipo, url, ordem)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [id, tipo, url, ordem || 0]
    );

    log.info("NOTICIAS_ADD_EXTERNAL_MEDIA_SUCCESS", { endpoint, method, requestId, atorId, profile, id, durationMs: Date.now() - start });
    return res.status(201).json({ ...rows[0], requestId });
  } catch (err) {
    log.error("NOTICIAS_ADD_EXTERNAL_MEDIA_FAILED", { endpoint, method, requestId, atorId, profile, id, errorMessage: err.message });
    return handleDbError(err, res, requestId, "Erro ao associar mídia externa.");
  }
};

exports.obterAssinaturaUpload = async (req, res) => {
  const start = Date.now();
  const method = "POST";
  const endpoint = "/api/noticias/upload-signature";
  const requestId = req.requestId || uuidv4();
  const atorId = req.user?.id;
  if (!atorId) return res.status(401).json({ success: false, message: "Não autenticado", requestId });
  const profile = req.user?.perfil_acesso;

  try {
    if (!verificarGestao(req)) {
      return res.status(403).json({ success: false, message: "Acesso negado.", requestId });
    }

    const { folder, tags, resource_type } = req.body;

    const params = {
      folder: folder || "noticias",
      tags: tags || "noticia",
    };

    if (resource_type !== "video") {
      params.transformation = cloudinary.STANDARD_IMAGE_TRANSFORMATION_STRING;
    }

    const signatureData = cloudinary.gerarAssinaturaUpload(params);
    log.info("NOTICIAS_GET_SIGNATURE_SUCCESS", { endpoint, method, requestId, atorId, profile, durationMs: Date.now() - start });
    return res.json({ ...signatureData, requestId });
  } catch (err) {
    log.error("NOTICIAS_GET_SIGNATURE_FAILED", { endpoint, method, requestId, atorId, profile, durationMs: Date.now() - start, errorMessage: err.message });
    return res.status(500).json({ success: false, message: "Erro ao gerar assinatura.", code: "INTERNAL_SERVER_ERROR", requestId });
  }
};
