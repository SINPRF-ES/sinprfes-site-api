'use strict';
// Run independently with node --test and CHROME_PATH pointing to a Chromium browser.
const {test}=require('node:test'), assert=require('node:assert/strict');
const crypto=require('node:crypto'), path=require('node:path'), Module=require('node:module');
const express=require('express'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),otp=require('speakeasy');
const web=path.resolve(__dirname,'../../site/public');
const password=crypto.randomBytes(15).toString('hex');
const twofa_secret=otp.generateSecret().base32;
Object.assign(process.env,{JWT_SECRET:crypto.randomBytes(32).toString('hex'),
  CONCILIACAO_ENABLED:'true',CONCILIACAO_OPERATIONAL_ENABLED:'true',CONCILIACAO_ALLOWED_USER_IDS:'2'});
const user={id:7,cpf:'01000100162',nome:'Teste',perfil_acesso:'FUNCIONARIO',twofa_secret,
  senha_hash:bcrypt.hashSync(password,4),situacao_sindical:'NAO_FILIADO'};
const owner={...user,id:2,cpf:'00000000002',perfil_acesso:'ADMIN',twofa_secret:null,situacao_sindical:'FILIADO_SINPRF_ES'};
const accounts=[owner,user,{...owner,id:9,perfil_acesso:'DIRETORIA'}];
const db={async query(sql,args){
  if(sql.includes('WHERE id = $1'))return {rows:accounts.filter(x=>x.id===args[0])};
  if(sql.includes('FROM conciliacao006_pendencias'))return {rows:[]};
  throw Error('SQL inesperado');
}};
const unused=()=>{throw Error('unexpected route')};
const stubs={'../config/db':db,'../../config/db':db,'../utils/log':{info(){},warn(){},error(){}},
 '../services/filiados.service':{buscarPorCpf:async cpf=>accounts.find(x=>x.cpf===cpf),registrarUltimoAcesso:async()=>{}},
 '../services/auth.service':{createRefreshToken:async()=>crypto.randomUUID()},
 '../controllers/filiados.controller':new Proxy({},{get:()=>unused}),'../middlewares/imageOptimizer':()=>unused};
const original=Module._load;
Module._load=function(name,...args){return Object.hasOwn(stubs,name)?stubs[name]:original.call(this,name,...args)};
const app=express();app.use(express.json());
app.post('/api/auth/login',require('../src/controllers/auth.controller').login);
app.get('/ordinary',require('../src/middlewares/auth'),(req,res)=>res.sendStatus(200));
app.get('/api/filiados',(req,res)=>res.json([]));
app.use('/api/filiados',require('../src/routes/filiados.routes'));
app.get('/config.js',(req,res)=>res.type('js').send('window.API_BASE_URL=location.origin'));
app.use(express.static(web));
let server,base;
test.before(async()=>{server=app.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');base='http://127.0.0.1:'+server.address().port});
test.after(()=>{Module._load=original;server.close()});
const code=()=>otp.totp({secret:twofa_secret,encoding:'base32'});
const login=(extra={})=>fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({cpf:user.cpf,senha:password,conciliacaoWeb:true,token_2fa:code(),...extra})});
const status=async(token,url='/api/filiados/conciliacao/acesso')=>(await fetch(base+url,{headers:{Authorization:'Bearer '+token}})).status;
test('staff login requires explicit web flow, password and 2FA',async()=>{
 assert.equal((await login({conciliacaoWeb:false})).status,403);
 assert.equal((await login({senha:'incorrect'})).status,400);
 assert.equal((await (await login({token_2fa:null})).json()).requires_2fa,true);
 assert.equal((await login({token_2fa:'invalid'})).status,400);
});
test('restricted token cannot reach ordinary portal or survive account revocation',async()=>{
 const result=await (await login()).json();
 const token=result.conciliacaoToken;assert(token&&!result.refreshToken&&!result.token);
 assert.equal(await status(token),200);assert.equal(await status(token,'/ordinary'),401);
 for(const [field,value] of [['bloqueado',true],['arquivado_em','2026-12-01'],['perfil_acesso','ADMIN']]){
  const before=user[field];user[field]=value;
  try{assert.equal(await status(token),403);assert.equal((await login()).status,403)}finally{user[field]=before}
 }
 process.env.CONCILIACAO_OPERATIONAL_ENABLED='false';
 try{assert.equal(await status(token),403);assert.equal((await login()).status,403)}finally{process.env.CONCILIACAO_OPERATIONAL_ENABLED='true'}
});
test('Chromium: login with TOTP, staff menu, same upload and logout',async()=>{
 const browser=await require('playwright-core').chromium.launch({executablePath:process.env.CHROME_PATH});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(4000);
  await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
  await page.goto(base+'/login.html');await page.fill('#login-cpf',user.cpf);await page.fill('#login-senha',password);
  await page.click('#btn-login-submit');await page.fill('#login-token-2fa',code());await page.click('#btn-login-submit');
  await page.waitForURL('**/conciliacao-equipe.html');
  await page.getByRole('button',{name:'Conciliação cadastral'}).click();
  const frame=page.frameLocator('iframe');
  await frame.getByLabel('Relatórios PDF').waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('token')),null);
  await page.click('#sair');await page.waitForURL('**/login.html');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('conciliacao006')),null);
 }finally{await browser.close()}
});
test('Chromium: member menu uses server authorization for owner, staff and other director',async()=>{
 const browser=await require('playwright-core').chromium.launch({executablePath:process.env.CHROME_PATH});
 const prior=user.situacao_sindical;user.situacao_sindical='FILIADO_SINPRF_ES';
 try{
  const ownerResult=await (await login({cpf:owner.cpf})).json();
  assert(ownerResult.token&&ownerResult.refreshToken&&!ownerResult.conciliacaoToken);
  for(const u of accounts){
   const page=await browser.newPage();page.setDefaultTimeout(4000);
   await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
   await page.goto(base+'/config.js');
   await page.setContent('<nav></nav><section id="sec-filiados"></section>');
   for(const name of ['config.js','js/utils.js','js/area-filiado/navigation-config.js','js/area-filiado/filiados-admin.js'])await page.addScriptTag({url:base+'/'+name});
   const token=u===owner?ownerResult.token:jwt.sign({id:u.id},process.env.JWT_SECRET,{expiresIn:'2m'});
   const auth=page.waitForResponse(r=>r.url().endsWith('/conciliacao/acesso'));
   await page.evaluate(({token,perfil})=>{
    localStorage.setItem('token',token);localStorage.setItem('lastStrongAuthAt',String(Date.now()));
    AreaFiliadoNavigation.renderSidebarNav(document.querySelector('nav'));
    AreaFiliadoNavigation.syncVisibility({perfil_acesso:perfil});
    document.querySelector('#nav-filiados').onclick=()=>FiliadosAdmin.inicializarFiliados(perfil);
   },{token,perfil:u.perfil_acesso});
   await page.click('#nav-filiados');assert.equal((await auth).status(),u.id===9?403:200);
   if(u.id===9)assert.equal(await page.locator('#btn-conciliacao-cadastral').count(),0);
   else {await page.click('#btn-conciliacao-cadastral');await page.frameLocator('iframe').getByLabel('Relatórios PDF').waitFor()}
   await page.close();
  }
 }finally{user.situacao_sindical=prior;await browser.close()}
});
