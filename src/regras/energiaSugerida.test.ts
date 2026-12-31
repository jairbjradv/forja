import { describe, expect, it } from 'vitest';
import { sugerirEnergia, type SerieParaEnergia, type SessaoParaEnergia } from './energiaSugerida';

const quando = (dia: number, min = 0): string => new Date(Date.UTC(2026, 10, dia, 12, min)).toISOString();

function sessao(id: string, dia: number, extras: Partial<SessaoParaEnergia> = {}): SessaoParaEnergia {
  return { id, inicio: quando(dia), treino_id: 'a', reduzir_5: false, excluido: false, ...extras };
}

/** Séries válidas de um exercício: [peso, reps][]. */
function series(sessao_id: string, exercicio_id: string, ...cargas: [number, number][]): SerieParaEnergia[] {
  return cargas.map(([peso_kg, reps], i) => ({
    id: `${sessao_id}-${exercicio_id}-${String(i)}`,
    sessao_id,
    exercicio_id,
    tipo: 'valida',
    peso_kg,
    reps,
    feita_em: quando(1, i),
    excluido: false,
  }));
}

const ontem = sessao('ontem', 2);
const hoje = sessao('hoje', 9);

/** Um exercício por letra: '+' subiu, '-' caiu, '=' manteve (contra 50 kg × 10). */
function sugerir(tendencias: string) {
  const reps = { '+': 11, '-': 9, '=': 10 } as const;
  const todas = Array.from(tendencias).flatMap((t, i) => [
    ...series('ontem', `e${String(i)}`, [50, 10]),
    ...series('hoje', `e${String(i)}`, [50, reps[t as keyof typeof reps]]),
  ]);
  return sugerirEnergia({ sessao_atual: hoje, sessoes: [ontem, hoje], series: todas });
}

describe('sugerirEnergia', () => {
  it.each([
    ['++=', 5],
    ['++-', 5],
    ['+==', 4],
    ['+=', 4],
    ['===', 3],
    ['-==', 2],
    ['+-', 2],
    ['+-=', 2],
    ['--=', 1],
    ['-', 1],
  ])('exercícios %s → nota %d', (tendencias, nota) => {
    expect(sugerir(tendencias)).toBe(nota);
  });

  function comparar(antes: [number, number][], agora: [number, number][]) {
    return sugerirEnergia({
      sessao_atual: hoje,
      sessoes: [ontem, hoje],
      series: [...series('ontem', 'e', ...antes), ...series('hoje', 'e', ...agora)],
    });
  }

  it('a carga vale antes das repetições', () => {
    expect(comparar([[50, 12]], [[52.5, 8]])).toBe(5);
    expect(comparar([[50, 8]], [[47.5, 12]])).toBe(1);
  });

  it('compara série a série pelo saldo; série a mais não conta', () => {
    expect(comparar([[50, 10], [50, 10], [50, 10]], [[50, 10], [50, 8], [50, 6]])).toBe(1);
    expect(comparar([[50, 10], [50, 10]], [[50, 11], [50, 9]])).toBe(3);
    expect(comparar([[50, 10]], [[50, 10], [20, 5]])).toBe(3);
  });

  it('usa a última vez do MESMO treino com série válida', () => {
    const todas = [
      ...series('velha', 'e', [80, 10]),
      ...series('ontem', 'e', [50, 10]),
      ...series('outro', 'e', [90, 10]),
      ...series('hoje', 'e', [60, 10]),
    ];
    const sessoes = [sessao('velha', 1), ontem, sessao('vazia', 5), sessao('outro', 6, { treino_id: 'b' }), hoje];
    expect(sugerirEnergia({ sessao_atual: hoje, sessoes, series: todas })).toBe(5);
  });

  it('pula sessão excluída, com Reduzir, de deload e futura', () => {
    const todas = ['ontem', 'excluida', 'reduzida', 'leve', 'futura', 'hoje'].flatMap((id) =>
      series(id, 'e', [id === 'ontem' ? 50 : id === 'hoje' ? 50 : 90, 10]),
    );
    const sessoes = [
      ontem,
      sessao('excluida', 3, { excluido: true }),
      sessao('reduzida', 4, { reduzir_5: true }),
      sessao('leve', 5),
      sessao('futura', 12),
      hoje,
    ];
    expect(sugerirEnergia({ sessao_atual: hoje, sessoes, series: todas, ignorar: new Set(['leve']) })).toBe(3);
  });

  it('sem histórico, sem exercício em comum ou sem válidas hoje: sem sugestão', () => {
    const atual = series('hoje', 'e', [50, 10]);
    expect(sugerirEnergia({ sessao_atual: hoje, sessoes: [hoje], series: atual })).toBeNull();
    const outro = [...series('ontem', 'x', [50, 10]), ...atual];
    expect(sugerirEnergia({ sessao_atual: hoje, sessoes: [ontem, hoje], series: outro })).toBeNull();
    expect(sugerirEnergia({ sessao_atual: hoje, sessoes: [ontem, hoje], series: series('ontem', 'e', [50, 10]) })).toBeNull();
  });

  it('não conta aquecimento, preparo, série excluída nem com 0 repetição', () => {
    const lixo = series('hoje', 'e', [200, 10], [200, 10], [200, 10], [200, 0]).map((s, i) => ({
      ...s,
      id: `lixo-${String(i)}`,
      tipo: i === 0 ? ('aquecimento' as const) : i === 1 ? ('preparo' as const) : ('valida' as const),
      excluido: i === 2,
    }));
    const todas = [...series('ontem', 'e', [50, 10]), ...lixo, ...series('hoje', 'e', [50, 10])];
    expect(sugerirEnergia({ sessao_atual: hoje, sessoes: [ontem, hoje], series: todas })).toBe(3);
  });

  it('não sugere em sessão com Reduzir ou de deload', () => {
    const todas = [...series('ontem', 'e', [50, 10]), ...series('hoje', 'e', [60, 10])];
    const base = { sessoes: [ontem, hoje], series: todas };
    expect(sugerirEnergia({ ...base, sessao_atual: { ...hoje, reduzir_5: true } })).toBeNull();
    expect(sugerirEnergia({ ...base, sessao_atual: hoje, ignorar: new Set(['hoje']) })).toBeNull();
  });
});
