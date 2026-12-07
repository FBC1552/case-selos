// Teste de paridade: os cálculos do site (src/calculos) contra o pandas (paridade_esperado.json).
// Rodar: node --test web/tools/paridade.test.ts   (Node 24, sem compilar)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { filtrar, resumo, agrupar, ranking, valor, buscarEscola, type Base } from "../src/calculos/index.ts";

const aqui = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const base: Base = JSON.parse(readFileSync(aqui("../public/dados/escolas.json"), "utf-8"));
const esp = JSON.parse(readFileSync(aqui("./paridade_esperado.json"), "utf-8"));
const perto = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} != ${b}`);

for (const c of esp.casos) {
  test(`resumo: ${c.nome}`, () => {
    const r = resumo(base, filtrar(base, c.filtros));
    assert.equal(r.escolas, c.escolas);
    assert.equal(r.alunos, c.alunos);
    assert.equal(r.prioridadeA, c.prioridadeA);
    perto(r.indicacaoClara, c.indicacaoClara, "indicação clara");
    for (const s of r.porSelo) assert.equal(s.escolas, c.porSelo[s.selo], s.selo);
  });
}

for (const dim of [["Região", "regiao"], ["Faixa de Renda", "renda"], ["Porte", "porte"], ["Cluster", "cluster"]]) {
  test(`${dim[0]} x Selo (% das escolas)`, () => {
    const g = agrupar(base, filtrar(base), dim[0], { quebra: "Selo" });
    const e = esp[dim[1]];
    assert.equal(g.length, Object.keys(e).length);
    for (const linha of g) for (const p of linha.partes) {
      assert.equal(p.valor, e[linha.chave][p.chave][0], `${linha.chave}/${p.chave}`);
      perto(p.pct!, e[linha.chave][p.chave][1], `${linha.chave}/${p.chave}`);
    }
  });
}

test("selo líder por UF (mapa)", () => {
  for (const g of agrupar(base, filtrar(base), "UF", { quebra: "Selo" })) {
    const lider = [...g.partes].sort((a, b) => (b.valor as number) - (a.valor as number))[0].chave;
    assert.equal(lider, esp.ufLider[g.chave], g.chave);
  }
});

test("ENEM médio por selo", () => {
  for (const g of agrupar(base, filtrar(base), "Selo", { metrica: "media", colMedia: "Nota ENEM" }))
    perto(g.partes[0].valor as number, esp.enemPorSelo[g.chave], g.chave);
});

test("5 maiores escolas de prioridade A", () => {
  const r = ranking(base, filtrar(base, { Prioridade: ["A"] }), "Alunos", 5).map((i) => String(valor(base, "Código INEP", i)));
  assert.deepEqual(r, esp.maioresA);
});

test("busca por código INEP e por nome", () => {
  const i = buscarEscola(base, esp.maioresA[0]);
  assert.equal(i.length, 1);
  const nome = String(valor(base, "Escola", i[0]));
  assert.ok(buscarEscola(base, nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""), undefined, 50).includes(i[0]));
});
