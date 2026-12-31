import { describe, expect, it } from 'vitest';
import type { MusculoPrioridade, Sessao } from '../../dados/tipos';
import { compararSeries, comparacoesDoMusculo, progrediuNoPeriodo } from './desempenho';
import { historico, ms, prioridade, sugestaoDeload, vezes, type Treinou } from './montagem.fixture';
import { avaliarAlertas } from './alertas';
import { avaliarVolume } from './volume';

const BOM = { dor_articular: 1, energia: 4 } as const;
const s = (peso_kg: number, reps: number, rir: number) => ({ peso_kg, reps, rir });

describe('comparação entre sessões', () => {
  it.each([
    [s(102, 8, 1), s(100, 8, 1), true],
    [s(100, 10, 0), s(100, 8, 2), true], // mesmo e1RM, mais repetições com a mesma carga
    [s(100, 8, 1), s(100, 8, 1), false],
    [s(100, 7, 1), s(100, 8, 1), false],
    [s(110, 4, 0), s(100, 8, 1), false],
    [s(0, 12, 1), s(0, 10, 1), true],
  ])('%o contra %o → progrediu %s', (a, b, esperado) => {
    expect(compararSeries(a, b)?.progrediu).toBe(esperado);
  });
  it('sem carga contra com carga não se compara; sem carga usa as repetições', () => {
    expect(compararSeries(s(0, 10, 0), s(10, 10, 0))).toBeNull();
    expect(compararSeries(s(10, 10, 0), s(0, 10, 0))).toBeNull();
    expect(compararSeries(s(0, 0, 0), s(0, 30, 0))?.variacao).toBeCloseTo(-0.5, 10);
  });
  it('usa a primeira útil, pula Reduzir 5%, RIR vazio e exercício em que o músculo é secundário', () => {
    const h = historico([
      { inicio: ms(2), series: [['supino', 60, 8, 1]] },
      { inicio: ms(3), series: [['supino', 57, 8, 1]], sessao: { reduzir_5: true } },
      { inicio: ms(4), series: [['supino', 90, 8, null]] },
      { inicio: ms(5), series: [['supino', 40, 8, 5], ['supino', 62, 8, 1], ['supino', 50, 8, 1]] },
    ]);
    const c = comparacoesDoMusculo(h, 'peito', ms(9));
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ sessao_id: 's4', progrediu: true });
    expect(comparacoesDoMusculo(h, 'triceps', ms(9))).toEqual([]);
  });
  it('mais de 28 dias depois não compara: a sessão atual vira a nova base', () => {
    const em = (dia: number, peso: number) => ({ inicio: ms(dia), series: [['crucifixo', peso, 10, 1]] as const });
    const c = (...t: Treinou[]) => comparacoesDoMusculo(historico(t), 'peito', ms(90)).map((x) => [x.sessao_id, x.progrediu]);
    expect(c(em(2, 30), em(30, 20))).toEqual([['s2', false]]);
    expect(c(em(2, 30), em(31, 20), em(33, 22))).toEqual([['s3', true]]);
  });
  it('metade dos exercícios basta; sem comparação → null', () => {
    const h = historico([
      { inicio: ms(2), series: [['supino', 60, 8, 1], ['crucifixo', 20, 10, 1]] },
      { inicio: ms(9), series: [['supino', 62, 8, 1], ['crucifixo', 20, 10, 1]] },
    ]);
    const c = comparacoesDoMusculo(h, 'peito', ms(20));
    expect(progrediuNoPeriodo(c, ms(9, 0), ms(16, 0))).toBe(true);
    expect(progrediuNoPeriodo(c, ms(2, 0), ms(9, 0))).toBeNull();
  });
});

/** Semanas de peito (segunda e quinta); `pesos[i]` = carga da semana i (ou [segunda, quinta]). Avaliação na segunda seguinte. */
function semanas(pesos: readonly (number | readonly [number, number])[], porSessao: readonly number[], checkin: Partial<Sessao> = BOM): Treinou[] {
  return pesos.flatMap((peso, i) =>
    [2, 5].map((d, j) => ({
      inicio: ms(d + 7 * i),
      series: vezes(porSessao[i] ?? 5, 'crucifixo', typeof peso === 'number' ? peso : (peso[j] ?? 0), 10, 1),
      sessao: checkin,
    })),
  );
}
const avaliar = (treinos: readonly Treinou[], extra: Partial<MusculoPrioridade> = {}, semana = 2, sug: Parameters<typeof historico>[1] = {}) =>
  avaliarVolume(historico(treinos, sug), prioridade('peito', extra), ms(2 + 7 * semana, 17));

/** Progrediu na 2ª semana (quinta contra segunda). */
const PROGRIDE = semanas([20, 20], [5, 5]).map((t, i) => (i === 3 ? { ...t, series: vezes(5, 'crucifixo', 22, 10, 1) } : t));

describe('fluxograma de volume (seção 6)', () => {
  it('progrediu e tudo controlado → +1 série e MVR sobe', () => {
    expect(avaliar(PROGRIDE)).toEqual({
      acao: 'aumentar', motivo: 'progrediu', series_semana: 10, volume_sugerido: 11, meta_semanal: 11, mvr: 10,
    });
  });
  it('abaixo do maior volume registrado o MVR não muda; a meta não desce ao aumentar', () => {
    expect(avaliar(PROGRIDE, { nivel: 'foco', mvr: 14, meta_semanal: 15 })).toMatchObject({ acao: 'aumentar', volume_sugerido: 11, meta_semanal: 15, mvr: 14 });
  });
  it('não progrediu → manter, sem mexer em nada', () => {
    const t = PROGRIDE.map((x, i) => (i === 3 ? { ...x, series: vezes(5, 'crucifixo', 20, 10, 1) } : x)).slice(2);
    expect(avaliar(t, { meta_semanal: 9, mvr: 9 })).toEqual({
      acao: 'manter', motivo: 'sem_progresso', series_semana: 10, volume_sugerido: 9, meta_semanal: 9, mvr: 9,
    });
  });
  it('dor articular acima de 2 em um check-in → manter e recuperar', () => {
    const t = PROGRIDE.map((x, i) => (i === 2 ? { ...x, sessao: { ...BOM, dor_articular: 3 as const } } : x));
    expect(avaliar(t)).toMatchObject({ acao: 'manter', motivo: 'dor_articular', mvr: null });
  });
  it('energia média abaixo de 3 → manter; exatamente 3 passa', () => {
    const com = (a: 2 | 3, b: 3 | 4) => PROGRIDE.map((x, i) => ({ ...x, sessao: { ...BOM, energia: i === 2 ? a : b } }));
    expect(avaliar(com(2, 3))).toMatchObject({ acao: 'manter', motivo: 'energia_baixa' });
    expect(avaliar(com(2, 4))).toMatchObject({ acao: 'aumentar' });
  });
  it('sem resposta de dor ou de energia na semana → manter até ter check-in', () => {
    for (const checkin of [{}, { energia: 4 }, { dor_articular: 1 }] as const) {
      expect(avaliar(PROGRIDE.map((x) => ({ ...x, sessao: checkin })))).toMatchObject({ acao: 'manter', motivo: 'sem_checkin' });
    }
  });
  it('sem com o que comparar → manter', () => {
    expect(avaliar(semanas([20], [5]).slice(0, 1), {}, 1)).toMatchObject({ acao: 'manter', motivo: 'sem_comparacao' });
    expect(avaliar([])).toMatchObject({ acao: 'manter', motivo: 'sem_comparacao', series_semana: 0 });
  });
  it('Desenvolvimento para em 12; Foco continua', () => {
    const t = PROGRIDE.map((x) => ({ ...x, series: x.series.concat(vezes(1, 'crucifixo', 20, 10, 1)) }));
    expect(avaliar(t, { meta_semanal: 12 })).toMatchObject({ acao: 'manter', motivo: 'topo_da_faixa', mvr: 12 });
    expect(avaliar(t, { nivel: 'foco', meta_semanal: 12 })).toMatchObject({ acao: 'aumentar', volume_sugerido: 13, meta_semanal: 13 });
  });
  it('manter sugere a meta, não o que foi feito: semana sem treino ou de deload', () => {
    expect(avaliar(PROGRIDE, { meta_semanal: 10 }, 3)).toMatchObject({ acao: 'manter', series_semana: 0, volume_sugerido: 10 });
    const t = semanas([20, 20], [5, 3]);
    expect(avaliar(t, { meta_semanal: 10 }, 2, { sugestoes: [sugestaoDeload('s3', true)] })).toMatchObject({
      acao: 'manter', series_semana: 6, volume_sugerido: 10, meta_semanal: 10,
    });
  });
  it('alerta de recuperação vindo de semanas anteriores impede aumentar', () => {
    const energias = [2, 2, 2, 4] as const;
    const t = PROGRIDE.map((x, i) => ({ ...x, sessao: { ...BOM, energia: energias[i] ?? 4 } }));
    expect(avaliar(t)).toMatchObject({ acao: 'manter', motivo: 'alerta_recuperacao', mvr: null });
  });
  it('deload sugerido por outro músculo parado também impede aumentar', () => {
    const t = PROGRIDE.map((x, i) => ({
      ...x, series: [...x.series, ['triceps', 20, 10, 1] as const], sessao: { ...BOM, so_cansaco: i === 3 },
    }));
    expect(avaliar(t)).toMatchObject({ acao: 'manter', motivo: 'alerta_recuperacao' });
  });
  it('Manutenção fica fora do fluxograma', () => {
    expect(avaliar(PROGRIDE, { nivel: 'manutencao' })).toBeNull();
  });
  it('semana de deload em andamento → manter', () => {
    expect(avaliar(PROGRIDE, {}, 2, { sugestoes: [sugestaoDeload('s4', true)] })).toMatchObject({ acao: 'manter', motivo: 'deload' });
  });
});

describe('redução com alerta de desempenho (seção 7)', () => {
  it('volta para o último volume em que progrediu', () => {
    // Semana 2 (8 séries) progrediu; semanas 3 e 4 (10 séries) paradas.
    expect(avaliar(semanas([20, [20, 22], 22, 22], [4, 4, 5, 5]), { meta_semanal: 10, mvr: 8 }, 4)).toEqual({
      acao: 'reduzir', motivo: 'alerta_desempenho', series_semana: 10, volume_sugerido: 8, meta_semanal: 8, mvr: 8,
    });
  });
  it('sai no máximo 2 e no mínimo 1 série por vez', () => {
    expect(avaliar(semanas([20, [20, 22], 22, 22], [2, 2, 5, 5]), { meta_semanal: 10 }, 4)).toMatchObject({ volume_sugerido: 8 });
    expect(avaliar(semanas([20, [20, 22], 22, 22], [6, 6, 5, 5]), { meta_semanal: 10 }, 4)).toMatchObject({ volume_sugerido: 9 });
  });
  it('nunca progrediu → −1; parte da meta, não do que foi feito; semana muito abaixo da meta → manter', () => {
    expect(avaliar(semanas([22, 22], [5, 5]), { meta_semanal: 8 })).toMatchObject({ acao: 'reduzir', volume_sugerido: 7, meta_semanal: 7 });
    expect(avaliar(semanas([22, 22], [4, 4]), { meta_semanal: 9 })).toMatchObject({ acao: 'reduzir', volume_sugerido: 8 });
    expect(avaliar(semanas([22, 22], [4, 4]), { meta_semanal: 10 })).toMatchObject({
      acao: 'manter', motivo: 'abaixo_da_meta', volume_sugerido: 10, meta_semanal: 10,
    });
    const uma = [2, 9, 16].map((d) => ({ inicio: ms(d), series: vezes(1, 'crucifixo', 20, 10, 1) }));
    expect(avaliar(uma, {}, 3)).toMatchObject({ acao: 'manter', motivo: 'abaixo_da_meta', volume_sugerido: 8 });
    expect(avaliar(uma, { meta_semanal: 1 }, 3)).toMatchObject({ acao: 'manter', motivo: 'sem_progresso' });
  });
});

describe('alertas calculados uma vez só', () => {
  const semana = (dia: number, peso: number) => ({
    inicio: ms(dia),
    series: vezes(8, 'supino', peso, 10, 1),
    sessao: { dor_articular: 1, energia: 4 } as const,
  });

  it.each([
    ['progrediu', [50, 52.5]],
    ['caiu', [52.5, 50]],
  ])('%s: mesmo resultado com os alertas passados', (_nome, [antes = 0, depois = 0]) => {
    const h = historico([semana(2, antes), semana(9, depois)]);
    const agora = ms(16);
    const alertas = avaliarAlertas(h, agora);
    expect(avaliarVolume(h, prioridade('peito'), agora, alertas)).toEqual(avaliarVolume(h, prioridade('peito'), agora));
  });

  it('usa os alertas recebidos em vez de recalcular', () => {
    const h = historico([semana(2, 50), semana(9, 52.5)]);
    const alertas = { ...avaliarAlertas(h, ms(16)), recuperacao: true };
    expect(avaliarVolume(h, prioridade('peito'), ms(16), alertas)?.motivo).toBe('alerta_recuperacao');
  });
});
