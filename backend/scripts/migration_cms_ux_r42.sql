-- SINPRF-CMS-UX-001 R4.2: Histórico editorial aditivo e append-only.
-- Executar SOMENTE em banco PostgreSQL autorizado (ensaio prévio em PG 17 descartável).
-- Aditivo, transacional e compatível com a API anterior e retorno de API/site:
--   - Não altera nem apaga linhas de noticias ou informes.
--   - Não altera índices R3 (ux_noticias_r3_publicada_atual, ux_informes_r3_publicada_atual),
--     referências públicas, mídias ou estados editoriais.
--   - Dependência de FK: ON DELETE CASCADE preserva integralmente a política existente
--     de exclusão de rascunhos (DELETE em noticias/informes quando status='RASCUNHO' e
--     status_editorial='ATUAL'); exclusão direta de revisões enquanto o conteúdo pai
--     existir é bloqueada por trigger append-only.
--   - Autoria: editor_ref é opcional e gravado apenas quando a transação define
--     set_config('app.editorial_actor_id', <id>, true); nunca copia autor_id original
--     nem armazena nome/e-mail/CPF ou nova identidade pessoal.
--   - Baseline inicial é explicitamente marcada como origem='BASELINE' com editor_ref=NULL.
--   - Reversão segura: API/site anteriores ignoram as novas tabelas; triggers impedem apenas
--     no-op e gravam snapshot de 4 campos editoriais (título, subtítulo, texto e data).

BEGIN;
SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
  IF current_schema() <> 'public' THEN
    RAISE EXCEPTION 'Unexpected schema: %', current_schema();
  END IF;
END $$;

LOCK TABLE noticias, informes IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS noticias_revisoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  noticia_id UUID NOT NULL REFERENCES noticias(id) ON DELETE CASCADE,
  revisao_numero INTEGER NOT NULL CHECK (revisao_numero >= 1),
  origem TEXT NOT NULL CHECK (origem IN ('BASELINE', 'CRIACAO', 'ATUALIZACAO')),
  titulo TEXT,
  subtitulo TEXT,
  conteudo TEXT,
  data_noticia TEXT,
  editor_ref TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_noticias_revisoes_num UNIQUE (noticia_id, revisao_numero)
);

CREATE INDEX IF NOT EXISTS idx_noticias_revisoes_ordem
  ON noticias_revisoes (noticia_id, revisao_numero DESC, id DESC);

CREATE TABLE IF NOT EXISTS informes_revisoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  informe_id UUID NOT NULL REFERENCES informes(id) ON DELETE CASCADE,
  revisao_numero INTEGER NOT NULL CHECK (revisao_numero >= 1),
  origem TEXT NOT NULL CHECK (origem IN ('BASELINE', 'CRIACAO', 'ATUALIZACAO')),
  titulo TEXT,
  subtitulo TEXT,
  conteudo TEXT,
  data_informe TEXT,
  editor_ref TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_informes_revisoes_num UNIQUE (informe_id, revisao_numero)
);

CREATE INDEX IF NOT EXISTS idx_informes_revisoes_ordem
  ON informes_revisoes (informe_id, revisao_numero DESC, id DESC);

CREATE OR REPLACE FUNCTION fn_editorial_revisao_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Revisões editoriais são imutáveis (append-only).';
  END IF;

  IF TG_OP = 'DELETE' THEN
    -- OLD has a different record type for each table: branch BEFORE accessing its fields.
    IF TG_TABLE_NAME = 'noticias_revisoes' THEN
      IF EXISTS (SELECT 1 FROM noticias WHERE id = OLD.noticia_id) THEN
        RAISE EXCEPTION 'Revisões editoriais não podem ser excluídas diretamente.';
      END IF;
    ELSIF TG_TABLE_NAME = 'informes_revisoes' THEN
      IF EXISTS (SELECT 1 FROM informes WHERE id = OLD.informe_id) THEN
        RAISE EXCEPTION 'Revisões editoriais não podem ser excluídas diretamente.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Tabela de revisões editorial inesperada: %', TG_TABLE_NAME;
    END IF;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_noticias_revisoes_append_only ON noticias_revisoes;
CREATE TRIGGER trg_noticias_revisoes_append_only
  BEFORE UPDATE OR DELETE ON noticias_revisoes
  FOR EACH ROW
  EXECUTE FUNCTION fn_editorial_revisao_append_only();

DROP TRIGGER IF EXISTS trg_informes_revisoes_append_only ON informes_revisoes;
CREATE TRIGGER trg_informes_revisoes_append_only
  BEFORE UPDATE OR DELETE ON informes_revisoes
  FOR EACH ROW
  EXECUTE FUNCTION fn_editorial_revisao_append_only();

CREATE OR REPLACE FUNCTION fn_noticias_revisao_capture()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_next_rev INTEGER;
  v_editor_ref TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.titulo IS NOT DISTINCT FROM NEW.titulo
       AND OLD.subtitulo IS NOT DISTINCT FROM NEW.subtitulo
       AND OLD.conteudo IS NOT DISTINCT FROM NEW.conteudo
       AND OLD.data_noticia IS NOT DISTINCT FROM NEW.data_noticia THEN
      RETURN NEW;
    END IF;
  END IF;

  v_editor_ref := left(NULLIF(btrim(COALESCE(current_setting('app.editorial_actor_id', true), '')), ''), 128);

  -- A linha pai em noticias já está travada por esta transação (serialização por noticia_id).
  SELECT COALESCE(MAX(revisao_numero), 0) + 1
    INTO v_next_rev
    FROM noticias_revisoes
   WHERE noticia_id = NEW.id;

  INSERT INTO noticias_revisoes (
    noticia_id,
    revisao_numero,
    origem,
    titulo,
    subtitulo,
    conteudo,
    data_noticia,
    editor_ref
  ) VALUES (
    NEW.id,
    v_next_rev,
    CASE WHEN TG_OP = 'INSERT' THEN 'CRIACAO' ELSE 'ATUALIZACAO' END,
    NEW.titulo,
    NEW.subtitulo,
    NEW.conteudo,
    to_jsonb(NEW.data_noticia) #>> '{}',
    v_editor_ref
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_informes_revisao_capture()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_next_rev INTEGER;
  v_editor_ref TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.titulo IS NOT DISTINCT FROM NEW.titulo
       AND OLD.subtitulo IS NOT DISTINCT FROM NEW.subtitulo
       AND OLD.conteudo IS NOT DISTINCT FROM NEW.conteudo
       AND OLD.data_informe IS NOT DISTINCT FROM NEW.data_informe THEN
      RETURN NEW;
    END IF;
  END IF;

  v_editor_ref := left(NULLIF(btrim(COALESCE(current_setting('app.editorial_actor_id', true), '')), ''), 128);

  -- A linha pai em informes já está travada por esta transação (serialização por informe_id).
  SELECT COALESCE(MAX(revisao_numero), 0) + 1
    INTO v_next_rev
    FROM informes_revisoes
   WHERE informe_id = NEW.id;

  INSERT INTO informes_revisoes (
    informe_id,
    revisao_numero,
    origem,
    titulo,
    subtitulo,
    conteudo,
    data_informe,
    editor_ref
  ) VALUES (
    NEW.id,
    v_next_rev,
    CASE WHEN TG_OP = 'INSERT' THEN 'CRIACAO' ELSE 'ATUALIZACAO' END,
    NEW.titulo,
    NEW.subtitulo,
    NEW.conteudo,
    to_jsonb(NEW.data_informe) #>> '{}',
    v_editor_ref
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_noticias_revisao_insert ON noticias;
CREATE TRIGGER trg_noticias_revisao_insert
  AFTER INSERT ON noticias
  FOR EACH ROW
  EXECUTE FUNCTION fn_noticias_revisao_capture();

DROP TRIGGER IF EXISTS trg_noticias_revisao_update ON noticias;
CREATE TRIGGER trg_noticias_revisao_update
  AFTER UPDATE OF titulo, subtitulo, conteudo, data_noticia ON noticias
  FOR EACH ROW
  EXECUTE FUNCTION fn_noticias_revisao_capture();

DROP TRIGGER IF EXISTS trg_informes_revisao_insert ON informes;
CREATE TRIGGER trg_informes_revisao_insert
  AFTER INSERT ON informes
  FOR EACH ROW
  EXECUTE FUNCTION fn_informes_revisao_capture();

DROP TRIGGER IF EXISTS trg_informes_revisao_update ON informes;
CREATE TRIGGER trg_informes_revisao_update
  AFTER UPDATE OF titulo, subtitulo, conteudo, data_informe ON informes
  FOR EACH ROW
  EXECUTE FUNCTION fn_informes_revisao_capture();

-- Baseline idempotente: apenas estado atual no momento da migração, sem autoria inventada.
INSERT INTO noticias_revisoes (
  noticia_id,
  revisao_numero,
  origem,
  titulo,
  subtitulo,
  conteudo,
  data_noticia,
  editor_ref
)
SELECT
  n.id,
  1,
  'BASELINE',
  n.titulo,
  n.subtitulo,
  n.conteudo,
  to_jsonb(n.data_noticia) #>> '{}',
  NULL
FROM noticias n
WHERE NOT EXISTS (
  SELECT 1 FROM noticias_revisoes r WHERE r.noticia_id = n.id
);

INSERT INTO informes_revisoes (
  informe_id,
  revisao_numero,
  origem,
  titulo,
  subtitulo,
  conteudo,
  data_informe,
  editor_ref
)
SELECT
  i.id,
  1,
  'BASELINE',
  i.titulo,
  i.subtitulo,
  i.conteudo,
  to_jsonb(i.data_informe) #>> '{}',
  NULL
FROM informes i
WHERE NOT EXISTS (
  SELECT 1 FROM informes_revisoes r WHERE r.informe_id = i.id
);

COMMIT;
