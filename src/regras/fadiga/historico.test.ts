import { describe, expect, it } from 'vitest';
import { cargasDoMusculo, montarHistorico } from './historico';
import { e1rm, estimarRir } from './series';
import { DIA, EXERCICIOS, dados, historico, ms, prioridade, vezes } from './montagem.fixture';

describe('montarHistorico', () => {
  it('soma por músculo, com o secundário pela metade, e marca a série principal', () => {
    const h = historico([{ inicio: ms(2), series: [['supino', 60, 8, 5], ...vezes(3, 'supino', 60, 8, 1), ['triceps', 20, 10, 2]] }]);
    const [peito] = cargasDoMusculo(h, 'peito', ms(3));
    expect(peito).toMatchObject({ series_uteis: 3, fadiga: 3.5, serie_principal_id: 's1-02', sessao_id: 's1' });
    const [triceps] = cargasDoMusculo(h, 'triceps', ms(3));
    expect(triceps).toMatchObject({ series_uteis: 2.5, fadiga: 2.75, serie_principal_id: 's1-05' });
    expect(cargasDoMusculo(h, 'costas', ms(3))).toEqual([]);
  });
  it('ignora excluídas, órfãs, sem repetição e exercício desconhecido; ordena por horário', () => {
    const d = dados([
      { inicio: ms(5), series: vezes(1, 'supino', 60, 8, 1) },
      { inicio: ms(2), series: [['supino', 60, 8, 1, { excluido: true }], ['supino', 60, 0, 0], ['nada', 1, 1, 1], ['crucifixo', 9, 9, 1]] },
      { inicio: ms(3), series: vezes(1, 'supino', 60, 8, 1), sessao: { excluido: true } },
      { inicio: ms(4), series: [['supino', 60, 8, 1, { sessao_id: 'sumiu' }]] },
    ]);
    const antes = JSON.stringify(d);
    const h = montarHistorico({ ...d, exercicios: EXERCICIOS });
    expect(JSON.stringify(d)).toBe(antes);
    expect(cargasDoMusculo(h, 'peito', ms(9)).map((c) => [c.sessao_id, c.series_uteis])).toEqual([['s2', 1], ['s1', 1]]);
    const invertido = montarHistorico({ sessoes: [...d.sessoes].reverse(), series: [...d.series].reverse(), exercicios: EXERCICIOS });
    expect(cargasDoMusculo(invertido, 'peito', ms(9))).toEqual(cargasDoMusculo(h, 'peito', ms(9)));
  });
  it('exercício excluído continua valendo no histórico', () => {
    const d = dados([{ inicio: ms(2), series: vezes(1, 'supino', 60, 8, 1) }]);
    const h = montarHistorico({ ...d, exercicios: EXERCICIOS.map((e) => ({ ...e, excluido: true })) });
    expect(cargasDoMusculo(h, 'peito', ms(9))).toHaveLength(1);
  });
  it('usa o teto do músculo; prioridade excluída não vale', () => {
    const treino = [{ inicio: ms(2), series: vezes(6, 'supino', 60, 8, 1) }];
    const h = historico(treino, { prioridades: [prioridade('peito', { teto_sessao: 4 })] });
    expect(cargasDoMusculo(h, 'peito', ms(9))[0]?.fadiga).toBe(7);
    const sem = historico(treino, { prioridades: [prioridade('peito', { teto_sessao: 4, excluido: true })] });
    expect(cargasDoMusculo(sem, 'peito', ms(9))[0]?.fadiga).toBe(6);
  });
  it('RIR vazio: estima pela melhor marca dos 90 dias; marca velha ou futura não serve', () => {
    const marca = { inicio: ms(2), series: vezes(1, 'supino', 100, 10, 0) };
    const semRir = (dias: number) => ({ inicio: ms(2) + dias * DIA, series: vezes(1, 'supino', 100, 6, null) });
    const uteis = (h: ReturnType<typeof historico>) => cargasDoMusculo(h, 'peito', ms(400)).map((c) => [c.series_uteis, c.fadiga]);
    expect(uteis(historico([marca, semRir(10)]))).toEqual([[1, 1], [0, 0.5]]); // RIR 4 estimado
    expect(uteis(historico([marca, semRir(90)]))).toEqual([[1, 1], [1, 1]]); // só ela mesma: RIR 0
    expect(uteis(historico([marca, semRir(-1)]))).toEqual([[1, 1], [1, 1]]);
  });
  it('a melhor marca dos 90 dias é a mesma da busca direta', () => {
    const treinos = Array.from({ length: 80 }, (_, i) => ({
      inicio: ms(2) + i * 5 * DIA, series: vezes(1, 'supino', 60 + ((i * 37) % 50), 5 + (i % 6), i % 3 === 0 ? 1 : null),
    }));
    const h = historico(treinos);
    for (const s of h.sessoes) {
      const naJanela = h.sessoes.filter((o) => o.inicio_ms <= s.inicio_ms && o.inicio_ms > s.inicio_ms - 90 * DIA).flatMap((o) => o.series);
      const marca = Math.max(...naJanela.map((x) => e1rm(x.peso_kg, x.reps, x.rir ?? 0)));
      for (const x of s.series) expect(x.rir_usado).toBe(x.rir ?? estimarRir(x.peso_kg, x.reps, marca));
    }
  });
  it('10 anos sem RIR montam depressa', () => {
    const d = dados(Array.from({ length: 2000 }, (_, i) => ({ inicio: ms(2) + i * 2 * DIA, series: vezes(20, 'supino', 60, 8, null) })));
    const antes = performance.now();
    montarHistorico({ ...d, exercicios: EXERCICIOS });
    expect(performance.now() - antes).toBeLessThan(3000); // a busca direta leva muito mais
  });
  it('RIR vazio sem como estimar: não conta como útil, mas cobra fadiga inteira', () => {
    const h = historico([{ inicio: ms(2), series: vezes(1, 'supino', 0, 20, null) }]);
    expect(cargasDoMusculo(h, 'peito', ms(9))[0]).toMatchObject({ series_uteis: 0, fadiga: 1, ultima_util_ms: null, serie_principal_id: null });
  });
  it('data inválida lança RangeError', () => {
    expect(() => historico([{ inicio: ms(2), series: [], sessao: { inicio: 'x' } }])).toThrow(RangeError);
    expect(() => historico([{ inicio: ms(2), series: [['supino', 1, 1, 1, { feita_em: 'x' }]] }])).toThrow(RangeError);
  });
});
