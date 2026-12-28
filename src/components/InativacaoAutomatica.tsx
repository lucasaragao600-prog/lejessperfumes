import { useEffect, useState } from "react";
import { Archive, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  useInativacaoStatus, useSalvarInativacao, useExecutarInativacao, validarDias, DIAS_MIN, DIAS_MAX,
} from "@/hooks/useInativacaoAuto";

export default function InativacaoAutomatica() {
  const { data, isLoading, isError } = useInativacaoStatus();
  const salvar = useSalvarInativacao();
  const executar = useExecutarInativacao();
  const [ativo, setAtivo] = useState(true);
  const [dias, setDias] = useState("");
  useEffect(() => {
    if (data) { setAtivo(data.ativo); setDias(String(data.dias)); }
  }, [data]);

  const onSalvar = () => {
    const n = validarDias(dias);
    if (n === null) { toast.error(`Informe um prazo entre ${DIAS_MIN} e ${DIAS_MAX} dias.`); return; }
    salvar.mutate({ ativo, dias: n }, {
      onSuccess: () => toast.success("Regra de inativação salva"),
      onError: (e) => toast.error(e instanceof Error && e.message ? e.message : "Não foi possível salvar"),
    });
  };

  const onExecutar = () => {
    if (!data || !window.confirm(`Inativar agora ${data.prontos} produto(s) sem estoque há mais de ${data.dias} dias?\n\nEles saem do Estoque e das vendas, o histórico é mantido e você pode reativar em "Inativos".`)) return;
    executar.mutate(undefined, {
      onSuccess: (n) => toast.success(n === 1 ? "1 produto inativado" : `${n} produtos inativados`),
      onError: () => toast.error("Não foi possível inativar os produtos"),
    });
  };

  return (
    <section className="card-premium p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><Archive size={14} className="text-gold" /> Inativação automática de produtos</h2>
        <p className="text-[10px] text-muted-foreground mt-0.5">
          Produto sem nenhuma unidade em estoque (nem tester) por mais tempo que o prazo é inativado sozinho, uma vez por dia. O histórico é mantido e ele pode ser reativado em "Inativos" no Estoque.
        </p>
      </div>

      {isLoading && <div className="h-16 rounded-lg bg-muted animate-pulse" />}
      {isError && <p className="text-xs text-destructive">Não foi possível carregar a regra de inativação.</p>}

      {data && (
        <>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="accent-[hsl(var(--gold))]" />
            <span className="text-foreground">Inativar automaticamente produtos sem estoque</span>
          </label>
          <label className="block text-[10px] text-muted-foreground space-y-1 max-w-[220px]">Prazo sem estoque (dias)
            <input type="number" inputMode="numeric" min={DIAS_MIN} max={DIAS_MAX} step={1} value={dias} disabled={!ativo}
              onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setDias(e.target.value)}
              className="input-premium px-3 py-2 text-xs w-full disabled:opacity-50" />
          </label>
          <p className="text-[11px] text-muted-foreground">
            Hoje há <span className="text-foreground font-semibold">{data.semEstoque}</span> produto(s) ativo(s) sem estoque;{" "}
            <span className="text-foreground font-semibold">{data.prontos}</span> já passaram de {data.dias} dias.
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={onSalvar} disabled={salvar.isPending}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-primary-foreground flex items-center gap-1.5"
              style={{ background: "var(--gradient-gold)" }}>
              {salvar.isPending && <Loader2 size={12} className="animate-spin" />} Salvar regra
            </button>
            {data.ativo && data.prontos > 0 && (
              <button onClick={onExecutar} disabled={executar.isPending} className="btn-secondary px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5">
                {executar.isPending && <Loader2 size={12} className="animate-spin" />} Inativar agora
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
