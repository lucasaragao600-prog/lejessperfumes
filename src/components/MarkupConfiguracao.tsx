import { useEffect, useState } from "react";
import { Calculator, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useMarkupConfig, useSalvarMarkupConfig, MARKUP_PADRAO, type MarkupConfig } from "@/hooks/useMarkupConfig";

const campo = "input-premium px-3 py-2 text-xs w-full";
type NumKey = Exclude<keyof MarkupConfig, "ajustePsicologico">;
const CAMPOS: [NumKey, string][] = [
  ["impostos", "Impostos (%)"], ["taxaCartao", "Taxa do cartão (%)"], ["margemLiquida", "Margem líquida (%)"],
  ["rateioOperacional", "Rateio operacional (R$)"], ["frete", "Frete por unidade (R$)"], ["embalagem", "Embalagem por unidade (R$)"],
  ["centavosFinal", "Centavos finais"], ["digitoFinal", "Dígito final (0-9)"],
];

export default function MarkupConfiguracao() {
  const { data } = useMarkupConfig();
  const salvar = useSalvarMarkupConfig();
  const [c, setC] = useState<Record<string, string | boolean> | null>(null);
  useEffect(() => {
    if (data) setC(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === "boolean" ? v : String(v)])));
  }, [data]);
  if (!c) return null;

  const onSalvar = () => {
    const out = { ...MARKUP_PADRAO, ajustePsicologico: !!c.ajustePsicologico } as MarkupConfig;
    for (const [k] of CAMPOS) out[k] = parseFloat(String(c[k]).replace(",", ".")) || 0;
    if (out.impostos + out.taxaCartao + out.margemLiquida >= 100) {
      toast.error("Impostos + taxa do cartão + margem precisam somar menos de 100%."); return;
    }
    salvar.mutate(out, { onSuccess: () => toast.success("Padrões da calculadora salvos"), onError: () => toast.error("Não foi possível salvar") });
  };

  return (
    <section className="card-premium p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><Calculator size={14} className="text-gold" /> Calculadora de Markup</h2>
        <p className="text-[10px] text-muted-foreground mt-0.5">Valores que a calculadora já traz preenchidos ao cadastrar ou editar um produto.</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {CAMPOS.map(([k, label]) => (
          <label key={k} className="text-[10px] text-muted-foreground space-y-1">{label}
            <input type="number" step="0.01" value={c[k] as string} onWheel={(e) => e.currentTarget.blur()}
              onChange={(e) => setC({ ...c, [k]: e.target.value })} className={campo} />
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2 text-xs cursor-pointer">
        <input type="checkbox" checked={!!c.ajustePsicologico} onChange={(e) => setC({ ...c, ajustePsicologico: e.target.checked })} className="accent-[hsl(var(--gold))]" />
        <span className="text-foreground">Ajuste psicológico ligado por padrão</span>
      </label>
      <button onClick={onSalvar} disabled={salvar.isPending}
        className="px-4 py-2 rounded-lg text-xs font-semibold text-primary-foreground flex items-center gap-1.5"
        style={{ background: "var(--gradient-gold)" }}>
        {salvar.isPending && <Loader2 size={12} className="animate-spin" />} Salvar padrões
      </button>
    </section>
  );
}
