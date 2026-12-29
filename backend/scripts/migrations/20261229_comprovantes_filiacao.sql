BEGIN;
CREATE TABLE IF NOT EXISTS comprovantes_filiacao (
  codigo_hash char(64) PRIMARY KEY,
  filiado_id integer NOT NULL REFERENCES filiados(id) ON DELETE CASCADE,
  emitido_em timestamptz NOT NULL,
  expira_em timestamptz NOT NULL,
  revogado_em timestamptz,
  CHECK (expira_em > emitido_em)
);
CREATE INDEX IF NOT EXISTS comprovantes_filiacao_filiado_idx
  ON comprovantes_filiacao(filiado_id) WHERE revogado_em IS NULL;

-- Revogação definitiva, inclusive em caso de refiliação posterior.
CREATE OR REPLACE FUNCTION revogar_comprovantes_filiacao() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.situacao_sindical IS DISTINCT FROM 'FILIADO_SINPRF_ES'
     OR NEW.arquivado_em IS NOT NULL THEN
    UPDATE comprovantes_filiacao SET revogado_em = CURRENT_TIMESTAMP
      WHERE filiado_id = NEW.id AND revogado_em IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comprovantes_filiacao_revogar ON filiados;
CREATE TRIGGER comprovantes_filiacao_revogar
AFTER UPDATE OF situacao_sindical, arquivado_em ON filiados
FOR EACH ROW EXECUTE FUNCTION revogar_comprovantes_filiacao();
COMMIT;
