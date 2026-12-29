from playwright.sync_api import sync_playwright
from pathlib import Path
import os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1280,'height':950}); errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content((Path(__file__).resolve().parent.parent/'public/conciliacao-institucional.html').read_text(encoding='utf-8'))
 page.evaluate('''() => {result={mode:'SIMULATION',persistence:'NONE',counts:{SIAPE_CONFLICT:1},sources:{cadastro:1,siga:null,d8Servidor:null,d8Pensionista:1},reviews:{}}; const row={occurrence:1,category:'SIAPE_CONFLICT',identityStatus:'SIAPE_CONFLICT',cadastro:{id:1,nome:'Pessoa Sintética',cpf:'***.***.***-25',siape:'0123456',situacao:'PENSIONISTA'},candidates:[{id:'1',nome:'Pessoa Sintética'},{id:2,nome:'Outro candidato'}],siga:[],d8:[{nome:'Pessoa Sintética',cpf:'***.***.***-25',siape:'0654321',tipo:'SERVIDOR',page:1}],before:null,after:null,sourceUnit:null};result.reviews.SIAPE_CONFLICT={mode:'SIMULATION',persistence:'NONE',rows:[row]};r3Start(1);renderAlerts();}''')
 page.evaluate('openReview("SIAPE_CONFLICT","Conflitos de SIAPE")')
 assert page.locator('.review-card').count()==1
 assert page.locator('.review-difference').count()==3
 assert '0123456' in page.locator('.review-difference').first.inner_text()
 assert 'Fonte não fornecida' in page.locator('.review-comparison').inner_text()
 assert 'finais iguais não comprovam' in page.locator('.review-card').inner_text()
 page.locator('.review-card summary').click()
 assert page.locator('.review-card details').inner_text().count('Outro candidato')==1
 page.locator('.r3-controls select').select_option('ACCEPTED')
 page.locator('.r3-controls textarea').fill('Conferência sintética')
 page.locator('.r3-controls button').click()
 assert page.evaluate('r3.get("SIAPE_CONFLICT",1).status')=='ACCEPTED'
 page.locator('.review-card summary').click()
 if os.environ.get('CONCILIACAO_SCREENSHOT'):
  page.locator('.review-card').screenshot(path=os.environ['CONCILIACAO_SCREENSHOT'])
 # All known categories and a fallback render without exception.
 count=page.evaluate('''() => {let n=0;for(const category of [...Object.keys(reviewGuidance),"UNKNOWN"]){const row={occurrence:1,category,cadastro:null,candidates:[],siga:[],d8:[],before:null,after:null,sourceUnit:null};reviewRows=[row];renderReview();if(document.querySelectorAll('.review-card').length!==1)throw Error(category);n++;}return n;}''')
 assert count==26
 # R5.3: actual click passes the exact institutional ID, never the name.
 page.evaluate("""() => {
    window.editedId=null;
    window.FiliadosAdmin={canEditFromConciliacao:()=>true,editarDaConciliacao:async id=>{window.editedId=id;}};
    window.auditRow=null;window.openOperationalReview006=async row=>{window.auditRow=row.cadastro.id;};
    reviewRows=[{occurrence:1,category:'UNIT_REVIEW',identityStatus:'CPF_MATCH',cadastro:{id:'42',nome:'Sintético'},candidates:[],siga:[],d8:[],before:'SEDE',after:'DEL 01 - Viana'}];
    renderReview();
 }""")
 page.get_by_role('button',name='Editar',exact=True).click()
 assert page.evaluate('editedId')=='42'
 page.get_by_role('button',name='Corrigir com evidência').click()
 assert page.evaluate('auditRow')=='42'
 page.evaluate('FiliadosAdmin.canEditFromConciliacao=()=>false;renderReview()')
 assert page.get_by_role('button',name='Editar',exact=True).count()==0
 assert page.get_by_role('button',name='Corrigir com evidência').count()==1
 page.evaluate('reviewRows[0].identityStatus="IDENTITY_CONFLICT";renderReview()')
 assert page.get_by_role('button',name='Corrigir com evidência').count()==0
 assert not errors, errors
 print('CHROMIUM_RENDER=PASS; CATEGORIES=25; FALLBACK=PASS; SIAPE_HIGHLIGHT=PASS; DEDUP=PASS; DECISION_MEMORY=PASS; JS_ERRORS=0')
 b.close()
