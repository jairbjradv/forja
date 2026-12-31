import { describe, expect, it } from 'vitest';
import type { Sessao, Sugestao } from '../../dados/tipos';
import { avaliarAlertas, seriesNoDeload } from './alertas';
import { historico, ms, sugestaoDeload, type Treinou } from './montagem.fixture';

const treino = (dia: number, peso: number, sessao: Partial<Sessao> = {}): Treinou => ({
  inicio: ms(dia), series: [['crucifixo', peso, 10, 1]], sessao,
});
const alertas = (t: readonly Treinou[], dia: number, sugestoes: readonly Sugestao[] = []) => avaliarAlertas(historico(t, { sugestoes }), ms(dia, 23));
const checkins = (campo: 'energia' | 'dor_articular', notas: readonly (Sessao['energia'])[]) =>
  notas.map((n, i): Treinou => ({ inicio: ms(2 + i), series: [], sessao: { [campo]: n } }));

describe('alerta 1: desempenho', () => {
  it('2 sessões seguidas sem progresso disparam; 1 não', () => {
    expect(alertas([treino(2, 20), treino(5, 20)], 5).sem_progresso).toEqual([]);
    expect(alertas([treino(2, 20), treino(5, 20), treino(9, 20)], 9)).toEqual({
      sem_progresso: ['peito'], so_cansaco: false, recuperacao: false, sugerir_deload: false, deload_em_andamento: false,
    });
    expect(alertas([treino(2, 20), treino(5, 20), treino(9, 22)], 9).sem_progresso).toEqual([]);
  });
  it('queda ≥ 2% na quinzena contra a anterior dispara mesmo com a última sessão subindo', () => {
    const t = [treino(2, 100), treino(17, 90), treino(20, 92)];
    expect(alertas(t, 20).sem_progresso).toEqual(['peito']);
    expect(alertas([treino(2, 93), treino(17, 90), treino(20, 92)], 20).sem_progresso).toEqual([]);
  });
  it('parado há mais de 28 dias não alerta', () => {
    expect(alertas([treino(2, 20), treino(5, 20), treino(9, 20)], 38).sem_progresso).toEqual([]);
  });
});

describe('alerta 2: só cansaço', () => {
  it('vale a última resposta, por 7 dias', () => {
    expect(alertas([treino(2, 20, { so_cansaco: true })], 3).so_cansaco).toBe(true);
    expect(alertas([treino(2, 20, { so_cansaco: true }), treino(3, 20)], 4).so_cansaco).toBe(true);
    expect(alertas([treino(2, 20, { so_cansaco: true }), treino(3, 22, { so_cansaco: false })], 4).so_cansaco).toBe(false);
    expect(alertas([treino(2, 20, { so_cansaco: true })], 10).so_cansaco).toBe(false);
  });
  it('sozinho não pede deload; junto com o alerta 1 pede', () => {
    expect(alertas([treino(2, 20, { so_cansaco: true })], 3).sugerir_deload).toBe(false);
    expect(alertas([treino(2, 20), treino(5, 20), treino(9, 20, { so_cansaco: true })], 9).sugerir_deload).toBe(true);
  });
});

describe('alerta 3: recuperação', () => {
  it.each([
    [[3, 3], true],
    [[3, null, 4], true],
    [[3, 2, 3], false],
    [[3, 3, 2], false],
    [[5], false],
  ] as const)('dor articular %o → %s', (notas, esperado) => {
    const r = alertas(checkins('dor_articular', notas), 10);
    expect([r.recuperacao, r.sugerir_deload]).toEqual([esperado, esperado]);
  });
  it.each([
    [[2, 4, 2, 4, 1], true],
    [[2, 2, 2], true],
    [[2, 2, 4, 4, 4, 2], false],
    [[3, 3, 3, 3, 3], false],
  ] as const)('energia %o → %s', (notas, esperado) => {
    expect(alertas(checkins('energia', notas), 10).recuperacao).toBe(esperado);
  });
  it('check-in com mais de 28 dias não conta', () => {
    expect(alertas(checkins('dor_articular', [3, 3]), 40).recuperacao).toBe(false);
  });
});

describe('deload', () => {
  const ruins = checkins('dor_articular', [4, 4]); // dias 2 e 3
  const depois = (dia: number): Treinou[] => [
    ...ruins,
    ...[dia - 1, dia].map((d): Treinou => ({ inicio: ms(d), series: [], sessao: { dor_articular: 4 } })),
  ];
  it('intervalo mínimo de 3 semanas depois de responder, aceitando ou não', () => {
    for (const aceita of [true, false]) {
      const s = [sugestaoDeload('s2', aceita)];
      expect(alertas(depois(23), 23, s)).toMatchObject({ recuperacao: true, sugerir_deload: false });
      expect(alertas(depois(24), 24, s).sugerir_deload).toBe(true);
    }
  });
  it('sem resposta, excluída, de outro tipo ou de sessão sumida não bloqueia', () => {
    const casos = [
      sugestaoDeload('s2', null),
      sugestaoDeload('s2', true, { excluido: true }),
      sugestaoDeload('s2', true, { tipo: 'mais_uma_serie' }),
      sugestaoDeload('sumiu', true),
    ];
    for (const c of casos) expect(alertas(ruins, 3, [c])).toMatchObject({ sugerir_deload: true, deload_em_andamento: false });
  });
  it('aceito: 7 dias em andamento, e os sinais de antes deixam de valer', () => {
    const s = [sugestaoDeload('s2', true)];
    expect(alertas(ruins, 9, s)).toMatchObject({ deload_em_andamento: true, recuperacao: false });
    expect(alertas(ruins, 10, s)).toMatchObject({ deload_em_andamento: false, recuperacao: false });
  });
  it('treinos do deload ficam fora da comparação de desempenho', () => {
    const t = [treino(2, 20), treino(5, 20), treino(9, 20), treino(12, 20), treino(17, 20)];
    const s = [sugestaoDeload('s3', true)];
    expect(alertas(t, 17, s).sem_progresso).toEqual([]); // só 1 sessão avaliada depois do deload
    expect(alertas([...t, treino(20, 20)], 20, s).sem_progresso).toEqual(['peito']);
  });
  it('queda na quinzena não usa marca de antes do deload', () => {
    const t = [treino(2, 100), { inicio: ms(5), series: [] }, treino(17, 90), treino(20, 92)];
    expect(alertas(t, 20).sem_progresso).toEqual(['peito']);
    expect(alertas(t, 20, [sugestaoDeload('s2', true)]).sem_progresso).toEqual([]);
  });
  it('metade das séries, para cima, no mínimo 1', () => {
    expect([0, 1, 2, 3, 4, 5].map(seriesNoDeload)).toEqual([0, 1, 1, 2, 2, 3]);
    expect(() => seriesNoDeload(-1)).toThrow(RangeError);
  });
});
