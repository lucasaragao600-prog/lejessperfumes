ALTER TABLE public.perfumes ADD COLUMN IF NOT EXISTS reativado_em timestamptz;
COMMENT ON COLUMN public.perfumes.reativado_em IS 'Data da última reativação; reinicia a contagem da inativação automática por falta de estoque';

CREATE OR REPLACE FUNCTION public.fn__inativacao_cfg()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT jsonb_build_object(
    'ativo', coalesce((c.valor->>'ativo')::boolean, true),
    'dias', least(3650, greatest(30, coalesce((c.valor->>'dias')::int, 180))))
  FROM (SELECT 1) x LEFT JOIN public.configuracoes c ON c.chave = 'inativacao_automatica';
$fn$;

CREATE OR REPLACE FUNCTION public.fn__produtos_ociosos(p_dias integer)
 RETURNS TABLE(produto_id uuid, nome text, sem_estoque_desde timestamptz)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT pf.id, pf.nome, r.ref
  FROM public.perfumes pf
  CROSS JOIN LATERAL (
    SELECT greatest(
      pf.created_at,
      coalesce(pf.reativado_em, pf.created_at),
      coalesce((SELECT max(greatest(e.updated_at, coalesce(e.data_ultima_entrada, e.updated_at), coalesce(e.data_ultima_saida, e.updated_at)))
                FROM public.estoque_unidades e WHERE e.produto_id = pf.id), pf.created_at),
      coalesce((SELECT max(m.created_at) FROM public.movimentacoes m WHERE m.perfume_id = pf.id), pf.created_at)
    ) AS ref
  ) r
  WHERE pf.ativo
    AND coalesce((SELECT sum(e.quantidade) FROM public.estoque_unidades e WHERE e.produto_id = pf.id), 0) <= 0
    AND coalesce((SELECT sum(t.quantidade) FROM public.testers t WHERE t.perfume_id = pf.id), 0) <= 0
    AND r.ref < now() - make_interval(days => greatest(coalesce(p_dias, 180), 0));
$fn$;

CREATE OR REPLACE FUNCTION public.fn__inativar_ociosos()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE
  v_cfg jsonb := public.fn__inativacao_cfg();
  v_dias integer := (v_cfg->>'dias')::int;
  v_n integer := 0;
  v_nome text;
  r record;
BEGIN
  IF NOT (v_cfg->>'ativo')::boolean THEN RETURN 0; END IF;
  SELECT p.nome INTO v_nome FROM public.profiles p WHERE p.user_id = auth.uid();
  FOR r IN SELECT o.produto_id, o.nome, o.sem_estoque_desde FROM public.fn__produtos_ociosos(v_dias) o LOOP
    PERFORM 1 FROM public.perfumes pf WHERE pf.id = r.produto_id AND pf.ativo FOR UPDATE;
    IF NOT FOUND THEN CONTINUE; END IF;
    IF coalesce((SELECT sum(e.quantidade) FROM public.estoque_unidades e WHERE e.produto_id = r.produto_id), 0) > 0 THEN CONTINUE; END IF;
    UPDATE public.perfumes
       SET ativo = false, inativado_em = now(), inativado_por = auth.uid(),
           inativado_motivo = format('Automático: sem estoque há mais de %s dias', v_dias)
     WHERE id = r.produto_id;
    INSERT INTO public.audit_logs (usuario_id, usuario_nome, acao, entidade, entidade_id, dados_anteriores, dados_novos, ip)
    VALUES (auth.uid(), coalesce(v_nome, 'Sistema (automático)'), 'PRODUTO_INATIVADO_AUTOMATICO', 'perfumes', r.produto_id,
            jsonb_build_object('ativo', true, 'nome', r.nome),
            jsonb_build_object('ativo', false, 'dias', v_dias, 'sem_estoque_desde', r.sem_estoque_desde), '');
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END $fn$;

CREATE OR REPLACE FUNCTION public.fn_inativacao_status()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE v_cfg jsonb := public.fn__inativacao_cfg();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  IF NOT public.has_role(auth.uid(), 'master') THEN RAISE EXCEPTION 'Apenas master pode consultar a inativação automática'; END IF;
  RETURN v_cfg || jsonb_build_object(
    'sem_estoque', (SELECT count(*) FROM public.fn__produtos_ociosos(0)),
    'prontos', (SELECT count(*) FROM public.fn__produtos_ociosos((v_cfg->>'dias')::int)));
END $fn$;

CREATE OR REPLACE FUNCTION public.fn_inativacao_config_salvar(p_ativo boolean, p_dias integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE v_antes jsonb := public.fn__inativacao_cfg(); v_novo jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  IF NOT public.has_role(auth.uid(), 'master') THEN RAISE EXCEPTION 'Apenas master pode alterar a inativação automática'; END IF;
  IF p_ativo IS NULL OR p_dias IS NULL OR p_dias < 30 OR p_dias > 3650 THEN
    RAISE EXCEPTION 'Informe um prazo entre 30 e 3650 dias';
  END IF;
  v_novo := jsonb_build_object('ativo', p_ativo, 'dias', p_dias);
  INSERT INTO public.configuracoes (chave, valor) VALUES ('inativacao_automatica', v_novo)
  ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor;
  PERFORM public.fn_audit('INATIVACAO_AUTOMATICA_CONFIG', 'configuracoes', NULL, NULL, v_antes, v_novo);
  RETURN public.fn_inativacao_status();
END $fn$;

CREATE OR REPLACE FUNCTION public.fn_inativacao_executar()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  IF NOT public.has_role(auth.uid(), 'master') THEN RAISE EXCEPTION 'Apenas master pode inativar produtos'; END IF;
  RETURN public.fn__inativar_ociosos();
END $fn$;

CREATE OR REPLACE FUNCTION public.fn_produto_definir_ativo(p_produto_id uuid, p_ativo boolean, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_nome text; v_atual boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  IF NOT public.has_role(auth.uid(), 'master') THEN RAISE EXCEPTION 'Apenas master pode inativar ou reativar produtos'; END IF;
  SELECT nome, ativo INTO v_nome, v_atual FROM perfumes WHERE id = p_produto_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
  IF v_atual = p_ativo THEN RETURN; END IF;
  UPDATE perfumes SET ativo = p_ativo,
    inativado_em = CASE WHEN p_ativo THEN NULL ELSE now() END,
    inativado_por = CASE WHEN p_ativo THEN NULL ELSE auth.uid() END,
    inativado_motivo = CASE WHEN p_ativo THEN NULL ELSE nullif(trim(coalesce(p_motivo,'')),'') END,
    reativado_em = CASE WHEN p_ativo THEN now() ELSE reativado_em END
  WHERE id = p_produto_id;
  PERFORM public.fn_audit(CASE WHEN p_ativo THEN 'PRODUTO_REATIVADO' ELSE 'PRODUTO_INATIVADO' END, 'perfumes', p_produto_id, NULL,
          jsonb_build_object('ativo', v_atual, 'nome', v_nome), jsonb_build_object('ativo', p_ativo, 'motivo', p_motivo));
END $function$;

REVOKE ALL ON FUNCTION public.fn__inativacao_cfg() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn__produtos_ociosos(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn__inativar_ociosos() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_inativacao_status() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_inativacao_config_salvar(boolean, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_inativacao_executar() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_inativacao_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_inativacao_config_salvar(boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_inativacao_executar() TO authenticated;