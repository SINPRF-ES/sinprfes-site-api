const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const source = f => fs.readFileSync(path.join(root, f), 'utf8');

const ID = 'bf923c6a-4959-4674-9844-0c201630983d';
const OTHER_ID = 'cf923c6a-4959-4674-9844-0c201630983e';
const REV_ID = 'df923c6a-4959-4674-9844-0c201630983f';

function controllerFixture(kind, handler, overrides = {}) {
  const calls = [];
  const query = async (sql, args) => {
    calls.push([sql, args]);
    return handler(sql, args);
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const mod = { exports: {} };
  const perfil = overrides.perfil ?? 'ADMIN';
  const isGestao = overrides.isGestao ?? (perfil === 'ADMIN');

  vm.runInNewContext(source('backend/src/controllers/' + kind + '.controller.js'), {
    exports: mod.exports,
    require: name => {
      if (name.includes('/config/db')) return pool;
      if (name === 'uuid') return { v4: () => ID };
      if (name.includes('/log')) return { info() {}, warn() {}, error() {} };
      if (name.includes('/parseUuid')) return { parseUuid: v => (/^[0-9a-f-]{36}$/i.test(v) ? v : null) };
      if (name.includes('/canon')) return { ehPerfilGestao: () => isGestao };
      if (name.includes('/dbError')) return { handleDbError: (err, res) => res.status(500).json({ message: err.message }) };
      return {};
    },
    Date, Boolean, String, Number, Map, console,
  });

  const headers = {};
  const req = {
    user: overrides.user === undefined ? { id: 'actor-01', perfil_acesso: perfil } : overrides.user,
    audienciaEscopo: overrides.audienciaEscopo,
    params: { id: ID, ...(overrides.params || {}) },
    body: { ...(overrides.body || {}) },
    query: { ...(overrides.query || {}) },
  };
  const res = {
    code: 200,
    body: null,
    headers,
    set(k, v) { headers[k.toLowerCase()] = v; return this; },
    status(n) { this.code = n; return this; },
    json(v) { this.body = v; return this; },
  };
  return { calls, req, res, ctrl: mod.exports, headers };
}

function sha256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function expectedFingerprint(kind, row) {
  const dateField = kind === 'noticias' ? 'data_noticia' : 'data_informe';
  const rawDate = row[dateField];
  const dateToken = !rawDate ? '' : kind === 'informes'
    ? String(rawDate).slice(0, 10)
    : new Date(rawDate).toISOString();
  return sha256(JSON.stringify([
    String(row.titulo ?? ''),
    String(row.subtitulo ?? ''),
    String(row.conteudo ?? ''),
    dateToken,
  ]));
}

function loadEditorialUtils() {
  const windowObj = { addEventListener() {} };
  vm.runInNewContext(source('site/public/js/area-filiado/editorial-r3.js'), {
    window: windowObj,
    URL,
    Date,
    Number,
    String,
    Array,
    Object,
    Set,
    WeakMap,
    JSON,
    Math,
    RegExp,
    setTimeout,
    clearTimeout,
    console,
  });
  return windowObj.EditorialR3;
}

// --- Backend revision & authorization tests ---
for (const kind of ['noticias', 'informes']) {
  const wrongScope = kind === 'noticias' ? 'INTERNA' : 'PUBLICA';
  const rightScope = kind === 'noticias' ? 'PUBLICA' : 'INTERNA';
  const dateField = kind === 'noticias' ? 'data_noticia' : 'data_informe';
  const parentCol = kind === 'noticias' ? 'noticia_id' : 'informe_id';

  test(`${kind}: histórico nega acesso sem autenticação, sem gestão e com audiência incorreta`, async () => {
    const dbFail = () => { throw new Error('DB não deveria ser consultado'); };

    // 401 unauthenticated
    const unauthList = controllerFixture(kind, dbFail, { user: null, audienciaEscopo: rightScope });
    await unauthList.ctrl.listarRevisoes(unauthList.req, unauthList.res);
    assert.equal(unauthList.res.code, 401);
    assert.equal(unauthList.headers['cache-control'], 'no-store, private');

    // 403 non-management filiado
    const nonMgmt = controllerFixture(kind, dbFail, { perfil: 'FILIADO', isGestao: false, audienciaEscopo: rightScope });
    await nonMgmt.ctrl.listarRevisoes(nonMgmt.req, nonMgmt.res);
    assert.equal(nonMgmt.res.code, 403);
    assert.equal(nonMgmt.headers['cache-control'], 'no-store, private');

    const nonMgmtDetail = controllerFixture(kind, dbFail, {
      perfil: 'FILIADO', isGestao: false, audienciaEscopo: rightScope, params: { id: ID, revisaoId: REV_ID },
    });
    await nonMgmtDetail.ctrl.detalharRevisao(nonMgmtDetail.req, nonMgmtDetail.res);
    assert.equal(nonMgmtDetail.res.code, 403);

    // 403 wrong audience scope
    const badScope = controllerFixture(kind, dbFail, { audienciaEscopo: wrongScope });
    await badScope.ctrl.listarRevisoes(badScope.req, badScope.res);
    assert.equal(badScope.res.code, 403);

    const badScopeDetail = controllerFixture(kind, dbFail, { audienciaEscopo: wrongScope, params: { id: ID, revisaoId: REV_ID } });
    await badScopeDetail.ctrl.detalharRevisao(badScopeDetail.req, badScopeDetail.res);
    assert.equal(badScopeDetail.res.code, 403);
  });

  test(`${kind}: histórico paginado com ordem estável, limite máximo e dados mínimos`, async () => {
    const f = controllerFixture(kind, sql => {
      if (sql.includes(`FROM ${kind} WHERE id = $1`)) return { rows: [{ id: ID }] };
      if (sql.includes('COUNT(*)')) return { rows: [{ total: 25 }] };
      return {
        rows: [
          {
            id: REV_ID,
            [parentCol]: ID,
            revisao_numero: 2,
            origem: 'ATUALIZACAO',
            titulo: 'Título v2',
            subtitulo: 'Sub v2',
            [dateField]: '2026-12-30T15:00:00Z',
            resumo: 'Resumo curto v2',
            conteudo_tamanho: 42,
            editor_ref: 'actor-01',
            criado_em: '2026-12-30T16:00:00Z',
          },
          {
            id: 'ef923c6a-4959-4674-9844-0c2016309830',
            [parentCol]: ID,
            revisao_numero: 1,
            origem: 'BASELINE',
            titulo: 'Título baseline',
            subtitulo: null,
            [dateField]: '2026-12-01T12:00:00Z',
            resumo: 'Resumo baseline',
            conteudo_tamanho: 15,
            editor_ref: null,
            criado_em: '2026-12-01T12:00:00Z',
          },
        ],
      };
    }, { audienciaEscopo: rightScope, query: { pagina: '2', limite: '999' } });

    await f.ctrl.listarRevisoes(f.req, f.res);
    assert.equal(f.res.code, 200);
    assert.equal(f.headers['cache-control'], 'no-store, private');
    assert.match(f.headers.vary, /Authorization/);

    const listQuery = f.calls.find(([sql]) => sql.includes('ORDER BY revisao_numero DESC, id DESC'));
    assert.ok(listQuery);
    assert.equal(listQuery[1][1], 50); // capped at MAX=50
    assert.equal(listQuery[1][2], 50); // offset = (2-1)*50

    assert.equal(f.res.body.pagination.page, 2);
    assert.equal(f.res.body.pagination.perPage, 50);
    assert.equal(f.res.body.pagination.totalItems, 25);
    assert.equal(f.res.body.items[0].autoria_registrada, true);
    assert.equal(f.res.body.items[1].is_baseline, true);
    assert.equal(f.res.body.items[1].autoria_registrada, false);
    assert.equal(f.res.body.items[1].editor_ref, null);
    assert.equal('autor_nome' in f.res.body.items[0], false);
    assert.equal('capa_url' in f.res.body.items[0], false);
    assert.equal('public_ref' in f.res.body.items[0], false);
    assert.equal('status' in f.res.body.items[0], false);
    assert.equal('conteudo' in f.res.body.items[0], false);
  });

  test(`${kind}: paginação inválida retorna 400`, async () => {
    const f = controllerFixture(kind, () => ({ rows: [] }), { audienciaEscopo: rightScope, query: { pagina: '0', limite: '10' } });
    await f.ctrl.listarRevisoes(f.req, f.res);
    assert.equal(f.res.code, 400);

    const f2 = controllerFixture(kind, () => ({ rows: [] }), { audienciaEscopo: rightScope, query: { pagina: '1', limite: 'abc' } });
    await f2.ctrl.listarRevisoes(f2.req, f2.res);
    assert.equal(f2.res.code, 400);
  });

  test(`${kind}: detalhe de revisão isola por conteúdo pai (revisão de outro id retorna 404)`, async () => {
    const f = controllerFixture(kind, (sql, args) => {
      assert.match(sql, new RegExp(`WHERE id = \\$1 AND ${parentCol} = \\$2`));
      assert.deepEqual(Array.from(args), [REV_ID, OTHER_ID]);
      return { rows: [] };
    }, { audienciaEscopo: rightScope, params: { id: OTHER_ID, revisaoId: REV_ID } });

    await f.ctrl.detalharRevisao(f.req, f.res);
    assert.equal(f.res.code, 404);
    assert.ok(!f.calls.some(([sql]) => /UPDATE|INSERT|DELETE/.test(sql)));
  });

  test(`${kind}: tabela ausente (42P01) falha graciosamente com 503`, async () => {
    const f = controllerFixture(kind, sql => {
      if (sql.includes(`FROM ${kind} WHERE id = $1`)) return { rows: [{ id: ID }] };
      const err = new Error('relation does not exist');
      err.code = '42P01';
      throw err;
    }, { audienciaEscopo: rightScope });
    await f.ctrl.listarRevisoes(f.req, f.res);
    assert.equal(f.res.code, 503);
    assert.equal(f.res.body.code, 'REVISION_HISTORY_UNAVAILABLE');
  });

  test(`${kind}: concorrência em PUT rejeita versão/estado divergente com 409 sem gravar`, async () => {
    const row = {
      id: ID,
      status: 'PUBLICADA',
      status_editorial: 'ATUAL',
      is_editable: true,
      titulo: 'Título atual com acentuação',
      subtitulo: 'Subtítulo 🙂',
      conteudo: 'Corpo salvo no servidor',
      [dateField]: '2026-12-30T15:00:00.000Z',
    };
    const validFingerprint = expectedFingerprint(kind, row);

    // 1. Wrong fingerprint -> 409 + ROLLBACK + no UPDATE
    const fConflict = controllerFixture(kind, sql => {
      if (sql.includes('FOR UPDATE')) return { rows: [row] };
      return { rows: [] };
    }, {
      body: {
        titulo: 'Edição local',
        conteudo: 'Texto local',
        expected_status: 'PUBLICADA',
        expected_versao: '0'.repeat(64),
      },
    });
    await fConflict.ctrl.atualizar(fConflict.req, fConflict.res);
    assert.equal(fConflict.res.code, 409);
    assert.equal(fConflict.res.body.code, 'EDITORIAL_CONFLICT');
    assert.ok(fConflict.calls.some(([sql]) => sql === 'ROLLBACK'));
    assert.ok(!fConflict.calls.some(([sql]) => sql.trim().startsWith('UPDATE')));

    // 2. Matching fingerprint (proves pure-JS SHA-256 == node:crypto) -> 200 + set_config actor + UPDATE
    const fOk = controllerFixture(kind, sql => {
      if (sql.includes('FOR UPDATE')) return { rows: [row] };
      if (sql.trim().startsWith('UPDATE')) return { rows: [{ ...row, titulo: 'Título novo' }] };
      return { rows: [] };
    }, {
      body: {
        titulo: 'Título novo',
        expected_status: 'PUBLICADA',
        expected_versao: validFingerprint,
      },
    });
    await fOk.ctrl.atualizar(fOk.req, fOk.res);
    assert.equal(fOk.res.code, 200);
    const setCfg = fOk.calls.find(([sql]) => sql.includes('set_config'));
    assert.ok(setCfg);
    assert.equal(setCfg[1][0], 'actor-01');
    assert.equal(fOk.res.body.versao_conteudo, expectedFingerprint(kind, { ...row, titulo: 'Título novo' }));

    // 3. State divergence -> 409 + no UPDATE
    const fState = controllerFixture(kind, sql => {
      if (sql.includes('FOR UPDATE')) return { rows: [{ ...row, status: 'PUBLICADA' }] };
      return { rows: [] };
    }, {
      body: {
        titulo: 'Edição local',
        expected_status: 'RASCUNHO',
      },
    });
    await fState.ctrl.atualizar(fState.req, fState.res);
    assert.equal(fState.res.code, 409);
    assert.equal(fState.res.body.code, 'EDITORIAL_STATE_CONFLICT');
    assert.ok(!fState.calls.some(([sql]) => sql.trim().startsWith('UPDATE')));

    // 4. Invalid expected_versao -> 400
    const fBadVer = controllerFixture(kind, sql => {
      if (sql.includes('FOR UPDATE')) return { rows: [row] };
      return { rows: [] };
    }, {
      body: { titulo: 'X', expected_versao: 'not-a-sha256' },
    });
    await fBadVer.ctrl.atualizar(fBadVer.req, fBadVer.res);
    assert.equal(fBadVer.res.code, 400);
    assert.ok(!fBadVer.calls.some(([sql]) => sql.trim().startsWith('UPDATE')));
  });

  test(`${kind}: detalhar não expõe versao_conteudo para perfil não-gestão`, async () => {
    const row = {
      id: ID,
      status: 'PUBLICADA',
      status_editorial: 'ATUAL',
      titulo: 'Pública',
      conteudo: 'Corpo',
      [dateField]: '2026-12-30T15:00:00.000Z',
    };
    const fPub = controllerFixture(kind, sql => ({ rows: sql.includes('_midias') ? [] : [row] }), {
      user: null,
      isGestao: false,
      perfil: '',
    });
    await fPub.ctrl.detalhar(fPub.req, fPub.res);
    assert.equal(fPub.res.code, 200);
    assert.equal('versao_conteudo' in fPub.res.body, false);

    const fMgmt = controllerFixture(kind, sql => ({ rows: sql.includes('_midias') ? [] : [row] }), {
      perfil: 'ADMIN',
      isGestao: true,
    });
    await fMgmt.ctrl.detalhar(fMgmt.req, fMgmt.res);
    assert.equal(fMgmt.res.code, 200);
    assert.match(fMgmt.res.body.versao_conteudo, /^[0-9a-f]{64}$/);
  });
}

test('rotas R4.2 protegem revisões com auth, audiência e NOTICIAS_GERENCIAR', () => {
  const nRoutes = source('backend/src/routes/noticias.routes.js');
  const iRoutes = source('backend/src/routes/informes.routes.js');
  assert.match(nRoutes, /router\.get\("\/:id\/revisoes",[\s\S]*?escopoPublico,[\s\S]*?authMiddleware,[\s\S]*?requirePermission\("NOTICIAS_GERENCIAR"\)/);
  assert.match(nRoutes, /router\.get\("\/:id\/revisoes\/:revisaoId",[\s\S]*?escopoPublico,[\s\S]*?authMiddleware,[\s\S]*?requirePermission\("NOTICIAS_GERENCIAR"\)/);
  assert.match(iRoutes, /router\.get\(\s*"\/:id\/revisoes",[\s\S]*?authMiddleware,[\s\S]*?escopoInterno,[\s\S]*?requirePermission\("NOTICIAS_GERENCIAR"\)/);
  assert.match(iRoutes, /router\.get\(\s*"\/:id\/revisoes\/:revisaoId",[\s\S]*?authMiddleware,[\s\S]*?escopoInterno,[\s\S]*?requirePermission\("NOTICIAS_GERENCIAR"\)/);
});

test('migration R4.2 é aditiva, transacional, com lock_timeout, baseline sem autoria inventada e append-only', () => {
  const sql = source('backend/scripts/migration_cms_ux_r42.sql');
  assert.match(sql, /BEGIN;/);
  assert.match(sql, /COMMIT;/);
  assert.match(sql, /SET LOCAL lock_timeout = '3s'/);
  assert.ok(!/\b(?:UPDATE|DELETE FROM|DROP TABLE|ALTER TABLE)\s+(?:noticias|informes)\b/i.test(sql));
  assert.ok(!/DROP INDEX/i.test(sql));
  assert.match(sql, /\bIS (?:NOT )?DISTINCT FROM\b/);
  assert.match(sql, /'BASELINE'/);
  assert.match(sql, /fn_editorial_revisao_append_only/);
  assert.match(sql, /ON DELETE CASCADE/);
});

// --- Editor visual, XSS sanitization, paste cleaning & diff tests ---
test('utils: safeUrl e safeLinkUrl bloqueiam esquemas inseguros e permitem apenas protocolos autorizados', () => {
  const { utils } = loadEditorialUtils();
  assert.equal(utils.safeUrl('https://sinprf.example/img.png'), 'https://sinprf.example/img.png');
  assert.equal(utils.safeUrl('mailto:a@b.example'), '');
  assert.equal(utils.safeUrl('javascript:alert(1)'), '');
  assert.equal(utils.safeUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(utils.safeUrl('//evil.example/a.png'), '');

  assert.equal(utils.safeLinkUrl('https://sinprf.example/doc'), 'https://sinprf.example/doc');
  assert.equal(utils.safeLinkUrl('http://sinprf.example/doc'), 'http://sinprf.example/doc');
  assert.equal(utils.safeLinkUrl('mailto:contato@sinprf.example'), 'mailto:contato@sinprf.example');
  assert.equal(utils.safeLinkUrl('JAVASCRIPT:alert(1)'), '');
  assert.equal(utils.safeLinkUrl('  java\tscript:alert(1)'), '');
  assert.equal(utils.safeLinkUrl('vbscript:msgbox(1)'), '');
  assert.equal(utils.safeLinkUrl('file:///etc/passwd'), '');
});

test('utils: canRoundtripMarkdown preserva conteúdo desconhecido/avançado no modo Markdown', () => {
  const { utils } = loadEditorialUtils();
  assert.equal(utils.canRoundtripMarkdown(''), true);
  assert.equal(utils.canRoundtripMarkdown('## Título\n\nParágrafo com **negrito**, *itálico* e [link](https://sinprf.example).\n\n- Item 1\n- Item 2\n\n1. Passo 1\n2. Passo 2'), true);

  // Must refuse unsafe/lossy constructs without rewriting
  for (const unsafe of [
    '<div>HTML literal</div>',
    '<script>alert(1)</script>',
    '```js\nconsole.log(1)\n```',
    'Texto com `codigo` inline',
    '| col1 | col2 |\n| --- | --- |',
    '![alt](https://sinprf.example/a.png)',
    '> Citação em bloco',
    '  - Lista aninhada',
    'Texto com [link](javascript:alert(1))',
    'Referência [texto][ref]',
    'Escape \\*literal\\*',
    'Entidade &copy; 2026',
    '---',
    'Texto ~~riscado~~',
    'Texto __sublinhado__',
    'Texto ***misto***',
    '#### Título nível 4',
  ]) {
    assert.equal(utils.canRoundtripMarkdown(unsafe), false, `Esperado false para: ${unsafe}`);
  }
});

test('utils: markdownToSafeVisualHtml e fallback escapam XSS e não emitem HTML arbitrário', () => {
  const { utils } = loadEditorialUtils();
  assert.equal(utils.markdownToSafeVisualHtml('<img src=x onerror=alert(1)>'), null);
  const safeFallback = utils.renderSafeMarkdownFallback('<img src=x onerror=alert(1)>');
  assert.ok(!safeFallback.includes('<img'));
  assert.ok(safeFallback.includes('&lt;img'));

  const html = utils.markdownToSafeVisualHtml('## Aviso\n\nVeja [aqui](https://sinprf.example/a?x=1&y=2).');
  assert.ok(html.includes('<h2>Aviso</h2>'));
  assert.ok(html.includes('href="https://sinprf.example/a?x=1&amp;y=2"'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
  assert.ok(!html.includes('onclick'));
});

test('utils: sanitizeRichHtmlToMarkdown limpa colagem Word/Docs, XSS, handlers on* e links perigosos', () => {
  const { utils } = loadEditorialUtils();
  const dirtyHtml = `
    <!-- [if gte mso 9]><xml></xml><![endif]-->
    <style>.MsoNormal{color:red}</style>
    <script>alert('xss')</script>
    <iframe src="https://evil.example"></iframe>
    <svg onload="alert(1)"><script>alert(2)</script></svg>
    <h2 class="MsoNormal" onclick="evil()">Comunicado</h2>
    <p style="font-size:12pt">Texto <strong onmouseover="evil()">importante</strong> e <em>atualizado</em>.</p>
    <p>Link seguro: <a href="https://sinprf.example/doc(1)?a=1&amp;b=2" onclick="evil()">Baixar</a></p>
    <p>Link ruim 1: <a href="javascript:alert(1)">Clique</a></p>
    <p>Link ruim 2: <a href="&#106;avascript&#58;alert(2)">Clique2</a></p>
    <p>Link ruim 3: <a href="data:text/html,&lt;script&gt;alert(3)&lt;/script&gt;">Clique3</a></p>
    <ul><li>Primeiro</li><li>Segundo</li></ul>
    <ol><li>Um</li><li>Dois</li></ol>
    <img src="x" onerror="alert(4)">
  `;
  const md = utils.sanitizeRichHtmlToMarkdown(dirtyHtml);
  assert.ok(md.includes('## Comunicado'));
  assert.ok(md.includes('**importante**'));
  assert.ok(md.includes('*atualizado*'));
  assert.ok(md.includes('[Baixar](https://sinprf.example/doc%281%29?a=1&b=2)'));
  assert.ok(md.includes('- Primeiro\n- Segundo'));
  assert.ok(md.includes('1. Um\n2. Dois'));
  assert.ok(md.includes('Clique'));
  assert.ok(!/javascript:|data:|<script|<style|<iframe|<svg|<img|onerror|onclick|onmouseover/i.test(md));

  // Unclosed script tag must fail closed
  const unclosed = utils.sanitizeRichHtmlToMarkdown('<p>Antes</p><script>alert(1)');
  assert.equal(unclosed, 'Antes');
});

test('utils: visualNodeToMarkdown descarta nós perigosos e links javascript', () => {
  const { utils } = loadEditorialUtils();
  const text = v => ({ nodeType: 3, nodeValue: v });
  const el = (tagName, childNodes = [], attrs = {}) => ({
    nodeType: 1,
    tagName,
    childNodes,
    children: childNodes.filter(c => c.nodeType === 1),
    getAttribute: k => attrs[k] || null,
  });
  const rootNode = el('div', [
    el('h2', [text('Título')]),
    el('script', [text('alert(1)')]),
    el('p', [
      text('Veja '),
      el('strong', [text('isso')]),
      text(' e '),
      el('a', [text('ruím')], { href: 'javascript:alert(1)' }),
      text(' ou '),
      el('a', [text('bom')], { href: 'https://sinprf.example/' }),
    ]),
  ]);
  const md = utils.visualNodeToMarkdown(rootNode);
  assert.equal(md, '## Título\n\nVeja **isso** e ruím ou [bom](https://sinprf.example/)');
});

test('utils: computeLineDiff identifica linhas alteradas e lida com textos grandes', () => {
  const { utils } = loadEditorialUtils();
  const diff = JSON.parse(JSON.stringify(utils.computeLineDiff('linha 1\nlinha 2\nlinha 3', 'linha 1\nlinha 2 alterada\nlinha 3')));
  assert.deepEqual(diff, [
    { type: 'same', text: 'linha 1' },
    { type: 'removed', text: 'linha 2' },
    { type: 'added', text: 'linha 2 alterada' },
    { type: 'same', text: 'linha 3' },
  ]);
});

// --- Restoration, read-only & no-autopublish contract tests ---
test('editorial-r3.js garante restauro sem escrita/autopublicação, pausa de autosave e arquivado somente leitura', () => {
  const js = source('site/public/js/area-filiado/editorial-r3.js');
  // View revision must only perform GET and never touch form fields
  assert.match(js, /async function viewRevision\(revisaoId\)[\s\S]*?await req\(`\$\{api\}\/\$\{encodeURIComponent\(record\.id\)\}\/revisoes\/\$\{encodeURIComponent\(revisaoId\)\}`\)/);
  // Restore sets restoredHold=true, never calls save() or transition()
  const restoreFn = js.match(/function restoreRevisionToForm\(rev\) \{[\s\S]*?\n    \}/);
  assert.ok(restoreFn);
  assert.match(restoreFn[0], /restoredHold = true/);
  assert.match(restoreFn[0], /global\.confirm\(/);
  assert.ok(!/\bsave\s*\(/.test(restoreFn[0]));
  assert.ok(!/\btransition\s*\(/.test(restoreFn[0]));
  assert.ok(!/capa_url|capa_midia_id|midias|public_ref|autor_id|versao_conteudo\s*=/.test(restoreFn[0]));
  // Autosave checks both restoredHold and conflictHold
  assert.match(js, /auto && \(record\?\.status !== 'RASCUNHO' \|\| restoredHold \|\| conflictHold\)/);
  // 409 conflict pauses autosave and preserves local edits
  assert.match(js, /if \(e\.status === 409\)/);
  assert.match(js, /conflictHold = true/);
  // Archived items offer read-only history without restore button
  assert.match(js, /data-history=/);
  assert.match(js, /const canRestore = !readOnly && record\?\.is_editable && record\.status_editorial === 'ATUAL';/);
});
