CREATE TABLE IF NOT EXISTS public.usuario_financeiro (
  user_id uuid PRIMARY KEY,
  visivel boolean NOT NULL DEFAULT false,
  pode_alternar boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.usuario_financeiro FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.usuario_financeiro TO service_role;
ALTER TABLE public.usuario_financeiro ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.usuario_financeiro IS 'Quem vê investimento/lucro. Sem acesso pela API: leitura por fn_financeiro_status, escrita por fn_financeiro_alternar.';

INSERT INTO public.usuario_financeiro (user_id, visivel, pode_alternar)
SELECT u.id, lower(u.email) IN ('kennedyyoliver@gmail.com','lucasaragao600@gmail.com'),
       lower(u.email) IN ('lucasaragao600@gmail.com','novedois@gmail.com')
FROM auth.users u
WHERE lower(u.email) IN ('kennedyyoliver@gmail.com','lucasaragao600@gmail.com','novedois@gmail.com')
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn__ver_financeiro()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.fn__ver_custos()
     AND EXISTS (SELECT 1 FROM public.usuario_financeiro f WHERE f.user_id = auth.uid() AND f.visivel)
$$;
REVOKE ALL ON FUNCTION public.fn__ver_financeiro() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn__ver_financeiro() TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_financeiro_status()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'visivel', public.fn__ver_financeiro(),
    'pode_alternar', public.fn__ver_custos() AND coalesce(
      (SELECT f.pode_alternar FROM public.usuario_financeiro f WHERE f.user_id = auth.uid()), false))
$$;
REVOKE ALL ON FUNCTION public.fn_financeiro_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_financeiro_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_financeiro_alternar(p_visivel boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old boolean; v_pode boolean;
BEGIN
  IF auth.uid() IS NULL OR p_visivel IS NULL THEN RAISE EXCEPTION 'Operação não permitida.'; END IF;
  SELECT visivel, pode_alternar INTO v_old, v_pode FROM public.usuario_financeiro WHERE user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR NOT v_pode OR NOT public.fn__ver_custos() THEN
    RAISE EXCEPTION 'Você não tem permissão para mostrar ou esconder os valores de investimento.';
  END IF;
  IF v_old IS DISTINCT FROM p_visivel THEN
    UPDATE public.usuario_financeiro SET visivel = p_visivel, updated_at = now() WHERE user_id = auth.uid();
    PERFORM public.fn_audit('FINANCEIRO_VISIBILIDADE','usuario',auth.uid(),NULL,
      jsonb_build_object('visivel',v_old), jsonb_build_object('visivel',p_visivel));
  END IF;
  RETURN jsonb_build_object('ok',true,'visivel',p_visivel);
END $$;
REVOKE ALL ON FUNCTION public.fn_financeiro_alternar(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_financeiro_alternar(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_estoque_resumo(p_filtros jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_vc boolean := public.fn__ver_custos();
  v_fin boolean := public.fn__ver_financeiro();
  v_f jsonb := CASE WHEN public.fn__ver_custos() THEN coalesce(p_filtros,'{}'::jsonb) ELSE coalesce(p_filtros,'{}'::jsonb) - 'custo_min' - 'custo_max' END;
  r jsonb; v_por jsonb; v_alertas bigint; v_sem_bc bigint; v_sem_t bigint;
BEGIN
  SELECT jsonb_build_object(
           'total', count(*),
           'unidades', coalesce(sum(f.qtd), 0),
           'custo', CASE WHEN v_vc AND v_fin THEN coalesce(sum(f.qtd * pf.custo), 0) END,
           'venda', coalesce(sum(f.qtd * pf.preco_venda), 0))
  INTO r
  FROM fn__estoque_filtrado(v_f) f JOIN perfumes pf ON pf.id = f.produto_id;

  SELECT coalesce(jsonb_object_agg(k, s), '{}'::jsonb) INTO v_por FROM (
    SELECT e.key AS k, sum(e.value::numeric) AS s
    FROM fn__estoque_filtrado(v_f) f, jsonb_each_text(f.estoques) e
    GROUP BY e.key
  ) z;

  SELECT count(*) INTO v_alertas FROM fn__estoque_filtrado(jsonb_build_object('unidade', v_f->>'unidade', 'alertas', true));
  SELECT count(*) INTO v_sem_bc FROM fn__estoque_filtrado(jsonb_build_object('especial', 'sem_barcode'));
  SELECT count(*) INTO v_sem_t FROM fn__estoque_filtrado(jsonb_build_object('especial', 'sem_tester'));

  RETURN r || jsonb_build_object('por_unidade', v_por, 'alertas', v_alertas, 'sem_barcode', v_sem_bc, 'sem_tester', v_sem_t);
END;
$function$;