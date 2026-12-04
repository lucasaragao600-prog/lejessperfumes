import { CATEGORIAS_AJUSTE, erroMotivoAjuste, registrarAjusteEstoque } from "@/lib/ajusteEstoque";
import { useState, useMemo, useEffect, useRef } from "react";
import { useMovimentacoesLista } from "@/hooks/useMovimentacoes";
import { Loader2 } from "lucide-react";
import { getHojeManaus } from "@/lib/dateUtils";
import { rotuloDe } from "@/lib/rotuloUnidade";

function formatHoraManaus(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Manaus",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return "";
  }
}
import { ArrowLeftRight, ArrowDown, RefreshCw, FlaskConical, Plus, Search, ArrowUpDown, AlertTriangle, ShieldAlert } from "lucide-react";
import PerfumeSearchSelect from "@/components/PerfumeSearchSelect";
import { formatDate, type Deposito, type Movimentacao } from "@/data/mockData";
import { useApp } from "@/context/AppContext";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useUnidades } from "@/hooks/useUnidades";
import BuscarVendaTroca from "@/components/vendas/BuscarVendaTroca";
import QuarentenaDevolucao from "@/components/vendas/QuarentenaDevolucao";
import { usePermissoesTrocas } from "@/hooks/usePermissoesTrocas";

const tipos = ["Entrada", "Ajuste", "Transferência", "Saída Tester"] as const;

const tipoConfig: Record<string, { icon: any; color: string; bg: string }> = {
  "Entrada": { icon: ArrowDown, color: "text-success", bg: "bg-success/10 border-success/30" },
  "Saída": { icon: ArrowUpDown, color: "text-orange-400", bg: "bg-orange-400/10 border-orange-400/30" },
  "Ajuste": { icon: RefreshCw, color: "text-blue-400", bg: "bg-blue-400/10 border-blue-400/30" },
  "Transferência": { icon: ArrowLeftRight, color: "text-gold", bg: "bg-primary/10 border-gold-muted" },
  "Saída Tester": { icon: FlaskConical, color: "text-purple-400", bg: "bg-purple-400/10 border-purple-400/30" },
  "Transferência Tester": { icon: FlaskConical, color: "text-purple-400", bg: "bg-purple-400/10 border-purple-400/30" },
};
const tipoConfigDefault = { icon: RefreshCw, color: "text-muted-foreground", bg: "bg-muted/10 border-border" };

export default function Movimentacoes() {
  const { nomes: depositos, todosNomes: depositosHistorico, rotulo: rotuloUnidade, isLoading: unidadesLoading } = useUnidades({ contexto: "operacional" });
  const { perfumes, adicionarEstoque, ajustarEstoque, transferirEstoque, registrarSaidaTester, adicionarMovimentacao, concentracoesConfig } = useApp();
  const { profile, role } = useAuth();
  const isMaster = role === "master";
  const userLoja = (!isMaster && profile?.loja) ? profile.loja as Deposito : null;

  const [filtroTipo, setFiltroTipo] = useState<string>("Todos");
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState<"recente" | "antiga">("recente");
  const [showForm, setShowForm] = useState(false);
  const [showTroca, setShowTroca] = useState(false);
  const { podeAlgumaAcao: podeTrocaDevolucao } = usePermissoesTrocas();
  const [showQuarentena, setShowQuarentena] = useState(false);
  const [form, setForm] = useState({
    tipo: "Entrada" as typeof tipos[number],
    perfumeId: "",
    deposito: (userLoja || "") as Deposito | "",
    depositoOrigem: (userLoja || "") as Deposito | "",
    depositoDestino: "" as Deposito | "",
    quantidade: 1,
    observacao: "",
  });
  const [ajusteModal, setAjusteModal] = useState<{
    perfumeNome: string;
    deposito: Deposito;
    atual: number;
    nova: number;
    diferenca: number;
  } | null>(null);
  const [motivoAjuste, setMotivoAjuste] = useState("");
  const [categoriaAjuste, setCategoriaAjuste] = useState("");
  const [salvandoAjuste, setSalvandoAjuste] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (depositos.length === 0) return;
    const unidadeDoUsuario = userLoja && depositos.includes(userLoja) ? userLoja : null;
    const unidadeInicial = (unidadeDoUsuario || depositos[0]) as Deposito;
    setForm((atual) => ({
      ...atual,
      deposito: depositos.includes(atual.deposito) ? atual.deposito : unidadeInicial,
      depositoOrigem: depositos.includes(atual.depositoOrigem) ? atual.depositoOrigem : unidadeInicial,
      depositoDestino: depositos.includes(atual.depositoDestino)
        ? atual.depositoDestino
        : (depositos.find((d) => d !== unidadeInicial) || "") as Deposito | "",
    }));
  }, [depositos, userLoja]);

  const [buscaDeb, setBuscaDeb] = useState("");
  useEffect(() => { const t = setTimeout(() => setBuscaDeb(busca), 300); return () => clearTimeout(t); }, [busca]);
  const lista = useMovimentacoesLista({ tipo: filtroTipo, busca: buscaDeb, ordem: ordenacao });
  const filtradas = useMemo(() => (lista.data?.pages || []).flatMap((p) => p.itens), [lista.data]);
  const totalReg = lista.data?.pages[0]?.total ?? 0;
  const perfumesMap = useMemo(() => new Map(perfumes.map((p) => [p.id, p])), [perfumes]);
  const sentinela = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinela.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => {
      if (e[0].isIntersecting && lista.hasNextPage && !lista.isFetchingNextPage) lista.fetchNextPage();
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [lista.hasNextPage, lista.isFetchingNextPage, lista.fetchNextPage]);

  const executarSalvar = async (motivoAjusteConfirmado?: string) => {
    const p = perfumes.find((x) => x.id === form.perfumeId);
    if (!p) throw new Error("Produto não encontrado.");
    const hoje = getHojeManaus();
    const estoqueAtual = form.tipo === "Ajuste" ? p.estoques[form.deposito as Deposito] : 0;
    const diferencaAjuste = form.tipo === "Ajuste" ? form.quantidade - estoqueAtual : 0;
    const obsAjuste = form.tipo === "Ajuste"
      ? `Ajuste: ${estoqueAtual} → ${form.quantidade} | Motivo: ${motivoAjusteConfirmado}${form.observacao ? ` | ${form.observacao}` : ""}`
      : (form.observacao || undefined);

    const nova: Movimentacao = {
      id: `m${Date.now()}`,
      data: hoje,
      tipo: form.tipo,
      perfumeId: form.perfumeId,
      perfumeNome: p.nome,
      quantidade: form.tipo === "Ajuste" ? diferencaAjuste : Math.abs(form.quantidade),
      observacao: obsAjuste,
      registradoPor: profile?.nome || "Desconhecido",
      ...(form.tipo === "Transferência"
        ? { depositoOrigem: form.depositoOrigem as Deposito, depositoDestino: form.depositoDestino as Deposito }
        : form.tipo === "Saída Tester"
        ? { depositoOrigem: form.depositoOrigem as Deposito, depositoDestino: undefined, deposito: form.depositoOrigem as Deposito }
        : { deposito: form.deposito as Deposito }),
    };

    if (form.tipo === "Saída Tester") {
      await registrarSaidaTester({
        perfumeId: form.perfumeId,
        deposito: form.depositoOrigem as Deposito,
        quantidade: form.quantidade,
        registradoPor: profile?.nome || "Desconhecido",
        observacao: form.observacao,
      });
    } else if (form.tipo === "Transferência") {
      await transferirEstoque(form.perfumeId, form.depositoOrigem as Deposito, form.depositoDestino as Deposito, form.quantidade);
    } else if (form.tipo === "Entrada") {
      await adicionarEstoque(form.perfumeId, form.deposito as Deposito, form.quantidade);
    } else if (form.tipo === "Ajuste") {
      // Saldo, auditoria e movimentação gravados juntos no banco (só Master)
      await registrarAjusteEstoque({
        produtoId: form.perfumeId, unidade: form.deposito, quantidadeNova: form.quantidade,
        categoria: categoriaAjuste, motivo: motivoAjusteConfirmado || "", origem: "movimentacoes",
      });
    }

    if (form.tipo !== "Saída Tester" && form.tipo !== "Ajuste") await adicionarMovimentacao(nova);
    setForm({ tipo: "Entrada", perfumeId: "", deposito: userLoja || "", depositoOrigem: userLoja || "", depositoDestino: "", quantidade: 1, observacao: "" });
    setShowForm(false);
  };

  const handleSalvar = async () => {
    if (unidadesLoading) {
      toast.error("Aguarde o carregamento das unidades.");
      return;
    }
    if (!form.perfumeId) return;
    if (form.tipo !== "Ajuste" && form.quantidade < 1) return;
    if (form.tipo === "Saída Tester" && !form.depositoOrigem) return;
    if (form.tipo === "Transferência" && (!form.depositoOrigem || !form.depositoDestino)) return;
    if (form.tipo !== "Transferência" && form.tipo !== "Saída Tester" && !form.deposito) return;

    const p = perfumes.find((x) => x.id === form.perfumeId);
    if (!p) {
      toast.error("Produto não encontrado.");
      return;
    }

    if (form.tipo === "Saída Tester") {
      const est = p.estoques[form.depositoOrigem as Deposito];
      if (est < form.quantidade) {
        toast.error(`Estoque insuficiente em ${rotuloDe(form.depositoOrigem)}. Disponível: ${est}`);
        return;
      }
    } else if (form.tipo === "Transferência") {
      const est = p.estoques[form.depositoOrigem as Deposito];
      if (est < form.quantidade) {
        toast.error(`Estoque insuficiente em ${rotuloDe(form.depositoOrigem)}. Disponível: ${est}`);
        return;
      }
    }

    if (form.tipo === "Ajuste") {
      const atual = p.estoques[form.deposito as Deposito];
      const diff = form.quantidade - atual;
      if (diff === 0) {
        toast.info("A quantidade informada é igual ao estoque atual.");
        return;
      }
      setMotivoAjuste("");
      setCategoriaAjuste("");
      setAjusteModal({
        perfumeNome: p.nome,
        deposito: form.deposito as Deposito,
        atual,
        nova: form.quantidade,
        diferenca: diff,
      });
      return;
    }

    setSalvando(true);
    try {
      await executarSalvar();
      toast.success("Movimentação registrada com sucesso.");
    } catch (e: any) {
      toast.error(e?.message || "Erro ao registrar movimentação.");
    } finally {
      setSalvando(false);
    }
  };

  const confirmarAjuste = async () => {
    const motivo = motivoAjuste.trim();
    const erro = erroMotivoAjuste(categoriaAjuste, motivo);
    if (erro) { toast.error(erro); return; }
    setSalvandoAjuste(true);
    try {
      await executarSalvar(motivo);
      toast.success("Ajuste registrado com sucesso.");
      setAjusteModal(null);
      setMotivoAjuste("");
    } catch (e: any) {
      toast.error(e?.message || "Erro ao registrar ajuste.");
    } finally {
      setSalvandoAjuste(false);
    }
  };


  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Header */}
      <div className="sticky top-0 z-10 px-4 pt-12 pb-4"
        style={{ background: "var(--gradient-header)" }}>
        <div className="flex items-center justify-between mb-5">
          <div>
            <h1 className="page-title">Movimentações</h1>
            <p className="page-subtitle mt-1">{lista.isLoading ? "Carregando..." : `${totalReg} registros`}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowQuarentena(true)} className="btn-secondary px-4 py-2 flex items-center gap-1.5"
              title="Itens devolvidos com avaria aguardando decisão">
              <ShieldAlert size={16} /> Quarentena
            </button>
            {podeTrocaDevolucao && (
              <button onClick={() => setShowTroca(true)} className="btn-secondary px-4 py-2 flex items-center gap-1.5"
                title="Trocar produtos de vendas realizadas">
                <ArrowLeftRight size={16} /> Troca
              </button>
            )}
            <button onClick={() => setShowForm(!showForm)} className="btn-primary px-4 py-2">
              <Plus size={16} /> Nova
            </button>
          </div>
        </div>

        <div className="relative mb-3">
          <Search size={13} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input type="text" value={busca} onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por perfume..."
            className="input-premium pl-9 pr-3 py-2.5 text-xs" />
        </div>

        <div className="flex gap-2 items-center">
          <div className="flex gap-2 overflow-x-auto scrollbar-hide flex-1">
            {["Todos", ...tipos].map((t) => (
              <button key={t} onClick={() => setFiltroTipo(t)}
                className={`pill ${filtroTipo === t ? "pill-active" : "pill-inactive"}`}>
                {t}
              </button>
            ))}
          </div>
          <button
            onClick={() => setOrdenacao(o => o === "recente" ? "antiga" : "recente")}
            className={`btn-secondary px-2.5 py-1.5 flex-shrink-0 ${ordenacao === "antiga" ? "border-gold-muted text-gold" : ""}`}>
            <ArrowUpDown size={13} />
          </button>
        </div>
      </div>

      {/* Form */}
      {showForm && (
        <div className="mx-4 mb-5 card-premium p-5 animate-fade-in" style={{ boxShadow: "var(--shadow-gold)" }}>
          <h3 className="font-display text-lg text-foreground mb-4">Nova Movimentação</h3>
          <div className="space-y-4">
            <div>
              <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">Tipo</label>
              <div className="grid grid-cols-2 gap-2">
                {tipos.filter((t) => isMaster || t !== "Ajuste").map((t) => (
                  <button key={t}
                    onClick={() => setForm({ ...form, tipo: t, depositoOrigem: userLoja || "", depositoDestino: "", deposito: userLoja || "" })}
                    className={`py-2.5 rounded-xl text-xs font-medium border transition-all duration-150 ${
                      form.tipo === t
                        ? "border-gold-muted bg-primary/10 text-gold"
                        : "border-border bg-surface-overlay text-muted-foreground hover:text-foreground"
                    }`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">Perfume</label>
              <PerfumeSearchSelect perfumes={perfumes} value={form.perfumeId}
                onChange={(id) => setForm({ ...form, perfumeId: id })} concentracoesConfig={concentracoesConfig} />
            </div>

            {form.tipo === "Transferência" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">Origem</label>
                  <select value={form.depositoOrigem} onChange={(e) => setForm({ ...form, depositoOrigem: e.target.value as Deposito })}
                    className="input-premium px-3 py-2.5 text-xs" disabled={!!userLoja}>
                    <option value="">Selecione</option>
                    {depositos.map((d) => {
                      const pf = perfumes.find((x) => x.id === form.perfumeId);
                      const qtd = pf ? pf.estoques[d] : 0;
                      return <option key={d} value={d}>{rotuloDe(d)} ({qtd})</option>;
                    })}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">Destino</label>
                  <select value={form.depositoDestino} onChange={(e) => setForm({ ...form, depositoDestino: e.target.value as Deposito })}
                    className="input-premium px-3 py-2.5 text-xs">
                    <option value="">Selecione</option>
                    {depositos.map((d) => {
                      const pf = perfumes.find((x) => x.id === form.perfumeId);
                      const qtd = pf ? pf.estoques[d] : 0;
                      return <option key={d} value={d}>{rotuloDe(d)} ({qtd})</option>;
                    })}
                  </select>
                </div>
              </div>
            ) : form.tipo === "Saída Tester" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">Depósito Origem</label>
                  <select value={form.depositoOrigem} onChange={(e) => setForm({ ...form, depositoOrigem: e.target.value as Deposito })}
                    className="input-premium px-3 py-2.5 text-xs" disabled={!!userLoja}>
                    <option value="">Selecione</option>
                    {depositos.map((d) => {
                      const pf = perfumes.find((x) => x.id === form.perfumeId);
                      const qtd = pf ? pf.estoques[d] : 0;
                      return <option key={d} value={d}>{rotuloDe(d)} ({qtd})</option>;
                    })}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">Destino</label>
                  <div className="bg-purple-400/8 border border-purple-400/25 rounded-xl px-3 py-2.5 flex items-center gap-1.5">
                    <FlaskConical size={13} className="text-purple-400" />
                    <span className="text-xs text-purple-400 font-medium">Estoque Tester</span>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">Depósito</label>
                <select value={form.deposito} onChange={(e) => setForm({ ...form, deposito: e.target.value as Deposito })}
                  className="input-premium px-3 py-2.5 text-sm" disabled={!!userLoja}>
                  <option value="">Selecione</option>
                  {depositos.map((d) => {
                    const pf = perfumes.find((x) => x.id === form.perfumeId);
                    const qtd = pf ? pf.estoques[d] : 0;
                    return <option key={d} value={d}>{rotuloDe(d)} ({qtd})</option>;
                  })}
                </select>
              </div>
            )}

            {form.tipo === "Saída Tester" && form.perfumeId && form.depositoOrigem && (
              <div className="bg-purple-400/8 border-l-4 border border-purple-400/20 rounded-xl p-3" style={{ borderLeftColor: "rgb(192 132 252)" }}>
                <p className="text-xs text-purple-400">
                  ⚠️ Será baixado do estoque de <strong>{rotuloDe(form.depositoOrigem)}</strong> e adicionado ao estoque de testers.
                </p>
              </div>
            )}

            {form.tipo === "Ajuste" && form.perfumeId && form.deposito && (() => {
              const pf = perfumes.find((x) => x.id === form.perfumeId);
              const estoqueAtual = pf ? pf.estoques[form.deposito as Deposito] : 0;
              return (
                <div className="bg-blue-400/8 border-l-4 border border-blue-400/20 rounded-xl p-3" style={{ borderLeftColor: "rgb(96 165 250)" }}>
                  <p className="text-xs text-blue-400">
                    📦 Estoque atual em <strong>{rotuloDe(form.deposito)}</strong>: <strong>{estoqueAtual}</strong> un.
                    <br />
                    <span className="text-[10px] opacity-80">Digite a quantidade correta. Use 0 para zerar o estoque.</span>
                  </p>
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">
                  {form.tipo === "Ajuste" ? "Qtd. Correta" : "Quantidade"}
                </label>
                <input type="number" min={form.tipo === "Ajuste" ? 0 : 1}
                  value={form.quantidade}
                  onChange={(e) => setForm({ ...form, quantidade: e.target.value === "" ? 0 : parseInt(e.target.value) || 0 })}
                  className="input-premium px-3 py-2.5 text-sm" />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">Observação</label>
                <input type="text" value={form.observacao}
                  onChange={(e) => setForm({ ...form, observacao: e.target.value })}
                  placeholder="Opcional"
                  className="input-premium px-3 py-2.5 text-sm" />
              </div>
            </div>

            <div className="flex gap-3 pt-1">
              <button onClick={() => setShowForm(false)} className="btn-secondary flex-1 py-2.5">
                Cancelar
              </button>
              <button onClick={handleSalvar} disabled={!form.perfumeId || salvando || unidadesLoading || depositos.length === 0} className="btn-primary flex-1 py-2.5">
                {unidadesLoading ? "Carregando unidades..." : salvando ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* List */}
      <div className="px-4 space-y-2.5">
        {filtradas.map((m) => {
          const cfg = tipoConfig[m.tipo] || tipoConfigDefault;
          const Icon = cfg.icon;
          const pf = perfumesMap.get(m.perfumeId);
          return (
            <div key={m.id} className="card-premium p-4 flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 mt-0.5 ${cfg.bg}`}>
                <Icon size={16} className={cfg.color} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-foreground truncate">{m.perfumeNome}</p>
                  <p className={`text-sm font-bold flex-shrink-0 ${cfg.color}`}>
                    {m.tipo === "Ajuste" ? (m.quantidade > 0 ? "+" : "") : m.tipo === "Entrada" ? "+" : "-"}{Math.abs(m.quantidade)}
                  </p>
                </div>
                {pf && (
                  <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                    {pf.marca} · {pf.concentracao} · {pf.volume}ml
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground mt-1">
                  {formatDate(m.data)} · {m.tipo}
                  {m.tipo === "Saída Tester" && m.deposito && ` · ${rotuloDe(m.deposito)} → Tester`}
                  {m.tipo === "Transferência" && m.depositoOrigem && ` · ${rotuloDe(m.depositoOrigem)} → ${rotuloDe(m.depositoDestino)}`}
                  {m.tipo !== "Saída Tester" && m.tipo !== "Transferência" && m.deposito && ` · ${rotuloDe(m.deposito)}`}
                </p>
                {m.observacao && (
                  <p className="text-[11px] text-muted-foreground italic mt-0.5">"{m.observacao}"</p>
                )}
                {m.registradoPor && (
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    por {m.registradoPor}{m.criadoEm ? ` às ${formatHoraManaus(m.criadoEm)}` : ""}
                  </p>
                )}
              </div>
            </div>
          );
        })}
        {lista.isLoading && Array.from({ length: 6 }).map((_, i) => <div key={i} className="card-premium h-[88px] animate-pulse" />)}
        {lista.isError && (
          <div className="card-premium p-8 text-center space-y-3">
            <AlertTriangle size={28} className="mx-auto text-destructive" />
            <p className="text-sm text-muted-foreground">Não foi possível carregar as movimentações.</p>
            <button onClick={() => lista.refetch()} className="btn-secondary px-4 py-2 text-sm">Tentar novamente</button>
          </div>
        )}
        <div ref={sentinela} />
        {lista.hasNextPage && (
          <button onClick={() => lista.fetchNextPage()} disabled={lista.isFetchingNextPage} className="btn-secondary w-full py-2.5 text-sm flex items-center justify-center gap-2">
            {lista.isFetchingNextPage ? <><Loader2 size={14} className="animate-spin" /> Carregando...</> : "Carregar mais"}
          </button>
        )}
        {!lista.isLoading && !lista.isError && filtradas.length === 0 && (
          <div className="text-center py-20">
            <ArrowLeftRight size={40} className="text-muted-foreground mx-auto mb-4 opacity-40" />
            <p className="text-muted-foreground text-sm">Nenhuma movimentação encontrada</p>
          </div>
        )}
      </div>

      {/* Troca de Produtos — mesmo fluxo central do PDV e do Histórico de Vendas */}
      <BuscarVendaTroca aberto={showTroca} onClose={() => setShowTroca(false)} />
      <QuarentenaDevolucao aberto={showQuarentena} onClose={() => setShowQuarentena(false)} />

      {/* Modal de confirmação de Ajuste */}
      <Dialog open={!!ajusteModal} onOpenChange={(o) => { if (!o) { setAjusteModal(null); setMotivoAjuste(""); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-blue-400">
              <AlertTriangle size={18} /> Confirmar ajuste de estoque
            </DialogTitle>
          </DialogHeader>
          {ajusteModal && (
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-400/20 bg-blue-400/8 p-4 space-y-1.5">
                <p className="text-sm font-medium text-foreground">{ajusteModal.perfumeNome}</p>
                <p className="text-xs text-muted-foreground">Depósito: <strong className="text-foreground">{rotuloDe(ajusteModal.deposito)}</strong></p>
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <div className="text-center">
                    <p className="text-[10px] text-muted-foreground uppercase">Atual</p>
                    <p className="text-lg font-bold text-foreground">{ajusteModal.atual}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] text-muted-foreground uppercase">Novo</p>
                    <p className="text-lg font-bold text-blue-400">{ajusteModal.nova}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] text-muted-foreground uppercase">Diferença</p>
                    <p className={`text-lg font-bold ${ajusteModal.diferenca > 0 ? "text-success" : "text-destructive"}`}>
                      {ajusteModal.diferenca > 0 ? "+" : ""}{ajusteModal.diferenca}
                    </p>
                  </div>
                </div>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground mb-2 block uppercase tracking-wider font-medium">
                  Motivo do ajuste <span className="text-destructive">*</span>
                </label>
                <select value={categoriaAjuste} onChange={(e) => setCategoriaAjuste(e.target.value)}
                  className="input-premium px-3 py-2.5 text-sm w-full mb-2">
                  <option value="">Escolha a categoria *</option>
                  {CATEGORIAS_AJUSTE.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <textarea
                  value={motivoAjuste}
                  onChange={(e) => setMotivoAjuste(e.target.value)}
                  placeholder="Descreva o que aconteceu. Ex.: Contagem física de 17/11: havia 2 un. na vitrine e 1 no estoque"
                  rows={3}
                  className="input-premium px-3 py-2.5 text-sm w-full resize-none"
                  autoFocus
                />
                <p className="text-[10px] text-muted-foreground mt-1">{motivoAjuste.replace(/\s/g, "").length}/10 caracteres mínimos. Este registro fica salvo na auditoria e não pode ser apagado.</p>
              </div>
            </div>
          )}
          <DialogFooter>
            <button onClick={() => { setAjusteModal(null); setMotivoAjuste(""); }} className="btn-secondary px-4 py-2" disabled={salvandoAjuste}>
              Cancelar
            </button>
            <button onClick={confirmarAjuste} disabled={salvandoAjuste || !!erroMotivoAjuste(categoriaAjuste, motivoAjuste)} className="btn-primary px-4 py-2">
              {salvandoAjuste ? "Salvando..." : "Confirmar ajuste"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
