-- Run only AFTER the safe R3 API has replaced the legacy rotation.
-- No row is changed. Fail closed for unknown unique indexes on editorial state.
BEGIN;
SET LOCAL lock_timeout = '3s';
LOCK TABLE noticias, informes IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE idx record;
BEGIN
  IF current_schema() <> 'public' THEN RAISE EXCEPTION 'Unexpected schema'; END IF;
  FOR idx IN
    SELECT schemaname, tablename, indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = current_schema()
      AND tablename IN ('noticias','informes')
      AND indexdef LIKE 'CREATE UNIQUE INDEX%'
      AND indexdef ILIKE '%status_editorial%'
  LOOP
    IF idx.indexname NOT IN ('ux_informes_single_atual','ux_noticias_single_atual',
         'ux_noticias_publica_atual','ux_noticias_interna_atual',
         'ux_noticias_r3_publicada_atual','ux_informes_r3_publicada_atual') THEN
      RAISE EXCEPTION 'Unknown editorial index: %', idx.indexname;
    END IF;
    IF idx.indexname NOT IN ('ux_noticias_r3_publicada_atual','ux_informes_r3_publicada_atual') THEN
      EXECUTE format('DROP INDEX %I.%I', idx.schemaname, idx.indexname);
    END IF;
  END LOOP;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS ux_noticias_r3_publicada_atual
ON noticias ((1)) WHERE status_editorial = 'ATUAL' AND status = 'PUBLICADA';
CREATE UNIQUE INDEX IF NOT EXISTS ux_informes_r3_publicada_atual
ON informes ((1)) WHERE status_editorial = 'ATUAL' AND status = 'PUBLICADA';
COMMIT;
