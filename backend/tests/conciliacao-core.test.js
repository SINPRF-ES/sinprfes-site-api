"use strict";
const {parseD8}=require("../src/services/conciliacao/d8.parser");
const {parseSiga}=require("../src/services/conciliacao/siga.parser");
const {validCpf,matchIdentities}=require("../src/services/conciliacao/identity");
// Deterministically generated test identifiers, never imported from real reports.
function fixtureCpf(seed){
 let d=String(seed).padStart(9,"0");
 for(let n=9;n<=10;n++){
  let sum=0;for(let i=0;i<n;i++)sum+=Number(d[i])*(n+1-i);
  d+=String(((sum*10)%11)%10);
 }
 return d;
}
const a=fixtureCpf(12345678), b=fixtureCpf(23456789);
const formatted=a.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,"$1.$2.$3-$4");
const d8=(type="SERVIDOR",total="123,45")=>"Relatório Analítico D8\n11/2099 123456 PESSOA TESTE R$ 123,45 "+formatted+" DPRF "+type+"\nTotal de Registros: 1 Valor Total: R$ "+total+" Página: 1 de 1";
const person=(cpf=a,siape="0123456",nome="PESSOA TESTE")=>({cpf,siape,nome});
const cadastro=(cpf=null,siape="123456",nome="Pessoa Teste",id=1)=>({cpf,siape,nome,id});
const status=(c,d)=>matchIdentities(c,d).proposals[0].status;
test("D8 exact cents and registration normalization",()=>{
 const r=parseD8([d8()]);expect(r.totalCentavos).toBe(12345);expect(r.rows[0].siape).toBe("0123456");expect(r.rows[0].cpf).toBe(a);
});
test("D8 pension recipient",()=>expect(parseD8([d8("PENSIONISTA")]).type).toBe("PENSIONISTA"));
test("D8 rejects inconsistent totals",()=>expect(()=>parseD8([d8("SERVIDOR","123,46")])).toThrow("D8_TOTAL_MISMATCH"));
test("D8 rejects missing page",()=>expect(()=>parseD8([d8().replace("1 de 1","1 de 2")])).toThrow("D8_PAGE"));
const sigaRow={numero:1,cpf:a,siape:"123456",nome:"PESSOA TESTE",cargo:"POLICIAL RODOVIARIO FEDERAL",situacao:"APOSENTADO",vinculo:"Não"};
const page=rows=>({page:1,pages:1,reference:"01/01/2099",rows});
test("SIGA preserves multiple functional links",()=>{
 const r=parseSiga([page([sigaRow,{...sigaRow,numero:2,siape:"123457",vinculo:"Sim"}])]);
 expect(r.rows).toHaveLength(2);expect(r.rows.map(x=>x.vinculoAtivo)).toEqual([false,true]);
});
test("SIGA rejects missing sequential row",()=>expect(()=>parseSiga([page([{...sigaRow,numero:2}])])).toThrow("SIGA_ROW_INVALID"));
test("CPF checksum",()=>{expect(validCpf(a)).toBe(a);expect(validCpf("11111111111")).toBeNull();expect(validCpf(a.slice(0,10)+((Number(a[10])+1)%10))).toBeNull();});
test("complete missing CPF only with SIAPE and name",()=>expect(status([cadastro()],[person()])).toBe("CPF_COMPLETION_CANDIDATE"));
test("name mismatch requires review",()=>expect(status([cadastro(null,"123456","OUTRO NOME")],[person()])).toBe("SIAPE_NAME_REVIEW"));
test("conflicting CPF is not overwritten",()=>expect(status([cadastro(b)],[person()])).toBe("IDENTITY_CONFLICT"));
test("CPF with alternate functional link",()=>expect(status([cadastro(a)],[person(a,"123457"),person()])).toBe("CPF_MATCH"));
test("ambiguous registration",()=>expect(status([cadastro(),cadastro(null,"123456","OUTRO",2)],[person()])).toBe("AMBIGUOUS_SIAPE"));
test("name only is not enough",()=>expect(status([cadastro(null,null)],[person()])).toBe("NAME_ONLY_REVIEW"));
test("unknown person",()=>expect(status([],[person()])).toBe("NEW_CANDIDATE"));
test("two source people claiming same record",()=>{
 const r=matchIdentities([cadastro()],[person(),person(b)]);
 expect(r.proposals.map(x=>x.status)).toEqual(["IDENTITY_CONFLICT","IDENTITY_CONFLICT"]);
});
test("invalid source CPF quarantined",()=>expect(matchIdentities([],[person("11111111111")]).invalid).toHaveLength(1));
