ALTER TABLE public.usuario_financeiro ADD COLUMN IF NOT EXISTS gerencia boolean NOT NULL DEFAULT false;
UPDATE public.usuario_financeiro f SET gerencia = true
  FROM auth.users u WHERE u.id = f.user_id AND lower(u.email) = 'lucasaragao600@gmail.com';
COMMENT ON COLUMN public.usuario_financeiro.gerencia IS 'Pode mostrar/esconder investimento e lucro dos usuários com pode_alternar = true.';
COMMENT ON COLUMN public.usuario_financeiro.pode_alternar IS 'A visibilidade deste usuário pode ser alterada por quem tem gerencia = true.';

CREATE OR REPLACE FUNCTION public.fn_financeiro_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ger boolean;
BEGIN
  SELECT f.gerencia INTO v_ger FROM public.usuario_financeiro f WHERE f.user_id = auth.uid();
  v_ger := coalesce(v_ger, false) AND public.fn__ver_custos();
  RETURN jsonb_build_object(
    'visivel', public.fn__ver_financeiro(),
    'gerencia', v_ger,
    'usuarios', CASE WHEN v_ger THEN coalesce((
        SELECT jsonb_agg(jsonb_build_object('user_id', f.user_id, 'nome', coalesce(nullif(trim(p.nome),''), 'Usuário'),
                 'visivel', f.visivel, 'eu', f.user_id = auth.uid()) ORDER BY (f.user_id = auth.uid()) DESC, p.nome)
        FROM public.usuario_financeiro f LEFT JOIN public.profiles p ON p.user_id = f.user_id
        WHERE f.pode_alternar), '[]'::jsonb) ELSE '[]'::jsonb END);
END $$;
REVOKE ALL ON FUNCTION public.fn_financeiro_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_financeiro_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_financeiro_definir(p_user_id uuid, p_visivel boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old boolean; v_pode boolean;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS NULL OR p_visivel IS NULL THEN RAISE EXCEPTION 'Operação não permitida.'; END IF;
  IF NOT public.fn__ver_custos() OR NOT EXISTS (
       SELECT 1 FROM public.usuario_financeiro WHERE user_id = auth.uid() AND gerencia) THEN
    RAISE EXCEPTION 'Você não tem permissão para mostrar ou esconder os valores de investimento.';
  END IF;
  SELECT visivel, pode_alternar INTO v_old, v_pode FROM public.usuario_financeiro WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR NOT v_pode THEN RAISE EXCEPTION 'A visibilidade deste usuário não pode ser alterada.'; END IF;
  IF v_old IS DISTINCT FROM p_visivel THEN
    UPDATE public.usuario_financeiro SET visivel = p_visivel, updated_at = now() WHERE user_id = p_user_id;
    PERFORM public.fn_audit('FINANCEIRO_VISIBILIDADE','usuario',p_user_id,NULL,
      jsonb_build_object('visivel',v_old), jsonb_build_object('visivel',p_visivel));
  END IF;
  RETURN jsonb_build_object('ok',true,'visivel',p_visivel);
END $$;
REVOKE ALL ON FUNCTION public.fn_financeiro_definir(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_financeiro_definir(uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_financeiro_alternar(boolean) FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.fn_financeiro_alternar(boolean) IS 'DEPRECATED: substituída por fn_financeiro_definir (controle central).';