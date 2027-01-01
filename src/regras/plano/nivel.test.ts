import { describe, expect, it } from 'vitest';
import json from '../../catalogo/catalogo.json';
import type { EntradaCatalogo } from '../../catalogo/converter';
import type { Exercicio, TreinoExercicio } from '../../dados/tipos';
import { calcularTrocas, linhaTrocada, motivoParaSubir, type EntradaDoNivel, type LinhaParaTroca } from './nivel';

const catalogo = json as readonly EntradaCatalogo[];
const DIA = 24 * 60 * 60 * 1000;
const AGORA = new Date('2026-12-14T15:00:00.000Z');
const ha = (dias: number) => new Date(AGORA.getTime() - dias * DIA).toISOString();

interface Cenario {
  readonly diasNoNivel?: number;
  /** Carga de cada vez, da mais antiga à mais nova, por exercício. */
  readonly cargas?: Readonly<Record<string, readonly number[]>>;
  readonly perfil?: Partial<EntradaDoNivel['perfil']>;
  readonly reduzir?: boolean;
}

function cenario({ diasNoNivel = 40, cargas = { e1: [40] }, perfil = {}, reduzir = false }: Cenario = {}): EntradaDoNivel {
  const vezes = Math.max(...Object.values(cargas).map((c) => c.length));
  const sessoes = Array.from({ length: vezes }, (_, i) => ({
    id: `s${String(i)}`,
    treino_id: 't1',
    inicio: ha(vezes - i),
    reduzir_5: reduzir,
    excluido: false,
  }));
  const series = Object.entries(cargas).flatMap(([exercicio_id, pesos]) =>
    pesos.map((peso_kg, i) => ({
      sessao_id: `s${String(i)}`,
      exercicio_id,
      tipo: 'valida' as const,
      peso_kg,
      reps: 8,
      rir: 2,
      excluido: false,
    })),
  );
  return {
    perfil: { nivel_plano: 1, inicio_nivel: ha(diasNoNivel), adiado_em: null, treinos_do_plano: ['t1'], ...perfil },
    sessoes,
    series,
    agora: AGORA,
  };
}

const PARADA = [40, 42, 42, 42, 42];
const SUBINDO = [40, 42, 44, 46, 48];

describe('motivoParaSubir', () => {
  it('cerca de 3 meses no nível, com treino feito', () => {
    expect(motivoParaSubir(cenario({ diasNoNivel: 90 }))).toBe('tempo');
    expect(motivoParaSubir(cenario({ diasNoNivel: 89 }))).toBeNull();
  });

  it('sem treino do plano neste nível não pergunta', () => {
    expect(motivoParaSubir({ ...cenario({ diasNoNivel: 120 }), sessoes: [] })).toBeNull();
    expect(motivoParaSubir(cenario({ diasNoNivel: 120, perfil: { treinos_do_plano: ['outro'] } }))).toBeNull();
  });

  it('antes dos 3 meses, se a carga parou em metade dos exercícios', () => {
    expect(motivoParaSubir(cenario({ cargas: { e1: PARADA, e2: PARADA } }))).toBe('carga');
    expect(motivoParaSubir(cenario({ cargas: { e1: PARADA, e2: SUBINDO } }))).toBe('carga');
    expect(motivoParaSubir(cenario({ cargas: { e1: SUBINDO, e2: SUBINDO } }))).toBeNull();
    expect(motivoParaSubir(cenario({ cargas: { e1: PARADA, e2: SUBINDO, e3: SUBINDO } }))).toBeNull();
  });

  it('a carga parada precisa de 4 semanas de nível, 4 vezes feitas e 2 exercícios', () => {
    const paradas = { e1: PARADA, e2: PARADA };
    expect(motivoParaSubir(cenario({ cargas: paradas, diasNoNivel: 27 }))).toBeNull();
    expect(motivoParaSubir(cenario({ cargas: { e1: [40, 40, 40], e2: [40, 40, 40] } }))).toBeNull();
    expect(motivoParaSubir(cenario({ cargas: { e1: PARADA } }))).toBeNull();
  });

  it('dias de Reduzir 5% não contam como carga parada', () => {
    expect(motivoParaSubir(cenario({ cargas: { e1: PARADA, e2: PARADA }, reduzir: true }))).toBeNull();
  });

  it('sem peso, vale o número de repetições', () => {
    expect(motivoParaSubir(cenario({ cargas: { e1: [0, 0, 0, 0], e2: [0, 0, 0, 0] } }))).toBe('carga');
  });

  it('não pergunta no nível 3, sem treino montado, nem logo depois de um "Agora não"', () => {
    const tresMeses = { diasNoNivel: 100 };
    expect(motivoParaSubir(cenario({ ...tresMeses, perfil: { nivel_plano: 3 } }))).toBeNull();
    expect(motivoParaSubir(cenario({ ...tresMeses, perfil: { treinos_do_plano: [] } }))).toBeNull();
    expect(motivoParaSubir(cenario({ ...tresMeses, perfil: { adiado_em: ha(27) } }))).toBeNull();
    expect(motivoParaSubir(cenario({ ...tresMeses, perfil: { adiado_em: ha(28) } }))).toBe('tempo');
  });
});

describe('calcularTrocas', () => {
  const linha = (id: string, catalogo_id: string | null, treino_id = 't1'): LinhaParaTroca => ({
    id,
    treino_id,
    catalogo_id,
    alternativa_catalogo_id: null,
  });
  const pares = (...args: Parameters<typeof calcularTrocas>) => calcularTrocas(...args).map((t) => [t.de.i, t.para.i]);

  it('troca pelo exercício do nível novo no mesmo padrão de movimento', () => {
    const trocas = calcularTrocas([linha('a', 'f008'), linha('b', 'f022')], 2, 'tanto_faz', catalogo);
    expect(trocas.map((t) => [t.ligacao_id, t.de.i, t.para.i])).toEqual([
      ['a', 'f008', 'f004'],
      ['b', 'f022', 'f023'],
    ]);
    expect(pares([linha('a', 'f004')], 3, 'tanto_faz', catalogo)).toEqual([['f004', 'f001']]);
  });

  it('não se afasta do equipamento preferido', () => {
    expect(pares([linha('a', 'f008')], 2, 'maquina', catalogo)).toEqual([['f008', 'f006']]);
    // Não há supino reto de máquina no nível 3: fica como está.
    expect(pares([linha('a', 'f006')], 3, 'maquina', catalogo)).toEqual([]);
  });

  it('não repete exercício dentro do treino (nem o alternativo)', () => {
    const linhas = [linha('a', 'f008'), { ...linha('b', 'f009'), alternativa_catalogo_id: 'f004' }];
    expect(pares(linhas, 2, 'tanto_faz', catalogo)).toEqual([
      ['f008', 'f006'],
      ['f009', 'f005'],
    ]);
  });

  it('não põe um segundo leg press no treino', () => {
    // Do nível 2 para o 3, a pressão de pernas viraria um leg press.
    expect(pares([linha('a', 'f146')], 3, 'tanto_faz', catalogo)).toEqual([['f146', 'f144']]);
    expect(pares([linha('a', 'f146'), linha('b', 'f131')], 3, 'tanto_faz', catalogo)).not.toContainEqual(['f146', 'f144']);
  });

  it('ignora o que não é da lista curada e o que já está no nível', () => {
    expect(pares([linha('a', null), linha('b', 'f117'), linha('c', 'x'), linha('d', 'f001')], 2, 'tanto_faz', catalogo)).toEqual(
      [],
    );
  });
});

describe('linhaTrocada', () => {
  const exercicio = (id: string, musculo: 'peito' | 'costas', excluido = false): Exercicio => ({
    id,
    atualizado_em: AGORA.toISOString(),
    excluido,
    catalogo_id: null,
    nome: id,
    equipamento: 'maquina',
    estabilidade: 'alta',
    incremento_kg: 2.5,
    musculos_principais: [musculo],
    musculos_secundarios: [],
  });
  const antiga: TreinoExercicio = {
    id: 'l',
    atualizado_em: AGORA.toISOString(),
    excluido: false,
    treino_id: 't',
    exercicio_id: 'velho',
    ordem: 2,
    series_planejadas: 3,
    reps_min: 8,
    reps_max: 12,
    descanso_s: 90,
    alternativa_id: 'alt',
    observacao: 'banco no furo 4',
  };
  const novo = exercicio('novo', 'peito');

  it('troca o exercício, tira a anotação e mantém o resto', () => {
    expect(linhaTrocada(antiga, novo, exercicio('alt', 'peito'))).toEqual({
      ...antiga,
      exercicio_id: 'novo',
      observacao: null,
    });
  });

  it.each([
    ['é o próprio exercício novo', { ...antiga, alternativa_id: 'novo' }, exercicio('novo', 'peito')],
    ['é de outro músculo', antiga, exercicio('alt', 'costas')],
    ['foi excluído', antiga, exercicio('alt', 'peito', true)],
    ['não existe mais', antiga, undefined],
  ])('o alternativo sai se %s', (_caso, linha, alternativa) => {
    expect(linhaTrocada(linha, novo, alternativa).alternativa_id).toBeNull();
  });
});
