BEGIN;
CREATE TABLE conciliacao006_d8_decisoes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 modelo text NOT NULL CHECK (modelo IN ('D8_SERVIDOR','D8_PENSIONISTA')),
 competencia text NOT NULL CHECK (competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 conjunto text NOT NULL CHECK (conjunto ~ '^[0-9a-f]{64}$'),
 documentos text[] NOT NULL CHECK (cardinality(documentos) >= 2),
 escolhido text NOT NULL REFERENCES conciliacao006_documentos(sha256),
 motivo text NOT NULL CHECK (motivo IN ('EQUIVALENCIA_CONFIRMADA','DIVERGENCIA_CONFERIDA')),
 autor_id integer NOT NULL REFERENCES filiados(id),
 decidido_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE(modelo,competencia,conjunto),
 CHECK (array_position(documentos,NULL) IS NULL AND escolhido = ANY(documentos))
);
CREATE INDEX conciliacao006_d8_decisoes_slot ON conciliacao006_d8_decisoes(modelo,competencia,id DESC);
COMMIT;
