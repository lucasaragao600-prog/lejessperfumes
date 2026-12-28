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
           'venda', CASE WHEN v_fin THEN coalesce(sum(f.qtd * pf.preco_venda), 0) END)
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