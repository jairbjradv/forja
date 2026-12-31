import { describe, expect, it } from 'vitest';
import { dor, historico, ms, prioridade, vezes, type LinhaSerie } from './montagem.fixture';
import { ajusteDoDia, quedaNoExercicio, resumoNoTreino } from './treino';

describe('teto da sessão (seção 8)', () => {
  const resumo = (n: number, teto = 6) =>
    resumoNoTreino(historico([{ inicio: ms(2), series: vezes(n, 'supino', 60, 8, 1) }]), 's1', prioridade('peito', { teto_sessao: teto }));
  it('avisa ao chegar na 6ª série útil', () => {
    expect(resumo(5)).toMatchObject({ series_uteis: 5, no_teto: false, serie_principal_id: 's1-01' });
    expect(resumo(6)).toMatchObject({ series_uteis: 6, no_teto: true });
    expect(resumo(4, 4).no_teto).toBe(true);
  });
  it('sem série do músculo hoje', () => {
    expect(resumo(0)).toEqual({ series_uteis: 0, estimulo: 0, teto: 6, no_teto: false, serie_principal_id: null });
  });
});

describe('queda no exercício', () => {
  const queda = (...series: LinhaSerie[]) => quedaNoExercicio(historico([{ inicio: ms(2), series }]), 's1', 'supino');
  it('mais de 10% abaixo da melhor de hoje → encerrar', () => {
    expect(queda(['supino', 100, 10, 0], ['supino', 85, 10, 0])).toEqual({ queda: expect.closeTo(0.15, 10) as number, encerrar: true });
    expect(queda(['supino', 100, 10, 0], ['supino', 90, 10, 0]).encerrar).toBe(false);
    expect(queda(['supino', 100, 10, 0], ['supino', 100, 5, 0]).encerrar).toBe(true);
  });
  it('sem duas séries comparáveis ou subindo → sem queda', () => {
    const nada = { queda: 0, encerrar: false };
    expect(queda(['supino', 100, 10, 0])).toEqual(nada);
    expect(queda(['supino', 90, 10, 0], ['supino', 100, 10, 0])).toEqual(nada);
    expect(queda(['supino', 100, 10, 0], ['supino', 0, 10, 0])).toEqual(nada);
    expect(quedaNoExercicio(historico([]), 'x', 'supino')).toEqual(nada);
  });
  it('sem carga compara repetições', () => {
    expect(queda(['supino', 0, 20, 0], ['supino', 0, 10, 0]).encerrar).toBe(true);
  });
});

describe('ajuste do dia', () => {
  it('fatigado ou dor muscular ≥ 4 hoje → −1 série', () => {
    const ajuste = (estado: 'pronto' | 'recuperando' | 'fatigado', nota: 3 | 4, sessao = 'hoje') =>
      ajusteDoDia({ musculo: 'peito', estado, dores: [dor(sessao, 'peito', nota), dor('hoje', 'costas', 5)], sessao_id: 'hoje' });
    expect(ajuste('fatigado', 3)).toEqual({ series: -1, motivo: 'fatigado' });
    expect(ajuste('pronto', 4)).toEqual({ series: -1, motivo: 'dor_muscular' });
    expect(ajuste('recuperando', 3)).toEqual({ series: 0, motivo: null });
    expect(ajuste('pronto', 4, 'ontem')).toEqual({ series: 0, motivo: null });
  });
});
