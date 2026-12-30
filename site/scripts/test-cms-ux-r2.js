const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..', '..');
const script = file => fs.readFileSync(path.join(root, 'site/public/js', file), 'utf8');
const nav = require('../public/js/area-filiado/navigation-config.js');
const comm = { perfil_acesso:'COMUNICADOR', permissions:['VIEW_SELF','EDIT_SELF','EDIT_CONTENT','NOTICIAS_GERENCIAR'] };
const admin = { perfil_acesso:'ADMIN', permissions:['*'] };
const filiado = { perfil_acesso:'FILIADO', permissions:['VIEW_SELF','EDIT_SELF','LIST_FILIADOS'] };
const ids = info => nav.getVisibleNavigationItems(info).map(item => item.id);

test('menu da assessoria contém exclusivamente comunicação e conta', () => {
  assert.deepEqual(ids(comm), ['nav-cms','nav-meus-dados','nav-informes','nav-seguranca']);
  assert.ok(!ids({...comm, permissions:[]}).includes('nav-cms'));
  assert.ok(!ids({...comm, permissions:[]}).includes('nav-informes'));
});
test('gestão mantém atalhos e filiado não recebe permissão editorial', () => {
  for (const id of ['nav-comprovante','nav-filiados','nav-relatorios','nav-notificacoes','nav-cms','nav-informes','nav-ressarcimento']) assert.ok(ids(admin).includes(id));
  assert.ok(!ids(filiado).includes('nav-cms'));
  assert.ok(ids(filiado).includes('nav-comprovante'));
  assert.ok(ids(filiado).includes('nav-informes'));
});
test('entrada editorial e deep link dependem de perfil e permissões', () => {
  assert.equal(nav.getInitialNavigationId(comm),'nav-cms');
  assert.equal(nav.getInitialNavigationId(comm,{informeRefPath:'ref'}),'nav-informes');
  assert.equal(nav.getInitialNavigationId({...comm,permissions:[]}),'nav-meus-dados');
  assert.equal(nav.getInitialNavigationId(admin),null);
  assert.equal(nav.getInitialNavigationId(filiado),null);
});

function fixture() {
  function element() {
    return { children:[], style:{}, hidden:false, textContent:'', setAttribute(){}, append(...els){this.children.push(...els);}, appendChild(el){this.children.push(el);}, replaceChildren(){this.children=[];} };
  }
  const elements = new Map();
  const get = id => { if(!elements.has(id)) elements.set(id,element()); return elements.get(id); };
  const click = [];
  for(const id of ['nav-informes','nav-meus-dados','nav-seguranca']) get(id).click=()=>click.push(id);
  const window={Utils:{obterUserInfo:()=>comm},NoticiasAdmin:{inicializarNoticias:async()=>click.push('noticias')},CMSConveniosAdmin:{canLeave:()=>true,loadBlocks:async()=>click.push('convenios')}};
  const document={getElementById:get,createElement:element};
  vm.runInNewContext(script('area-filiado/cms-admin.js'),{window,document,URL,console});
  window.CMSConveniosAdmin.canLeave=()=>true;
  const labels = id => get(id).children.at(-1).children.map(button=>button.children[1].textContent);
  const cards = id => get(id).children.at(-1).children;
  return {cms:window.CMSAdmin, window, get, labels, cards, click};
}
test('painel oferece atalhos funcionais e mídia por conteúdo', async () => {
  const a=fixture();
  await a.cms.init('COMUNICADOR',comm);
  assert.deepEqual(a.labels('cms-dashboard-admin'),['Notícias do site','Informes internos','Convênios','Mídias','Minha conta','Segurança da conta']);
  await a.cards('cms-dashboard-admin')[0].onclick(); assert.equal(a.cms.page,'home');assert.deepEqual(a.click,['noticias']);
  await a.cms.showPage('dashboard','COMUNICADOR');
  a.cards('cms-dashboard-admin')[1].onclick(); assert.equal(a.click.at(-1),'nav-informes');
  await a.cards('cms-dashboard-admin')[2].onclick();assert.equal(a.click.at(-1),'convenios');
  await a.cms.showPage('media','COMUNICADOR');
  assert.deepEqual(a.labels('cms-media-admin'),['Imagens e vídeos de notícias','Mídias de informes','Imagens de convênios']);
  await a.cards('cms-media-admin')[2].onclick(); assert.equal(a.click.at(-1),'convenios');
});
test('permissão negada não inicializa módulos e notícias exigem permissão própria', async () => {
  const a=fixture();
  await a.cms.init('FILIADO',filiado);
  assert.match(a.get('sec-cms').textContent,/não tem permissão/);
  await a.cms.showPage('convenios','FILIADO'); assert.deepEqual(a.click,[]);
  await a.cms.init('COMUNICADOR',{...comm,permissions:['EDIT_CONTENT']});
  assert.deepEqual(a.labels('cms-dashboard-admin'),['Convênios','Mídias','Minha conta','Segurança da conta']);
  await a.cms.showPage('home','COMUNICADOR'); assert.equal(a.cms.page,'dashboard');assert.deepEqual(a.click,[]);
});
test('sair de convênios com alteração não salva não troca de tela', async () => {
  const a=fixture(); await a.cms.init('COMUNICADOR',comm);
  await a.cms.showPage('convenios','COMUNICADOR');
  a.window.CMSConveniosAdmin.canLeave=()=>false;
  await a.cms.showPage('dashboard','COMUNICADOR');
  assert.equal(a.cms.page,'convenios');
  a.window.CMSConveniosAdmin.canLeave=()=>true; a.window.CMSConveniosAdmin.dirty=true;
  await a.cms.showPage('dashboard','COMUNICADOR');
  assert.equal(a.cms.page,'dashboard');assert.equal(a.window.CMSConveniosAdmin.dirty,false);
});

async function landing(cache, fresh, pathname='/area-filiado.html') {
  let start, callback, guard, active='sec-home';
  const clicks=[], calls=[], els=new Map();
  const storage=new Map([['userInfo',JSON.stringify(cache)],['token','test']]);
  const localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  for(const item of nav.NAVIGATION_ITEMS) els.set(item.id,{style:{},click(){if(!guard(this,item.target)) return;active=item.target;clicks.push(item.id);return callback(item.target);}});
  const window={
    location:{pathname},Utils:{obterToken:()=> 'test', obtenUserInfo:()=>JSON.parse(storage.get('userInfo')),obterUserInfo:()=>JSON.parse(storage.get('userInfo'))},
    AreaFiliadoNavigation:{...nav,renderSidebarNav(){},syncVisibility(info){const visible=ids(info);for(const [id,el] of els)el.style.display=visible.includes(id)?'flex':'none';}},
    Navegacao:{configurarNavegacao(cb,opts){callback=cb;guard=opts.canNavigate;}},
    MeusDados:{carregarMeusDados:async()=>fresh},Home:{inicializarHome:p=>calls.push(p)},
    CMSAdmin:{init:async(p)=>calls.push('cms:'+p),page:'dashboard'},
    InformesAdmin:{inicializarInformes:async()=>calls.push('informes'),abrirVisualizacaoInformePorRef:async()=>calls.push('deep-link')},
  };
  const document={addEventListener:(_,fn)=>start=fn,getElementById:id=>els.get(id),querySelector:q=>q.includes('af-section.active')?{id:active}:null};
  vm.runInNewContext(script('area-filiado.js'),{window,document,localStorage,console:{log(){},warn(){},error(){}},setTimeout});
  await start(); await Promise.resolve();
  return {clicks,calls,els,guard};
}
test('orquestrador usa perfil confirmado e não abre CMS com sessão não confirmada',async()=>{
  assert.deepEqual((await landing(filiado,comm)).clicks,['nav-cms']);
  assert.deepEqual((await landing(comm,null)).clicks,['nav-meus-dados']);
  const gov=await landing(comm,admin);
  assert.deepEqual(gov.clicks,[]);assert.ok(gov.calls.includes('ADMIN'));
  assert.deepEqual((await landing(comm,comm,'/area-filiado/informes/abc')).clicks,['nav-informes']);
});
test('navegação bloqueia atalhos ocultos para comunicador',async()=>{
  const a=await landing(comm,comm);
  assert.equal(a.guard(a.els.get('nav-filiados'),'sec-filiados'),false);
  assert.equal(a.guard(a.els.get('nav-cms'),'sec-cms'),true);
});
