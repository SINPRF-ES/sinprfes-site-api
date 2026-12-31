-- Exclusively disposable PostgreSQL with synthetic identities.
BEGIN;
INSERT INTO filiados(id) VALUES (1),(2);
INSERT INTO conciliacao006_documentos(sha256,modelo,competencia,recebido_por,referencia_inicio,referencia_fim) VALUES
 (repeat('a',64),'D8_SERVIDOR','2099-12',1,'2099-12-01','2099-12-31'),
 (repeat('b',64),'D8_SERVIDOR','2099-12',1,'2099-12-01','2099-12-31'),
 (repeat('c',64),'D8_PENSIONISTA','2099-12',1,NULL,NULL),
 (repeat('d',64),'SIGA','2099-12',1,'2099-12-10','2099-12-10');
INSERT INTO conciliacao006_d8_proveniencia VALUES
 (repeat('a',64),'D8_SERVIDOR','2099-12','PDF','D8_SHARED_V1',repeat('e',64),2,100),
 (repeat('b',64),'D8_SERVIDOR','2099-12','D8_NATIVE','D8_SHARED_V1',repeat('e',64),2,100);
INSERT INTO conciliacao006_d8_revisao(documento_a,documento_b,motivo) VALUES
 (repeat('a',64),repeat('b',64),'EQUIVALENT_SHARED_FIELDS_REVIEW');
-- Both physical sources preserved; no automatic decision.
DO $$ BEGIN
 IF (SELECT count(*) FROM conciliacao006_documentos)<>4 OR
    (SELECT count(*) FROM conciliacao006_d8_proveniencia)<>2 OR
    (SELECT count(*) FROM conciliacao006_d8_decisoes)<>0 THEN RAISE EXCEPTION 'baseline provenance'; END IF;
END $$;
INSERT INTO conciliacao006_d8_decisoes(modelo,competencia,conjunto,documentos,escolhido,motivo,autor_id)
 VALUES('D8_SERVIDOR','2099-12',repeat('f',64),ARRAY[repeat('a',64),repeat('b',64)],repeat('b',64),'EQUIVALENCIA_CONFIRMADA',2);
DO $$ BEGIN
 IF (SELECT count(*) FROM conciliacao006_documentos)<>4 OR
    (SELECT count(*) FROM conciliacao006_d8_decisoes WHERE escolhido=repeat('b',64) AND autor_id=2)<>1 OR
    (SELECT count(*) FROM conciliacao006_pendencias)<>0 OR
    (SELECT count(*) FROM conciliacao006_historico)<>0 THEN RAISE EXCEPTION 'decision side effects'; END IF;
 BEGIN
 INSERT INTO conciliacao006_d8_decisoes(modelo,competencia,conjunto,documentos,escolhido,motivo,autor_id)
 VALUES('D8_SERVIDOR','2099-12',repeat('f',64),ARRAY[repeat('a',64),repeat('b',64)],repeat('a',64),'DIVERGENCIA_CONFERIDA',2);
 RAISE EXCEPTION 'duplicate decision accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
 INSERT INTO conciliacao006_d8_decisoes(modelo,competencia,conjunto,documentos,escolhido,motivo,autor_id)
 VALUES('D8_SERVIDOR','2099-12',repeat('0',64),ARRAY[repeat('a',64),repeat('b',64)],repeat('c',64),'DIVERGENCIA_CONFERIDA',2);
 RAISE EXCEPTION 'foreign selection accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO conciliacao006_d8_decisoes(modelo,competencia,conjunto,documentos,escolhido,motivo,autor_id)
 VALUES('D8_SERVIDOR','2099-12',repeat('0',64),ARRAY[repeat('a',64),repeat('b',64)],repeat('a',64),'DIVERGENCIA_CONFERIDA',99);
 RAISE EXCEPTION 'unknown author accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
ROLLBACK;
DO $$ BEGIN
 IF (SELECT count(*) FROM conciliacao006_documentos)<>0 OR
    (SELECT count(*) FROM conciliacao006_d8_proveniencia)<>0 OR
    (SELECT count(*) FROM conciliacao006_d8_revisao)<>0 OR
    (SELECT count(*) FROM conciliacao006_d8_decisoes)<>0 THEN RAISE EXCEPTION 'rollback failed'; END IF;
END $$;
SELECT 'D8_R23C_POSTGRES=PASS';
