import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
import { lerStatusFinanceiro } from "./useFinanceiro";

describe("visibilidade de investimento e lucro", () => {
  it("fica escondido quando o servidor não responde ou não libera", () => {
    expect(lerStatusFinanceiro(null)).toEqual({ visivel: false, gerencia: false, usuarios: [] });
    expect(lerStatusFinanceiro({ visivel: "true", gerencia: 1 }).visivel).toBe(false);
    expect(lerStatusFinanceiro({ visivel: "true", gerencia: 1 }).gerencia).toBe(false);
  });
  it("só mostra quando o servidor libera explicitamente", () => {
    const s = lerStatusFinanceiro({ visivel: true, gerencia: true, usuarios: [{ user_id: "a", nome: "Lucas", visivel: true, eu: true }] });
    expect(s.visivel).toBe(true);
    expect(s.gerencia).toBe(true);
    expect(s.usuarios).toHaveLength(1);
  });
});
