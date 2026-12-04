import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface MarkupConfig {
  impostos: number;
  taxaCartao: number;
  margemLiquida: number;
  rateioOperacional: number;
  frete: number;
  embalagem: number;
  ajustePsicologico: boolean;
  centavosFinal: number;
  digitoFinal: number;
}

export const MARKUP_PADRAO: MarkupConfig = {
  impostos: 30, taxaCartao: 3.5, margemLiquida: 32, rateioOperacional: 20,
  frete: 0, embalagem: 0, ajustePsicologico: true, centavosFinal: 0.9, digitoFinal: 9,
};

export function useMarkupConfig() {
  return useQuery({
    queryKey: ["configuracoes", "markup"],
    queryFn: async (): Promise<MarkupConfig> => {
      const { data } = await supabase.from("configuracoes").select("valor").eq("chave", "markup").maybeSingle();
      return { ...MARKUP_PADRAO, ...((data?.valor as Partial<MarkupConfig>) ?? {}) };
    },
    staleTime: 60_000,
  });
}

export function useSalvarMarkupConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: MarkupConfig) => {
      const { error } = await supabase.from("configuracoes")
        .upsert({ chave: "markup", valor: c as never }, { onConflict: "chave" });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["configuracoes", "markup"] }),
  });
}
