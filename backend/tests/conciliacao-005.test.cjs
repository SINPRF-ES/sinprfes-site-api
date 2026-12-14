const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseD8}=require('../src/services/conciliacao/d8.parser');
const {matchIdentities}=require('../src/services/conciliacao/identity');
const {simulateInstitutional}=require('../src/services/conciliacao/institutional.simulation');
const {buildInstitutionalResponse}=require('../src/services/conciliacao/institutional.response');
function cpf(seed){let d=String(seed).padStart(9,'0');for(let n=9;n<=10;n++){let sum=0;for(let i=0;i<n;i++)sum+=Number(d[i])*(n+1-i);d+=String(((sum*10)%11)%10);}return d;}
const a=cpf(10001001),b=cpf(10001002);
const rec=(over={})=>({id:'1',cpf:a,siape:'0123456',nome:'SINTETICO A',situacao:'PENSIONISTA',situacao_sindical:'FILIADO_SINPRF_ES',lotacao:null,uf_sindicato_externo:null,arquivado_em:null,atualizado_em:null,...over});
const pension=(over={})=>({cpf:a,siape:'7654321',nome:'SINTETICO A',tipo:'PENSIONISTA',...over});
const match=(records,links)=>matchIdentities(records,links).proposals[0];
test('unknown pension identifier with exact CPF remains review, not equivalence',()=>{const p=match([rec()],[pension()]);assert.equal(p.status,'CPF_MATCH');assert.equal(p.identifierReview,true);});
test('literal collision with different person cannot become candidate by pension number',()=>{const p=match([rec({cpf:b,siape:'7654321',nome:'OUTRO'})],[pension()]);assert.equal(p.status,'NEW_CANDIDATE');assert.equal(p.recordId,null);});
test('equal digits do not prove unknown pension equivalence',()=>assert.equal(match([rec()],[pension({siape:'0123456'})]).identifierReview,true));
test('known legacy server representation retains padding behavior',()=>{const p=match([rec()],[{...pension(),tipo:'SERVIDOR',siape:'123456'}]);assert.equal(p.status,'CPF_MATCH');assert.equal(p.identifierReview,false);});
test('genuine server mismatch remains conflict even with pension link',()=>assert.equal(match([rec()],[{...pension(),tipo:'SERVIDOR'},pension({siape:'0123456'})]).status,'SIAPE_CONFLICT'));
test('multiple server links preserved; unknown pension cannot erase review',()=>{const p=match([rec()],[{...pension(),tipo:'SERVIDOR',siape:'123456'},{...pension(),tipo:'SERVIDOR',siape:'123457'},pension()]);assert.equal(p.status,'CPF_MATCH');assert.equal(p.links.length,3);assert.equal(p.identifierReview,true);});
test('pension 7, 8 and 9 digit values preserved without inferred type',()=>{for(const v of ['0123456','00123456','001234567']){const f=a.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4');const page='Relatório Analítico D8\n11/2099 '+v+' PESSOA TESTE R$ 1,00 '+f+' DPRF PENSIONISTA\nTotal de Registros: 1 Valor Total: R$ 1,00 Página: 1 de 1';const r=parseD8([page]).rows[0];assert.equal(r.siape,v);assert.equal(r.siapeOriginal,v);}});
test('institutional simulation emits review and executes SELECT only',async()=>{let queries=[];let row=rec();let before=JSON.stringify(row);const db={query:async(sql,args)=>{queries.push(sql);return {rows:[row]};}};const doc={model:'D8_PENSIONISTA',type:'PENSIONISTA',competence:'11/2099',document:{sha256:'synthetic'},rows:[pension()]};const result=await simulateInstitutional(db,['synthetic'],{recognize:()=>doc,includeReviewContext:true});const response=buildInstitutionalResponse(result);assert.equal(response.counts.FUNCTIONAL_IDENTIFIER_REVIEW,1);assert.equal(response.counts.SIAPE_CONFLICT,undefined);assert.equal(response.persistence,'NONE');assert.equal(response.capabilities.apply,false);assert.equal(response.capabilities.persist,false);assert.equal(queries.length,1);assert.match(queries[0].trim(),/^SELECT\b/i);assert.equal(JSON.stringify(row),before);});
