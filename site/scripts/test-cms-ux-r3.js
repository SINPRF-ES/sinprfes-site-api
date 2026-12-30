const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'../..');
const source = f => fs.readFileSync(path.join(root,f),'utf8');
const ID='bf923c6a-4959-4674-9844-0c201630983d';
function fixture(kind, handler) {
  const calls=[];
  const query=async(sql,args)=>{calls.push([sql,args]);return handler(sql,args);};
  const pool={query,connect:async()=>({query,release(){}})};
  const mod={exports:{}};
  vm.runInNewContext(source('backend/src/controllers/'+kind+'.controller.js'),{
    exports:mod.exports,require:name=>name.includes('/config/db')?pool:name==='uuid'?{v4:()=>ID}:name.includes('/log')?{info(){},warn(){},error(){}}:name.includes('/parseUuid')?{parseUuid:v=>v}:name.includes('/canon')?{ehPerfilGestao:()=>true}:name.includes('/dbError')?{handleDbError:(err,res)=>res.status(500).json({message:err.message})}:{},Date,Boolean,String,Number,Map,console
  });
  const req={user:{id:1,perfil_acesso:'ADMIN'},params:{id:ID},body:{titulo:'Rascunho',conteudo:'Texto'},query:{}};
  const res={code:200,body:null,status(n){this.code=n;return this;},json(v){this.body=v;return this;}};
  return {calls,req,res,ctrl:mod.exports};
}
for(const kind of ['noticias','informes']){
  test(kind+': criação grava somente o rascunho novo, sem rotação',async()=>{
    const f=fixture(kind,sql=>({rows:sql.includes('INSERT INTO')?[{id:ID,status:'RASCUNHO'}]:[]}));
    await f.ctrl.criar(f.req,f.res);
    assert.equal(f.res.code,201);
    assert.equal(f.calls.length,3);
    assert.match(f.calls[1][0],/INSERT INTO.*\(titulo/s);
    assert.match(f.calls[1][0],/'RASCUNHO'/);
    assert.ok(!f.calls.some(([sql])=>/UPDATE|FOR UPDATE/.test(sql)));
  });
  test(kind+': publicação só arquiva publicação anterior, nunca outro rascunho',async()=>{
    const f=fixture(kind,sql=>{
      if(sql.includes('SELECT status, status_editorial'))return{rows:[{status:'RASCUNHO',status_editorial:'ATUAL',is_editable:true}]};
      if(sql.includes('SELECT id FROM'))return{rows:[{id:'outro-publicado'}]};
      if(sql.includes('RETURNING'))return{rows:[{id:ID,status:'PUBLICADA',public_ref:'20261230-ref-01'}]};
      return{rows:[]};
    });
    await f.ctrl.publicar(f.req,f.res);
    assert.equal(f.res.code,200);
    assert.ok(f.calls.some(([sql])=>sql.includes('pg_advisory_xact_lock')));
    assert.ok(f.calls.some(([sql])=>/WHERE status_editorial = 'ATUAL' AND status = 'PUBLICADA'/.test(sql)));
    const archived=f.calls.find(([sql])=>sql.includes("SET status_editorial = 'ARQUIVADA'"));
    assert.ok(archived);
    assert.ok(!archived[0].includes("status = 'PUBLICADA'"));
    assert.equal(archived[1][0][0],'outro-publicado');
  });
  test(kind+': arquivar rascunho rejeita sem escrita',async()=>{
    const f=fixture(kind,sql=>({rows:sql.startsWith('SELECT')?[{id:ID,status:'RASCUNHO',status_editorial:'ATUAL'}]:[]}));
    await f.ctrl.arquivar(f.req,f.res);
    assert.equal(f.res.code,409);
    assert.ok(!f.calls.some(([sql])=>sql.trim().startsWith('UPDATE')));
  });
  test(kind+': PUT não publica e autosave exige estado original',async()=>{
    const f=fixture(kind,sql=>({rows:sql.startsWith('SELECT')?[{status:'RASCUNHO',status_editorial:'ATUAL',is_editable:true}]:[]}));
    f.req.body.status='PUBLICADA';
    await f.ctrl.atualizar(f.req,f.res);
    assert.equal(f.res.code,400); assert.ok(!f.calls.some(([sql])=>sql.trim().startsWith('UPDATE')));
    f.req.body.status='RASCUNHO'; f.req.body.expected_status='RASCUNHO';
    await f.ctrl.atualizar(f.req,f.res);
    const update=f.calls.find(([sql])=>sql.trim().startsWith('UPDATE'));
    assert.ok(update); assert.match(update[0],/WHERE id = \$7 AND status = \$8 AND status_editorial = 'ATUAL' AND is_editable = true/);
    assert.equal(update[1][7],'RASCUNHO');
  });
}
test('rotas preservam autenticação dos informes e permissão editorial',()=>{
  const internal=source('backend/src/routes/informes.routes.js');
  const publicNews=source('backend/src/routes/noticias.routes.js');
  assert.match(internal,/router.get\("\/", authMiddleware,/);
  for(const s of [internal,publicNews])assert.match(s,/requirePermission\("NOTICIAS_GERENCIAR"\)/);
});
test('migration does not alter content rows and preserves one current published',()=>{
  const sql=source('backend/scripts/migration_cms_ux_r3.sql');
  assert.ok(!/\b(?:UPDATE|DELETE FROM|INSERT INTO)\s+(?:noticias|informes)\b/i.test(sql));
  assert.equal((sql.match(/WHERE status_editorial = 'ATUAL' AND status = 'PUBLICADA'/g)||[]).length,2);
  assert.match(sql,/RAISE EXCEPTION 'Unknown editorial index/);
});
