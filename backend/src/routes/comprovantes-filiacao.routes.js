"use strict";
const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const auth = require("../middlewares/auth");
const pool = require("../config/db");
const { gerarPdfComprovanteFiliacao } = require("../services/pdf.service");
const { emitir, validar } = require("../services/comprovantes-filiacao.service");
const mensagem = { error: "Muitas tentativas. Tente novamente mais tarde." };
const limiter = max => rateLimit({ windowMs: 60_000, max, standardHeaders: true, legacyHeaders: false, message: mensagem });
router.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.set("Referrer-Policy", "no-referrer");
  next();
});
router.post("/me", auth, limiter(10), async (req, res) => {
  if (req.query && Object.keys(req.query).length || req.body && Object.keys(req.body).length) {
    return res.status(400).json({ error: "A emissão não recebe dados de titular." });
  }
  try {
    const pdf = await emitir({ pool, filiadoId: req.user.id, gerarPdf: gerarPdfComprovanteFiliacao });
    if (!pdf) return res.status(403).json({ error: "Emissão restrita a filiados com cadastro vigente." });
    res.set("Content-Disposition", 'attachment; filename="comprovante-filiacao.pdf"');
    return res.type("application/pdf").send(pdf);
  } catch (_) {
    return res.status(503).json({ error: "Não foi possível emitir o comprovante agora." });
  }
});
router.post("/validar", limiter(20), async (req, res) => {
  try {
    return res.json(await validar({ pool, body: req.body }));
  } catch (_) {
    return res.status(503).json({ error: "Validação temporariamente indisponível." });
  }
});
module.exports = router;
