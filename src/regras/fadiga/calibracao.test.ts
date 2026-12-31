import { describe, expect, it } from 'vitest';
import type { Sessao, SinalCalibracao } from '../../dados/tipos';
import { aplicarSinal, calibracaoInicial, sinalDaSessao } from './calibracao';
import { DIA, historico, ms, type LinhaSerie, type Treinou } from './montagem.fixture';

const DESCANSADO = { energia: 3, sono: 3 } as const;
const sinal = (treinos: readonly Treinou[], id = 's2') => sinalDaSessao(historico(treinos), id, 'peito', 30);

/** Segunda sessão `horas` depois da primeira (4 séries). */
function par(horas: number, peso: number, sessao: Partial<Sessao> = DESCANSADO, antes: readonly LinhaSerie[] = []): Treinou[] {
  const base: LinhaSerie = ['crucifixo', 100, 10, 1];
  return [
    { inicio: ms(2), series: [base, base, base, base] },
    { inicio: ms(2) + horas * 3_600_000, series: [...antes, ['crucifixo', peso, 10, 1]], sessao },
  ];
}

describe('sinal da sessão (seção 9)', () => {
  it('Pronto e caiu mais de 5% → aumentar', () => {
    expect(sinal(par(120, 94))).toBe('aumentar');
    expect(sinal(par(120, 95))).toBe('neutro');
    expect(sinal(par(120, 100))).toBe('neutro');
  });
  it('Recuperando ou Fatigado e igual ou melhor → diminuir', () => {
    expect(sinal(par(20, 100))).toBe('diminuir');
    expect(sinal(par(8, 102))).toBe('diminuir');
    expect(sinal(par(20, 99))).toBe('neutro');
  });
  it.each([
    ['energia baixa', { energia: 2, sono: 4 }],
    ['sono ruim', { energia: 4, sono: 2 }],
    ['sem check-in', {}],
    ['sem sono', { energia: 4 }],
    ['Reduzir 5%', { ...DESCANSADO, reduzir_5: true }],
  ] as const)('%s → não conta', (_, sessao) => {
    expect(sinal(par(120, 80, sessao))).toBeNull();
  });
  it('só o primeiro exercício do dia para o músculo', () => {
    expect(sinal(par(120, 80, DESCANSADO, [['supino', 60, 8, 1]]))).toBeNull(); // supino vem antes e não tem anterior
    expect(sinal(par(120, 80, DESCANSADO, [['extensora', 60, 8, 1]]))).toBe('aumentar');
    const secundario = [
      { inicio: ms(2), series: [['triceps', 20, 10, 1]] },
      { inicio: ms(7), series: [['supino', 60, 8, 1], ['triceps', 10, 10, 1]], sessao: DESCANSADO },
    ] as const;
    expect(sinalDaSessao(historico(secundario), 's2', 'triceps', 24)).toBeNull();
  });
  it('músculo já trabalhado em outra sessão do mesmo dia → não conta', () => {
    const [a, b] = par(120, 80);
    if (a === undefined || b === undefined) throw new Error('par incompleto');
    const com = (horas: number, linha: LinhaSerie) =>
      sinalDaSessao(historico([a, { inicio: b.inicio - horas * 3_600_000, series: [linha] }, b]), 's3', 'peito', 30);
    expect(com(8, ['supino', 20, 10, 5])).toBeNull();
    expect(com(8, ['extensora', 20, 10, 1])).toBe('aumentar');
    expect(com(20, ['supino', 20, 10, 5])).toBe('aumentar'); // véspera
  });
  it('sem sessão, sem anterior ou sem o músculo → não conta', () => {
    expect(sinal([], 'x')).toBeNull();
    expect(sinal(par(120, 80), 's1')).toBeNull();
    expect(sinalDaSessao(historico(par(120, 80)), 's2', 'costas', 30)).toBeNull();
  });
});

describe('aplicarSinal', () => {
  const inicial = calibracaoInicial('peito');
  const t0 = ms(2);
  const seq = (sinais: readonly (SinalCalibracao | 'neutro' | null)[], passo = DIA) =>
    sinais.reduce((c, s, i) => aplicarSinal(c, s, t0 + i * passo), inicial);

  it('exige 2 sinais iguais seguidos', () => {
    expect(seq(['aumentar'])).toEqual({ ...inicial, sinais_pendentes: ['aumentar'] });
    expect(seq(['aumentar', 'aumentar'])).toEqual({
      musculo: 'peito', meia_vida_h: 33, ultimo_ajuste_em: new Date(t0 + DIA).toISOString(), sinais_pendentes: [],
    });
    expect(seq(['diminuir', 'diminuir']).meia_vida_h).toBe(27);
  });
  it('sinal contrário recomeça; neutro zera; sessão que não conta não mexe', () => {
    expect(seq(['aumentar', 'diminuir']).sinais_pendentes).toEqual(['diminuir']);
    expect(seq(['aumentar', 'neutro', 'aumentar']).meia_vida_h).toBe(30);
    expect(seq(['aumentar', null, 'aumentar']).meia_vida_h).toBe(33);
  });
  it('no máximo 1 ajuste por semana; o pendente espera', () => {
    const seis = seq(['aumentar', 'aumentar', 'aumentar', 'aumentar', 'aumentar']);
    expect(seis).toMatchObject({ meia_vida_h: 33, sinais_pendentes: ['aumentar', 'aumentar'] });
    expect(aplicarSinal(seis, 'aumentar', t0 + 8 * DIA)).toMatchObject({ meia_vida_h: 36.3, sinais_pendentes: [] });
  });
  it('fica entre −30% e +50% do valor inicial', () => {
    expect(seq(Array<SinalCalibracao>(40).fill('aumentar'), 8 * DIA).meia_vida_h).toBe(45);
    expect(seq(Array<SinalCalibracao>(40).fill('diminuir'), 8 * DIA).meia_vida_h).toBe(21);
  });
  it('data do último ajuste inválida lança RangeError', () => {
    expect(() => aplicarSinal({ ...inicial, ultimo_ajuste_em: 'x' }, 'aumentar', t0)).toThrow(RangeError);
  });
});
