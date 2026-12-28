import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/AuthContext";

export interface UsuarioFinanceiro { user_id: string; nome: string; visivel: boolean; eu: boolean }
export interface StatusFinanceiro { visivel: boolean; gerencia: boolean; usuarios: UsuarioFinanceiro[] }

/** Normaliza a resposta do servidor; qualquer coisa ausente vira "escondido". */
export function lerStatusFinanceiro(d: unknown): StatusFinanceiro {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  return {
    visivel: o.visivel === true,
    gerencia: o.gerencia === true,
    usuarios: Array.isArray(o.usuarios) ? (o.usuarios as UsuarioFinanceiro[]) : [],
  };
}

/**
 * Quem vê os totais de investimento (custo do estoque) e lucro potencial.
 * A decisão é do servidor (fn_financeiro_status); enquanto carrega, fica escondido.
 */
export function useFinanceiro() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["financeiro_status", user?.id],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fn_financeiro_status" as never);
      if (error) throw error;
      return lerStatusFinanceiro(data);
    },
  });
  return q.data ?? lerStatusFinanceiro(null);
}

export function useDefinirFinanceiro() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { userId: string; visivel: boolean }) => {
      const { error } = await supabase.rpc("fn_financeiro_definir" as never, { p_user_id: p.userId, p_visivel: p.visivel } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["financeiro_status"] });
      qc.invalidateQueries({ queryKey: ["estoque_resumo"] });
    },
  });
}
