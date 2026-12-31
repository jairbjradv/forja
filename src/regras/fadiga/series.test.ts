import { describe, expect, it } from 'vitest';
import { exercicio } from './montagem.fixture';
import { calcularCarga, e1rm, estimarRir, pesoDaSerie, pesoNoMusculo, type SerieNoMusculo } from './series';

const util = (n: number, peso_musculo = 1): SerieNoMusculo[] =>
  Array.from({ length: n }, () => ({ tipo: 'valida', rir: 1, peso_musculo }));

describe('peso da série (tabela da seção 1)', () => {
  it.each([
    ['aquecimento', null, 0, 0],
    ['aquecimento', 0, 0, 0],
    ['preparo', null, 0, 0.3],
    ['valida', 0, 1, 1],
    ['valida', 1, 1, 1],
    ['valida', 2, 1, 1],
    ['valida', 3, 0.5, 1],
    ['valida', 4, 0, 0.5],
    ['valida', 10, 0, 0.5],
    ['valida', null, 0, 1],
  ] as const)('%s com RIR %s → estímulo %s, fadiga %s', (tipo, rir, estimulo, fadiga) => {
    expect(pesoDaSerie(tipo, rir)).toEqual({ estimulo, fadiga });
  });
  it.each([-1, Number.NaN, Infinity])('RIR %s lança RangeError', (rir) => {
    expect(() => pesoDaSerie('valida', rir)).toThrow(RangeError);
  });
});

describe('peso do músculo no exercício', () => {
  it('principal 1, secundário 0,5, ausente 0; principal vence se estiver nos dois', () => {
    const e = exercicio('x', ['peito'], ['triceps', 'peito']);
    expect(pesoNoMusculo(e, 'peito')).toBe(1);
    expect(pesoNoMusculo(e, 'triceps')).toBe(0.5);
    expect(pesoNoMusculo(e, 'costas')).toBe(0);
  });
});

describe('retorno decrescente (tabela da seção 2)', () => {
  const vale = [1, 0.82, 0.67, 0.55, 0.45, 0.37, 0.3, 0.25];
  const acumulado = [1, 1.8, 2.5, 3, 3.5, 3.9, 4.2, 4.4];
  it.each(vale.map((v, i) => [i + 1, v, acumulado[i] ?? 0] as const))('%iª série: vale %s, acumulado %s', (n, v, total) => {
    const ate = calcularCarga(util(n), 6).estimulo;
    // A tabela é arredondada (0,304 → 0,30; 4,42 → 4,4).
    expect(Math.abs(ate - calcularCarga(util(n - 1), 6).estimulo - v)).toBeLessThanOrEqual(0.006);
    expect(Math.abs(ate - total)).toBeLessThanOrEqual(0.051);
  });
  it('nunca passa de 5,6', () => {
    const total = calcularCarga(util(200), 6).estimulo;
    expect(total).toBeGreaterThan(5.5);
    expect(total).toBeLessThan(5.6);
  });
  it('série longe da falha não dá estímulo nem desvaloriza a seguinte', () => {
    const r = calcularCarga([{ tipo: 'valida', rir: 5, peso_musculo: 1 }, ...util(1)], 6);
    expect(r).toEqual({ series_uteis: 1, estimulo: 1, fadiga: 1.5 });
  });
  it('secundário conta metade no estímulo, na contagem e na fadiga', () => {
    const r = calcularCarga(util(2, 0.5), 6);
    expect(r.series_uteis).toBe(1);
    expect(r.fadiga).toBe(1);
    expect(r.estimulo).toBeCloseTo(0.5 + 0.5 * 0.82 ** 0.5, 10);
  });
});

describe('fadiga da sessão com teto (seção 3)', () => {
  it.each([
    [4, 4],
    [6, 6],
    [8, 9],
    [12, 15],
  ])('%i séries úteis → fadiga %s (1,5× acima da 6ª, sem limite)', (n, fadiga) => {
    expect(calcularCarga(util(n), 6).fadiga).toBeCloseTo(fadiga, 10);
  });
  it('o teto é configurável e vale também para o preparo feito depois dele', () => {
    expect(calcularCarga(util(5), 4).fadiga).toBe(5.5);
    expect(calcularCarga([...util(4), { tipo: 'preparo', rir: null, peso_musculo: 1 }], 4).fadiga).toBeCloseTo(4.45, 10);
  });
  it('teto inválido lança RangeError', () => {
    expect(() => calcularCarga(util(1), 0)).toThrow(RangeError);
  });
});

describe('e1RM e RIR estimado', () => {
  it('peso × (1 + (reps + RIR) / 30)', () => {
    expect(e1rm(100, 8, 2)).toBeCloseTo(133.333, 3);
    expect(e1rm(0, 10, 0)).toBe(0);
  });
  it.each([
    [-1, 8, 0],
    [100, -1, 0],
    [100, 8, -1],
    [Number.NaN, 8, 0],
  ])('entrada inválida (%s, %s, %s) lança RangeError', (p, r, rir) => {
    expect(() => e1rm(p, r, rir)).toThrow(RangeError);
  });
  it('inverte o e1RM contra a melhor marca, limitado a 0..10', () => {
    const melhor = e1rm(100, 10, 0);
    expect(estimarRir(100, 10, melhor)).toBe(0);
    expect(estimarRir(100, 7, melhor)).toBe(3);
    expect(estimarRir(110, 12, melhor)).toBe(0);
    expect(estimarRir(40, 5, melhor)).toBe(10);
  });
  it('sem marca, sem carga ou acima de 12 repetições não estima', () => {
    expect(estimarRir(100, 8, null)).toBeNull();
    expect(estimarRir(0, 8, 100)).toBeNull();
    expect(estimarRir(50, 13, 100)).toBeNull();
  });
});
