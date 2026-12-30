const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const file = path.join(__dirname,'../public/js/area-filiado/editorial-r3.js');

async function fixture(t) {
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || undefined, args:['--no-sandbox']});
  t.after(()=>browser.close());
  const p=await browser.newPage();
  await p.setContent('<main id="root"></main>');
  await p.evaluate(()=>{
    const mk=id=>({id,titulo:'Matéria '+id,subtitulo:'Sub',conteudo:'Texto '+id,status:'RASCUNHO',status_editorial:'ATUAL',is_editable:true,midias:[],versao_conteudo:'f'.repeat(64)});
    const rows=[mk('a'),mk('b')];
    const rev={id:'rev-a',noticia_id:'a',revisao_numero:1,titulo:'Versão anterior A',subtitulo:'Antiga',conteudo:'Texto anterior A',data_noticia:'2026-12-01',origem:'BASELINE'};
    window.calls=[]; window.holdList=false; window.holdDetail=false; window.confirm=()=>true;
    window.Api={apiFetch:async(url,opt={})=>{
      const method=opt.method||'GET'; window.calls.push({url,method,body:opt.body});
      let data;
      if(method==='PUT') {data=Object.assign(rows.find(r=>url.endsWith('/'+r.id)),opt.body);}
      else if(url==='/api/noticias')data=rows;
      else if(url.includes('/a/revisoes/rev-a')){
        if(window.holdDetail)await new Promise(resolve=>window.releaseDetail=resolve);
        data=rev;
      }else if(url.includes('/a/revisoes?')){
        if(window.holdList)await new Promise(resolve=>window.releaseList=resolve);
        data={items:[rev],pagination:{page:1,totalPages:1}};
      }else if(url.includes('/b/revisoes?')) data={items:[],pagination:{page:1,totalPages:1}};
      else data=rows.find(r=>url.endsWith('/'+r.id));
      return {ok:true,json:async()=>JSON.parse(JSON.stringify(data))};
    }};
  });
  await p.addScriptTag({path:file});
  await p.evaluate(()=>window.EditorialR3.mount(document.getElementById('root'),'noticias'));
  await p.locator('[data-edit=a]').click();
  return p;
}
test('histórico atrasado de A não aparece na matéria B',async t=>{
  const p=await fixture(t);
  await p.evaluate(()=>window.holdList=true);
  await p.locator('[data-history-load]').click();
  await p.waitForFunction(()=>typeof window.releaseList==='function');
  await p.locator('[data-edit=b]').click();
  await p.evaluate(()=>window.releaseList());
  await p.waitForTimeout(100);
  assert.equal(await p.locator('[name=titulo]').inputValue(),'Matéria b');
  assert.equal(await p.locator('[data-revision-view]').count(),0);
});
test('detalhe atrasado não pode restaurar revisão de A em B',async t=>{
  const p=await fixture(t);
  await p.locator('[data-history-load]').click();
  await p.evaluate(()=>window.holdDetail=true);
  await p.locator('[data-revision-view]').click();
  await p.waitForFunction(()=>typeof window.releaseDetail==='function');
  await p.locator('[data-edit=b]').click();
  await p.evaluate(()=>window.releaseDetail());
  await p.waitForTimeout(100);
  assert.equal(await p.locator('[data-revision-restore]').count(),0);
  assert.equal(await p.locator('[name=titulo]').inputValue(),'Matéria b');
});
test('recuperar revisão não grava nem publica até ação explícita',async t=>{
  const p=await fixture(t);
  await p.locator('[data-history-load]').click();
  await p.locator('[data-revision-view]').click();
  await p.locator('[data-revision-restore]').click();
  await p.waitForTimeout(1400);
  assert.equal(await p.locator('[name=titulo]').inputValue(),'Versão anterior A');
  assert.equal(await p.evaluate(()=>calls.filter(c=>c.method!=='GET').length),0);
  await p.locator('[data-save]').click();
  await p.waitForFunction(()=>calls.some(c=>c.method==='PUT'));
  const writes=await p.evaluate(()=>calls.filter(c=>c.method!=='GET'));
  assert.deepEqual(writes.map(c=>[c.method,c.url]),[['PUT','/api/noticias/a']]);
  assert.equal(writes[0].body.expected_versao,'f'.repeat(64));
});
