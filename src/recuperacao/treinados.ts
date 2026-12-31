/** Que músculos cada sessão treinou, e a dor que ficou do último treino de cada um. */
import type { DorCheckin, Exercicio, GrupoMuscular, Serie, Sessao } from '../dados/tipos';
import { ajusteDoDia } from '../regras/fadiga';

/** Músculos principais trabalhados em cada sessão (série ativa, com repetição, que não é aquecimento). */
export function musculosPorSessao(
  series: readonly Serie[],
  exercicios: readonly Exercicio[],
): ReadonlyMap<string, ReadonlySet<GrupoMuscular>> {
  const principais = new Map(exercicios.map((e) => [e.id, e.musculos_principais]));
  const porSessao = new Map<string, Set<GrupoMuscular>>();
  for (const s of series) {
    if (s.excluido || s.tipo === 'aquecimento' || s.reps === 0) continue;
    const musculos = porSessao.get(s.sessao_id) ?? new Set<GrupoMuscular>();
    for (const musculo of principais.get(s.exercicio_id) ?? []) if (musculo !== 'outros') musculos.add(musculo);
    porSessao.set(s.sessao_id, musculos);
  }
  return porSessao;
}

/** Músculos que terminaram o último treino deles (antes de `atual`) com dor 4 ou 5. */
export function musculosDoloridos(entrada: {
  readonly atual: Pick<Sessao, 'id' | 'inicio'>;
  readonly musculos: readonly GrupoMuscular[];
  readonly sessoes: readonly Sessao[];
  readonly series: readonly Serie[];
  readonly exercicios: readonly Exercicio[];
  readonly dores: readonly DorCheckin[];
}): GrupoMuscular[] {
  const { atual, musculos, sessoes, series, exercicios, dores } = entrada;
  const treinados = musculosPorSessao(series, exercicios);
  const anteriores = sessoes
    .filter((s) => !s.excluido && s.id !== atual.id && s.inicio < atual.inicio)
    .sort((a, b) => b.inicio.localeCompare(a.inicio));
  return musculos.filter((musculo) => {
    const ultima = anteriores.find((s) => treinados.get(s.id)?.has(musculo));
    if (ultima === undefined) return false;
    return ajusteDoDia({ musculo, estado: 'pronto', sessao_id: ultima.id, dores }).series < 0;
  });
}
