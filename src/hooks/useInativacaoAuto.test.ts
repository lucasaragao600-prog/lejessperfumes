import { describe, it, expect, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { validarDias, lerStatusInativacao } from "./useInativacaoAuto";

describe("inativação automática de produtos sem estoque", () => {
  it("aceita o prazo padrão de 180 dias e os limites de 30 a 3650", () => {
    expect(validarDias("180")).toBe(180);
    expect(validarDias(30)).toBe(30);
    expect(validarDias(3650)).toBe(3650);
  });

  it("recusa prazo vazio, quebrado ou fora dos limites", () => {
    expect(validarDias("")).toBeNull();
    expect(validarDias("29")).toBeNull();
    expect(validarDias("3651")).toBeNull();
    expect(validarDias("90.5")).toBeNull();
    expect(validarDias("-180")).toBeNull();
  });

  it("sem resposta do servidor assume ligado, 180 dias e nenhum produto", () => {
    expect(lerStatusInativacao(null)).toEqual({ ativo: true, dias: 180, semEstoque: 0, prontos: 0 });
  });

  it("lê o que o servidor devolve", () => {
    expect(lerStatusInativacao({ ativo: false, dias: 90, sem_estoque: 114, prontos: 63 }))
      .toEqual({ ativo: false, dias: 90, semEstoque: 114, prontos: 63 });
  });
});
