BEGIN;
CREATE TABLE conciliacao006_documentos (
 sha256 text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
 modelo text NOT NULL CHECK (modelo IN ('SIGA','D8_SERVIDOR','D8_PENSIONISTA')),
 competencia text NOT NULL CHECK (competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 recebido_por integer NOT NULL REFERENCES filiados(id), recebido_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE conciliacao006_pendencias (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 filiado_id integer NOT NULL REFERENCES filiados(id),
 campo text NOT NULL CHECK (campo IN ('lotacao','situacao')),
 anterior text, novo text NOT NULL, cadastro_snapshot text,
 documento text NOT NULL REFERENCES conciliacao006_documentos(sha256),
 evidencia jsonb NOT NULL, estado text NOT NULL DEFAULT 'OPEN' CHECK (estado IN ('OPEN','CLOSED')),
 conflito boolean NOT NULL DEFAULT false, criado_em timestamptz NOT NULL DEFAULT now(), encerrado_em timestamptz,
 UNIQUE(documento,filiado_id,campo), CHECK (anterior IS DISTINCT FROM novo),
 CHECK (campo <> 'situacao' OR (anterior IS NOT DISTINCT FROM 'ATIVO' AND novo='VETERANO'))
);
CREATE INDEX conciliacao006_abertas ON conciliacao006_pendencias(filiado_id,campo) WHERE estado='OPEN';
CREATE TABLE conciliacao006_historico (
 pendencia_id bigint PRIMARY KEY REFERENCES conciliacao006_pendencias(id),
 filiado_id integer NOT NULL REFERENCES filiados(id), autor_id integer NOT NULL REFERENCES filiados(id),
 campo text NOT NULL, anterior text, novo text NOT NULL,
 documento text NOT NULL REFERENCES conciliacao006_documentos(sha256), evidencia jsonb NOT NULL,
 aplicado_em timestamptz NOT NULL DEFAULT now()
);
COMMIT;
