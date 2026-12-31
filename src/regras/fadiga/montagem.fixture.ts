/** Montagem de dados para os testes das regras de fadiga. Não entra no app (só os testes importam). */
import type { DorCheckin, Exercicio, GrupoMuscular, MusculoPrioridade, Serie, Sessao, Sugestao } from '../../dados/tipos';
import { montarHistorico, type Historico } from './historico';

const BASE = { atualizado_em: '2026-01-01T00:00:00.000Z', excluido: false } as const;
export const HORA = 3_600_000;
export const DIA = 24 * HORA;

/** Dia D de novembro de 2026 (dia 2 = segunda-feira), hora local de São Paulo (UTC−3). */
export function ms(dia: number, hora = 18, min = 0): number {
  return Date.UTC(2026, 10, dia, hora + 3, min);
}

export function exercicio(
  id: string,
  principais: Exercicio['musculos_principais'],
  secundarios: Exercicio['musculos_secundarios'] = [],
): Exercicio {
  return {
    ...BASE,
    id,
    catalogo_id: null,
    nome: id,
    equipamento: 'maquina',
    estabilidade: 'alta',
    incremento_kg: 2,
    musculos_principais: principais,
    musculos_secundarios: secundarios,
  };
}

export const EXERCICIOS = [
  exercicio('leg', ['quadriceps'], ['gluteos']),
  exercicio('extensora', ['quadriceps']),
  exercicio('supino', ['peito'], ['triceps', 'ombros']),
  exercicio('crucifixo', ['peito']),
  exercicio('triceps', ['triceps']),
  exercicio('esteira', ['outros']),
] as const;

/** [exercício, peso, reps, rir, extras] */
export type LinhaSerie = readonly [string, number, number, number | null, Partial<Serie>?];

export interface Treinou {
  readonly inicio: number;
  readonly series: readonly LinhaSerie[];
  readonly id?: string;
  readonly sessao?: Partial<Sessao>;
}

/** n séries iguais. */
export function vezes(n: number, ...linha: LinhaSerie): LinhaSerie[] {
  return Array.from({ length: n }, () => linha);
}

export function dados(treinos: readonly Treinou[]): { sessoes: Sessao[]; series: Serie[] } {
  const sessoes: Sessao[] = [];
  const series: Serie[] = [];
  treinos.forEach((t, i) => {
    const id = t.id ?? `s${String(i + 1)}`;
    sessoes.push({
      ...BASE,
      id,
      treino_id: 't',
      inicio: new Date(t.inicio).toISOString(),
      fim: null,
      sono: null,
      energia: null,
      estresse: null,
      dor_articular: null,
      reduzir_5: false,
      pulou_checkin: false,
      so_cansaco: null,
      ...t.sessao,
    });
    t.series.forEach(([exercicio_id, peso_kg, reps, rir, extra], j) => {
      series.push({
        ...BASE,
        id: `${id}-${String(j + 1).padStart(2, '0')}`,
        sessao_id: id,
        exercicio_id,
        tipo: 'valida',
        peso_kg,
        reps,
        rir,
        feita_em: new Date(t.inicio + (j + 1) * 60_000).toISOString(),
        ...extra,
      });
    });
  });
  return { sessoes, series };
}

export function historico(
  treinos: readonly Treinou[],
  extra: { prioridades?: readonly MusculoPrioridade[]; sugestoes?: readonly Sugestao[] } = {},
): Historico {
  return montarHistorico({ ...dados(treinos), exercicios: EXERCICIOS, ...extra });
}

export function prioridade(musculo: GrupoMuscular, extra: Partial<MusculoPrioridade> = {}): MusculoPrioridade {
  return { ...BASE, id: `p-${musculo}`, musculo, nivel: 'desenvolvimento', meta_semanal: 8, mvr: null, teto_sessao: 6, ...extra };
}

export function sugestaoDeload(sessao_id: string, aceita: boolean | null, extra: Partial<Sugestao> = {}): Sugestao {
  return { ...BASE, id: `d-${sessao_id}`, sessao_id, musculo: null, tipo: 'deload', aceita, ...extra };
}

export function dor(sessao_id: string, musculo: GrupoMuscular, nota: DorCheckin['nota']): DorCheckin {
  return { ...BASE, id: `dor-${sessao_id}-${musculo}`, sessao_id, musculo, nota };
}
