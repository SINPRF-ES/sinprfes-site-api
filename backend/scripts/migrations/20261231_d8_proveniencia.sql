CREATE TABLE conciliacao006_d8_proveniencia (
 documento text PRIMARY KEY REFERENCES conciliacao006_documentos(sha256),
 modelo text NOT NULL CHECK (modelo IN ('D8_SERVIDOR','D8_PENSIONISTA')),
 competencia text NOT NULL,
 formato text NOT NULL CHECK (formato IN ('PDF','D8_NATIVE')),
 versao text,
 assinatura text,
 registros bigint,
 total_centavos bigint,
 CHECK ((versao IS NULL AND assinatura IS NULL AND registros IS NULL AND total_centavos IS NULL) OR
 (versao IS NOT NULL AND assinatura IS NOT NULL AND assinatura ~ '^[a-f0-9]{64}$' AND registros IS NOT NULL AND registros > 0 AND total_centavos IS NOT NULL AND total_centavos >= 0))
);
CREATE TABLE conciliacao006_d8_revisao (
 documento_a text NOT NULL REFERENCES conciliacao006_documentos(sha256),
 documento_b text NOT NULL REFERENCES conciliacao006_documentos(sha256),
 motivo text NOT NULL CHECK (motivo IN ('REVIEW_REQUIRED','EQUIVALENT_SHARED_FIELDS_REVIEW','DIVERGENT_REVIEW')),
 criado_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(documento_a,documento_b),
 CHECK(documento_a < documento_b)
);
