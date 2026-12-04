import { describe, it, expect } from "vitest";
import { registrarUnidadesParaRotulo, rotuloDe, rotuloDeUnidade } from "./rotuloUnidade";

const UNIDADES = [
  { codigo: "GALPÃO", codigoLegado: "Casa", nome: "Galpão", nomeExibicao: "Galpão", status: "OPERACIONAL" },
  { codigo: "SUMAUMA", codigoLegado: "Sumaúma", nome: "Sumaúma", nomeExibicao: "Sumaúma", status: "OPERACIONAL" },
  { codigo: "AMAZONAS", codigoLegado: "Amazonas", nome: "Amazonas", nomeExibicao: "Amazonas", status: "INATIVA" },
];

describe("rotuloDe", () => {
  it("mostra Galpão para a chave legada Casa", () => {
    registrarUnidadesParaRotulo(UNIDADES);
    expect(rotuloDe("Casa")).toBe("Galpão");
    expect(rotuloDe("GALPÃO")).toBe("Galpão");
    expect(rotuloDe("Sumaúma")).toBe("Sumaúma");
  });

  it("sufixa a situação da unidade no rótulo", () => {
    registrarUnidadesParaRotulo(UNIDADES);
    expect(rotuloDe("Amazonas")).toBe("Amazonas — Unidade Inativa");
    expect(rotuloDeUnidade({ nomeExibicao: "Galpão", status: "OPERACIONAL" })).toBe("Galpão");
  });

  it("não inventa nome para chave sem cadastro", () => {
    registrarUnidadesParaRotulo(UNIDADES);
    expect(rotuloDe("OUTRA")).toBe("OUTRA");
    expect(rotuloDe("")).toBe("");
    expect(rotuloDe(undefined)).toBe("");
  });
});
