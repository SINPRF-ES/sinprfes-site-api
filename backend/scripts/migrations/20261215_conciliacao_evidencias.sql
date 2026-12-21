BEGIN;
ALTER TABLE conciliacao006_documentos ADD COLUMN referencia_inicio date, ADD COLUMN referencia_fim date;
ALTER TABLE conciliacao006_documentos ADD CHECK (referencia_inicio IS NULL AND referencia_fim IS NULL OR referencia_inicio IS NOT NULL AND referencia_fim IS NOT NULL AND referencia_inicio <= referencia_fim);
ALTER TABLE conciliacao006_pendencias ADD COLUMN motivo_revisao text;
CREATE TABLE conciliacao006_evidencias (
 documento text NOT NULL REFERENCES conciliacao006_documentos(sha256),
 filiado_id integer NOT NULL REFERENCES filiados(id), campo text NOT NULL CHECK(campo IN ('lotacao','situacao')),
 valor text, evidencia jsonb NOT NULL,
 PRIMARY KEY(documento,filiado_id,campo)
);
CREATE INDEX conciliacao006_evidencias_cadastro ON conciliacao006_evidencias(filiado_id,campo);
CREATE TABLE conciliacao006_bloqueios (
 pendencia_id bigint NOT NULL REFERENCES conciliacao006_pendencias(id),
 documento text NOT NULL REFERENCES conciliacao006_documentos(sha256),
 motivo text NOT NULL, registrado_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(pendencia_id,documento,motivo)
);
UPDATE conciliacao006_pendencias SET conflito=true,motivo_revisao='EVIDENCIA_LEGADA_NAO_REVALIDADA' WHERE estado='OPEN';
COMMIT;
