import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const DIAS_MIN = 30;
export const DIAS_MAX = 3650;
export const DIAS_PADRAO = 180;

export interface InativacaoStatus {
  ativo: boolean;
  dias: number;
  /** Produtos ativos sem nenhuma unidade em estoque hoje. */
  semEstoque: number;
  /** Desses, quantos já passaram do prazo. */
  prontos: number;
}

/** Prazo válido em dias inteiros (30 a 3650); qualquer outra coisa é recusada. */
export function validarDias(v: string | number): number | null {
  const s = String(v).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= DIAS_MIN && n <= DIAS_MAX ? n : null;
}

export function lerStatusInativacao(d: unknown): InativacaoStatus {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  return {
    ativo: o.ativo !== false,
    dias: validarDias(o.dias as number) ?? DIAS_PADRAO,
    semEstoque: Number(o.sem_estoque || 0),
    prontos: Number(o.prontos || 0),
  };
}

const CHAVE = ["inativacao_automatica"];

export function useInativacaoStatus(enabled = true) {
  return useQuery({
    queryKey: CHAVE,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fn_inativacao_status" as never);
      if (error) throw error;
      return lerStatusInativacao(data);
    },
  });
}

export function useSalvarInativacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: { ativo: boolean; dias: number }) => {
      const { data, error } = await supabase.rpc("fn_inativacao_config_salvar" as never, { p_ativo: c.ativo, p_dias: c.dias } as never);
      if (error) throw error;
      return lerStatusInativacao(data);
    },
    onSuccess: (s) => qc.setQueryData(CHAVE, s),
  });
}

export function useExecutarInativacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("fn_inativacao_executar" as never);
      if (error) throw error;
      return Number(data || 0);
    },
    // Produtos saem do Estoque, do PDV e dos totais: recarrega tudo que depende deles.
    onSuccess: () => qc.invalidateQueries(),
  });
}
