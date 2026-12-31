import { describe, expect, it } from 'vitest';
import { AREA, montarGrafico } from './escala';

const ponto = (dia: string, valor: number) => ({ instante: Date.parse(`${dia}T12:00:00Z`), valor });

describe('montarGrafico', () => {
  it('sem pontos não há gráfico', () => {
    expect(montarGrafico([])).toBeNull();
  });

  it('um ponto só fica no meio, com a escala ao redor dele', () => {
    const g = montarGrafico([ponto('2026-12-01', 80)]);
    expect(g?.pontos).toEqual([{ x: (AREA.esquerda + AREA.direita) / 2, y: (AREA.topo + AREA.base) / 2 }]);
    expect(g?.marcas.map((m) => m.valor)).toContain(80);
  });

  it('o x segue o tempo (não a posição na lista) e o y cresce para cima', () => {
    const g = montarGrafico([ponto('2026-12-01', 60), ponto('2026-12-02', 70), ponto('2026-12-11', 80)]);
    const [a, b, c] = g?.pontos ?? [];
    expect(a?.x).toBe(AREA.esquerda);
    expect(c?.x).toBe(AREA.direita);
    expect(b?.x).toBeCloseTo(AREA.esquerda + (AREA.direita - AREA.esquerda) / 10);
    expect(a?.y).toBeGreaterThan(b?.y ?? 0);
    expect(b?.y).toBeGreaterThan(c?.y ?? 0);
  });

  it('as marcas do eixo são números redondos que cobrem os dados', () => {
    const g = montarGrafico([ponto('2026-12-01', 63), ponto('2026-12-02', 97)]);
    const valores = g?.marcas.map((m) => m.valor) ?? [];
    expect(valores).toEqual([60, 70, 80, 90, 100]);
    expect(g?.marcas[0]?.y).toBe(AREA.base);
    expect(g?.marcas.at(-1)?.y).toBe(AREA.topo);
  });

  it('variação pequena usa passo decimal, sem sujeira de ponto flutuante', () => {
    const g = montarGrafico([ponto('2026-12-01', 82.1), ponto('2026-12-02', 82.4)]);
    expect(g?.marcas.map((m) => m.valor)).toEqual([82.1, 82.2, 82.3, 82.4]);
  });

  it('o passo nunca é menor que 0,1: os rótulos do eixo não se repetem', () => {
    const g = montarGrafico([ponto('2026-12-01', 82.4), ponto('2026-12-02', 82.41)]);
    expect(g?.marcas.map((m) => m.valor)).toEqual([82.4, 82.5]);
  });

  it('escala inteira (repetições): marcas sem casa decimal', () => {
    for (const valores of [[10, 11], [25, 25], [3, 13]]) {
      const g = montarGrafico(valores.map((v, i) => ponto(`2026-12-0${String(i + 1)}`, v)), true);
      expect(g?.marcas.every((m) => Number.isInteger(m.valor))).toBe(true);
    }
  });

  it('todos os valores zero: a escala não desce abaixo de zero', () => {
    const g = montarGrafico([ponto('2026-12-01', 0), ponto('2026-12-02', 0)]);
    expect(g?.marcas[0]?.valor).toBe(0);
    expect(g?.pontos[0]?.y).toBe(AREA.base);
  });
});
