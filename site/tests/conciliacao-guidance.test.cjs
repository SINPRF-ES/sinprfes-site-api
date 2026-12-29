const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../public/conciliacao-institucional.html'),'utf8');
const model=html.match(/<script id="r4-guidance-model">([\s\S]*?)<\/script>/)[1];
const {guidanceFor,reviewGuidance,reviewCandidates,siapeDiverges,reviewValue,canOpenReviewEditor}=vm.runInNewContext(model+'\n({guidanceFor,reviewGuidance,reviewCandidates,siapeDiverges,reviewValue,canOpenReviewEditor})');
const expected='NEW_CANDIDATE UNMAPPED_UNIT CPF_COMPLETION_CANDIDATE FUNCTIONAL_STATUS_REVIEW ARCHIVED_IN_D8 MEMBER_ABSENT_D8 IDENTITY_CONFLICT SIAPE_COMPLETION_CANDIDATE MULTIPLE_FUNCTIONAL_LINKS UNIT_REVIEW SIAPE_NAME_REVIEW D8_MEMBERSHIP_REVIEW PENSION_ORIGINATOR_REVIEW NO_ACTIVE_FUNCTIONAL_LINK NAME_ONLY_REVIEW D8_SERVER_ABSENT_SIGA SIAPE_CONFLICT FUNCTIONAL_IDENTIFIER_REVIEW CADASTRO_UNMATCHED_REVIEW MULTIPLE_D8_ROWS AMBIGUOUS_CPF AMBIGUOUS_SIAPE INVALID_DOCUMENT_CPF CADASTRO_ABSENT_D8 D8_ABSENCE_IDENTITY_REVIEW'.split(' ');
test('all 25 categories have distinct guidance',()=>{assert.equal(Object.keys(reviewGuidance).length,25);for(const category of expected){const g=guidanceFor({category});assert.ok(g.title&&g.reason&&g.instruction&&g.fields.length);}});
test('unknown category does not invent reason',()=>assert.match(guidanceFor({category:'UNKNOWN'}).reason,/Não há explicação/));
test('deduplicates by ID only and preserves distinct candidates',()=>{const row={cadastro:{id:1},candidates:[{id:'1'},{id:2},{id:2},{id:3},{nome:'X'}]};assert.equal(JSON.stringify(reviewCandidates(row)),JSON.stringify([{id:2},{id:3},{nome:'X'}]));assert.equal(row.candidates.length,5);});
test('SIAPE comparison reflects normalized set membership',()=>{const row={category:'SIAPE_CONFLICT',cadastro:{siape:'123'},siga:[],d8:[{siape:'456'}]};assert.equal(siapeDiverges(row),true);assert.equal(siapeDiverges({...row,d8:[{siape:'0000123'},{siape:'456'}]}),false);assert.equal(siapeDiverges({...row,d8:[]}),false);assert.equal(siapeDiverges({...row,category:'IDENTITY_CONFLICT'}),false);});
test('missing and false remain distinct',()=>{assert.equal(reviewValue(null),'Não informado');assert.equal(reviewValue(false),'Não');assert.equal(reviewValue(0),'0');});
test('all inline scripts compile',()=>{for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);});

test('editor requires exact record and excludes uncertain identity',()=>{assert.equal(canOpenReviewEditor({category:'UNIT_REVIEW',identityStatus:'CPF_MATCH',cadastro:{id:'42'}}),true);assert.equal(canOpenReviewEditor({category:'MEMBER_ABSENT_D8',identityStatus:null,cadastro:{id:'43'}}),true);for(const row of [{category:'IDENTITY_CONFLICT',identityStatus:'CPF_MATCH',cadastro:{id:'42'}},{category:'D8_ABSENCE_IDENTITY_REVIEW',identityStatus:null,cadastro:{id:'42'}},{category:'CPF_COMPLETION_CANDIDATE',identityStatus:'CPF_COMPLETION_CANDIDATE',cadastro:{id:'42'}},{category:'UNIT_REVIEW',identityStatus:'CPF_MATCH',cadastro:{id:'x'}},{category:'UNIT_REVIEW',identityStatus:'CPF_MATCH',cadastro:null}])assert.equal(canOpenReviewEditor(row),false);});
