const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const base = path.resolve(__dirname, '../..');
const script = file => fs.readFileSync(path.join(base, file), 'utf8');

test('rota pública não chama autenticação; inativos exigem autorização e no-store', async () => {
  let handlers, auth = 0, controller = 0;
  const roles = require(path.join(base, "backend/src/config/roles.config.js"));
  const permissionModule = { exports: {} };
  vm.runInNewContext(script("backend/src/middlewares/requirePermission.js"), { module: permissionModule, require: name => name.includes("roles.config") ? roles : { AUTH: { TOKEN_INVALIDO: "token", PERMISSAO_INSUFICIENTE: "permissao" } } });
  const router = { get(_path, ...h) { handlers = h; }, post() {}, put() {} };
  const multer = () => ({ single() {} });
  multer.memoryStorage = () => ({});
  const mockRequire = name => {
    if (name === 'express') return { Router: () => router };
    if (name === 'multer') return multer;
    if (name.includes('middlewares/auth')) return (req, res, next) => { auth++; if (req.user) next(); else res.status(401); };
    if (name.includes("requirePermission")) return permissionModule.exports;
    if (name.includes('contentBlock.controller')) return { getBlocks() { controller++; } };
    if (name.includes('imageOptimizer')) return () => {};
    throw Error(name);
  };
  vm.runInNewContext(script('backend/src/routes/contentBlock.routes.js'), { require: mockRequire, module: { exports: {} } });
  const req = { query: {} }, res = { code: 200, header: '', status(code) { this.code = code; return this; }, json() { return this; }, set(_key, v) { this.header = v; } };
  const run = () => handlers[0](req, res, () => handlers[1](req, res));
  run(); assert.equal(auth, 0); assert.equal(controller, 1);
  req.query.includeInactive = 'true'; run(); assert.equal(res.code, 401); assert.equal(controller, 1); assert.equal(res.header, 'private, no-store');
  req.user = { perfil_acesso: 'FILIADO', situacao_sindical: 'FILIADO_SINPRF_ES' }; run(); assert.equal(res.code, 403); assert.equal(controller, 1);
  for (const perfil of ['COMUNICADOR', 'ADMIN', 'DIRETORIA', 'FUNCIONARIO']) {
    req.user.perfil_acesso = perfil; run();
  }
  assert.equal(controller, 5); assert.equal(auth, 6);
  req.user.situacao_sindical = 'NAO_FILIADO'; run(); assert.equal(res.code, 403); assert.equal(controller, 5);
});

function setup(selected = null, fail = false) {
  const form = { reportValidity: () => true }, status = { textContent: '' };
  const values = { 'cms-title': 'Empresa', 'cms-body': 'Benefício', 'cms-type': 'image', 'cms-media': '', 'cms-link': '', 'cms-order': '3' };
  const doc = { getElementById: id => id === 'cms-convenio-form' ? form : id === 'cms-editor-status' ? status : { value: values[id] }, querySelectorAll: () => [] };
  const requests = [];
  const window = { confirm: () => true, Api: { apiFetch: async (url, opts) => {
    requests.push({ url, ...opts });
    return fail ? { ok: false, json: async () => ({ error: 'Falha' }) } : { ok: true, json: async () => ({ id: selected?.id || '10', page: 'convenios', ...opts.body }) };
  } } };
  vm.runInNewContext(script('site/public/js/area-filiado/cms-admin.js'), { window, document: doc, URL, console });
  const cms = window.CMSConveniosAdmin;
  cms.selected = selected; cms.dirty = true; cms.blocks = selected ? [selected, { id: '99' }] : [{ id: '99' }];
  cms.renderBlocks = status => { cms.result = status; };
  return { cms, requests, values, status };
}
test('novo rascunho cria somente um registro inativo', async () => {
  const { cms, requests } = setup(); await cms.save('save');
  assert.equal(requests.length, 1); assert.equal(requests[0].method, 'POST'); assert.equal(requests[0].body.is_active, false); assert.equal(requests[0].body.page, 'convenios');
  assert.equal(cms.blocks.length, 2); assert.match(cms.result, /Rascunho salvo/);
});
test('publicar atualiza apenas o convênio escolhido', async () => {
  const { cms, requests } = setup({ id: '7', is_active: false }); await cms.save('publish');
  assert.equal(requests.length, 1); assert.equal(requests[0].url, '/api/content-blocks/7'); assert.equal(requests[0].body.is_active, true); assert.equal(requests[0].body.page, undefined); assert.ok(cms.blocks.some(b => b.id === '99'));
});
test('atualizar publicado conserva publicação; despublicar só modifica estado', async () => {
  const first = setup({ id: '7', is_active: true }); await first.cms.save('save');
  assert.equal(first.requests[0].body.is_active, true);
  const second = setup({ id: '7', is_active: true }); await second.cms.save('hide');
  assert.deepEqual(JSON.parse(JSON.stringify(second.requests[0].body)), { is_active: false });
});
test('falha não limpa edição nem declara sucesso', async () => {
  const { cms, status } = setup(null, true); await cms.save('publish');
  assert.equal(cms.dirty, true); assert.equal(cms.result, undefined); assert.match(status.textContent, /Falha/);
});
test('URL perigosa impede gravação', async () => {
  const { cms, requests, values } = setup(); values['cms-link'] = 'javascript:alert(1)'; await cms.save('publish');
  assert.equal(requests.length, 0);
});
