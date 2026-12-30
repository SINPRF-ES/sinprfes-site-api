const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const file = path.join(__dirname,'../public/js/area-filiado/editorial-r3.js');
async function fixture(t, kind='noticias', published=false) {
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || undefined, args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.setContent('<main id="root"></main>');
  await page.evaluate(({kind,published})=>{
    const row={id:'one',titulo:'Matéria',subtitulo:'Subtítulo',conteudo:'Texto',status:published?'PUBLICADA':'RASCUNHO',status_editorial:'ATUAL',is_editable:true,midias:[]};
    window.calls=[]; window.failFile=null; window.confirmCalls=[]; window.confirm=(msg)=>{window.confirmCalls.push(msg);return true};
    window.Api={apiFetch:async(url,opt={})=>{
      const method=opt.method||'GET';
      const name=opt.body instanceof FormData?opt.body.get('file').name:null;
      window.calls.push({url,method,name,body:name?null:opt.body});
      let data; let ok=true;
      if(method==='GET') data=url.endsWith('/'+kind)?[row]:row;
      else if(url.endsWith('/midias')&&method==='POST'){
        if(name===window.failFile){ok=false;data={error:'Conexão interrompida'};}
        else {const media={id:name,tipo:opt.body.get('tipo'),url:'https://example.invalid/'+name};row.midias.push(media);data=media}
      } else if(url.endsWith('/capa')) {
        const id=opt.body.coverMediaId;
        row.capa_midia_id=id;row.capa_url=row.midias.find(m=>m.id===id)?.url||null;data={success:true,capa_midia_id:id,capa_url:row.capa_url};
      } else if(method==='POST'&&url.endsWith('/'+kind)){Object.assign(row,opt.body);data=row}
      else if(method==='PUT'){Object.assign(row,opt.body);data=row}
      else throw Error('Unexpected request '+method+' '+url);
      return {ok,json:async()=>JSON.parse(JSON.stringify(data))};
    }};
  },{kind,published});
  await page.addScriptTag({path:file});
  await page.evaluate(kind=>window.EditorialR3.mount(document.getElementById('root'),kind),kind);
  return page;
}
const media = name => ({name,mimeType:name.endsWith('.mp4')?'video/mp4':'image/png',buffer:Buffer.from('sample')});
test('fila de arquivos cria um único rascunho e envia imagens/vídeos em sequência sem publicar',async t=>{
  const p=await fixture(t);
  await p.locator('[data-new]').click();
  await p.locator('[name=titulo]').fill('Novo título');
  await p.locator('[name=conteudo]').fill('Texto de teste');
  await p.locator('[data-upload]').setInputFiles([media('a.png'),media('b.mp4')]);
  assert.equal(await p.locator('[data-upload-queue] li').count(),2);
  await p.locator('[data-upload-send]').click();
  await p.waitForFunction(()=>document.querySelector('[data-save-status]').textContent.includes('2 mídia(s) anexada(s)'));
  const calls=await p.evaluate(()=>window.calls.filter(c=>c.method!=='GET'));
  assert.deepEqual(calls.map(c=>[c.method,c.url,c.name]),[['POST','/api/noticias',null],['POST','/api/noticias/one/midias','a.png'],['POST','/api/noticias/one/midias','b.mp4']]);
  assert.equal(await p.locator('[data-upload-queue] li').count(),0);
  assert.equal(await p.locator('[data-media] img').count(),1);
  assert.equal(await p.locator('[data-preview-gallery] a').count(),1);
});
test('falha incerta não repete envio e mantém os arquivos seguintes',async t=>{
  const p=await fixture(t);
  await p.locator('[data-edit]').click();
  await p.evaluate(()=>window.failFile='b.png');
  await p.locator('[data-upload]').setInputFiles([media('a.png'),media('b.png'),media('c.png')]);
  await p.locator('[data-upload-send]').click();
  await p.waitForFunction(()=>document.querySelector('[data-save-status]').textContent.includes('não será reenviado'));
  assert.equal(await p.locator('[data-upload-queue] li').count(),2);
  await p.locator('[data-upload-send]').click();
  await p.waitForFunction(()=>document.querySelector('[data-save-status]').textContent.includes('1 mídia(s) anexada(s)'));
  assert.deepEqual(await p.evaluate(()=>window.calls.filter(c=>c.name).map(c=>c.name)),['a.png','b.png','c.png']);
  assert.equal(await p.locator('[data-upload-queue] li').count(),1);
  await p.locator('[data-publish]').click();
  assert.ok((await p.locator('[data-save-status]').textContent()).includes('fila de mídias'));
});
test('capa de informe atualiza prévia e pode ser retirada, sem editar texto',async t=>{
  const p=await fixture(t,'informes');
  await p.locator('[data-edit]').click();
  await p.locator('[data-upload]').setInputFiles(media('a.png'));
  await p.locator('[data-upload-send]').click();
  await p.waitForFunction(()=>document.querySelector('[data-media] [data-cover]'));
  await p.locator('[data-cover]').click();
  await p.waitForFunction(()=>document.querySelector('[data-preview-cover] img'));
  assert.equal(await p.locator('[data-preview-cover] img').getAttribute('src'),'https://example.invalid/a.png');
  assert.equal(await p.locator('[data-preview-gallery] img').count(),0);
  await p.locator('[data-clear-cover]').click();
  await p.waitForFunction(()=>!document.querySelector('[data-preview-cover] img'));
  assert.equal(await p.locator('[data-preview-gallery] img').count(),1);
});
test('prévia escapa título, respeita celular e não perde fila sem confirmação',async t=>{
  const p=await fixture(t);
  await p.locator('[data-edit]').click();
  await p.locator('[name=titulo]').fill('<img src=x onerror=alert(1)>');
  assert.equal(await p.locator('[data-preview-title]').textContent(),'<img src=x onerror=alert(1)>');
  assert.equal(await p.locator('[data-preview-title] img').count(),0);
  await p.locator('[data-device=mobile]').click();
  assert.equal(await p.locator('[data-preview]').evaluate(e=>getComputedStyle(e).maxWidth),'375px');
  await p.locator('[data-upload]').setInputFiles(media('a.png'));
  await p.evaluate(()=>window.confirm=()=>false);
  await p.locator('[data-close]').click();
  assert.equal(await p.locator('[data-upload-queue] li').count(),1);
});
test('envio ao publicado exige confirmação e não publica nem salva texto sujo',async t=>{
  const p=await fixture(t,'noticias',true);
  await p.locator('[data-edit]').click();
  await p.locator('[name=titulo]').fill('Alteração local');
  await p.locator('[data-upload]').setInputFiles(media('a.png'));
  await p.evaluate(()=>window.confirm=()=>false);
  await p.locator('[data-upload-send]').click();
  assert.equal(await p.evaluate(()=>window.calls.filter(c=>c.method!=='GET').length),0);
  assert.equal(await p.locator('[data-upload-queue] li').count(),1);
});
test('arrastar arquivo válido mantém os inválidos fora da fila e impedir saída com mídias pendentes',async t=>{
  const p=await fixture(t);
  await p.locator('[data-edit]').click();
  await p.evaluate(()=>{
    const dt=new DataTransfer();
    dt.items.add(new File(['ok'],'drag.png',{type:'image/png'}));
    dt.items.add(new File(['no'],'bad.txt',{type:'text/plain'}));
    document.querySelector('[data-drop]').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
  });
  assert.equal(await p.locator('[data-upload-queue] li').count(),1);
  assert.match(await p.locator('[data-save-status]').textContent(),/1 arquivo\(s\) ignorado/);
  await p.evaluate(()=>window.confirm=()=>false);
  assert.equal(await p.evaluate(()=>window.EditorialR3.canLeave()),false);
});
test('capa de notícia é pré-visualizada e impede remoção antes de retirar e salvar',async t=>{
  const p=await fixture(t);
  await p.locator('[data-edit]').click();
  await p.locator('[data-upload]').setInputFiles(media('a.png'));
  await p.locator('[data-upload-send]').click();
  await p.waitForFunction(()=>document.querySelector('[data-media] [data-cover]'));
  await p.locator('[data-cover]').click();
  assert.equal(await p.locator('[data-preview-cover] img').getAttribute('src'),'https://example.invalid/a.png');
  await p.locator('[data-remove]').click();
  assert.match(await p.locator('[data-save-status]').textContent(),/Retire ou altere a capa/);
  assert.equal(await p.evaluate(()=>window.calls.filter(c=>c.method==='DELETE').length),0);
});
