/**
 * Rótulo de exibição das unidades (depósitos/lojas), disponível dentro e fora
 * de componentes React.
 *
 * As tabelas operacionais guardam a *chave* da unidade (ex.: "Casa"), que é
 * estável e nunca muda. O nome que a pessoa vê vem de `unidades.nome_exibicao`
 * (ex.: "Galpão") e pode ser alterado a qualquer momento na tela Unidades.
 *
 * Este módulo guarda uma cópia em memória preenchida por `useUnidades` para que
 * alertas, PDFs e exportações consigam mostrar o nome atual sem props.
 */

interface UnidadeMinimal {
  codigo: string;
  codigoLegado: string | null;
  nome: string;
  nomeExibicao: string;
  status: string;
}

/** Rótulo com sufixo de situação (inativa, em teste, em implantação). */
export function rotuloDeUnidade(u: Pick<UnidadeMinimal, "nomeExibicao" | "status">): string {
  if (u.status === "INATIVA") return `${u.nomeExibicao} — Unidade Inativa`;
  if (u.status === "EM_TESTE") return `${u.nomeExibicao} (em teste)`;
  if (u.status === "EM_IMPLANTACAO" || u.status === "EM_CONFIGURACAO")
    return `${u.nomeExibicao} (em implantação)`;
  return u.nomeExibicao;
}

const rotulos = new Map<string, string>();

/** Atualiza a cópia em memória. Chamado por `useUnidades` a cada carga. */
export function registrarUnidadesParaRotulo(unidades: UnidadeMinimal[]): void {
  const novo = new Map<string, string>();
  for (const u of unidades) {
    const rotulo = rotuloDeUnidade(u);
    for (const chave of [u.codigoLegado, u.codigo, u.nome, u.nomeExibicao]) {
      if (chave) novo.set(chave, rotulo);
    }
  }
  rotulos.clear();
  for (const [chave, rotulo] of novo) rotulos.set(chave, rotulo);
}

/** Nome de exibição de uma chave. Sem cadastro, devolve a própria chave. */
export function rotuloDe(chave?: string | null): string {
  if (!chave) return "";
  return rotulos.get(chave) ?? chave;
}
