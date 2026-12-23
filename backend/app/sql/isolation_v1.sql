-- Cada clínica só enxerga o que é dela, mesmo se uma consulta esquecer o filtro.
-- Usado pela migração b12230260004 e pelos testes.
-- Não edite depois de publicado: crie isolation_v2.sql e uma migração nova.
--
-- `kinua.clinic` e `kinua.access` valem por transação e são definidos em
-- app/core/isolation.py. Sem eles, nenhuma linha aparece. As regras não valem
-- para o dono das tabelas, que faz migração, carga inicial e backup.

CREATE FUNCTION kinua_policy(tabela text, regra text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tabela);
  EXECUTE format('CREATE POLICY same_clinic ON %I USING (%s)', tabela, regra);
END $$;

DO $$
DECLARE
  -- CASE, e não uma comparação solta: o PostgreSQL já calcula o custo pelo filtro
  -- da consulta. Contar a mesma clínica duas vezes o fazia escolher caminhos lentos.
  clinica text := '
    WHEN clinic_id = (SELECT current_setting(''kinua.clinic'', true)) THEN true
    ELSE false END';
  fila text := 'WHEN (SELECT current_setting(''kinua.access'', true)) = ''worker'' THEN true';
  tabela text;
BEGIN
  PERFORM kinua_policy('patients', 'CASE ' || clinica);
  -- O processador de vídeos escolhe a próxima clínica: ele vê a fila de todas.
  PERFORM kinua_policy('assessments', 'CASE ' || fila || clinica);
  PERFORM kinua_policy('audit_logs', 'CASE ' || fila || clinica);

  -- O resto segue o dono: só aparece se a linha de cima também aparecer.
  FOREACH tabela IN ARRAY ARRAY['assessment_media', 'analyses', 'processing_jobs',
    'reports', 'rom_sessions', 'assessment_protocols'] LOOP
    PERFORM kinua_policy(tabela, format(
      'EXISTS (SELECT 1 FROM assessments a WHERE a.id = %I.assessment_id)', tabela));
  END LOOP;
  FOREACH tabela IN ARRAY ARRAY['pose_frames', 'biomechanical_measurements',
    'rom_measurements', 'attention_findings'] LOOP
    PERFORM kinua_policy(tabela, format(
      'EXISTS (SELECT 1 FROM analyses a WHERE a.id = %I.analysis_id)', tabela));
  END LOOP;
  PERFORM kinua_policy('professional_reviews',
    'EXISTS (SELECT 1 FROM attention_findings f WHERE f.id = finding_id)');
  PERFORM kinua_policy('assessment_step_results',
    'EXISTS (SELECT 1 FROM assessment_protocols p WHERE p.id = assessment_protocol_id)');
END $$;

DROP FUNCTION kinua_policy(text, text);

-- A administração da plataforma lê o próprio registro de ações, nunca o das clínicas.
CREATE POLICY platform_actions ON audit_logs FOR SELECT USING (
  (SELECT current_setting('kinua.access', true)) = 'platform'
  AND action LIKE 'platform.%'
);
