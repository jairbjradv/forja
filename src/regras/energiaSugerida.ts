/**
 * Nota de energia sugerida ao finalizar o treino: compara cada exercício com a última vez
 * que o mesmo treino foi feito. Só sugestão: a tela não marca nada, a pessoa usa ou escolhe outra.
 */
import type { Nota, Serie, Sessao } from '../dados/tipos';

export type SessaoParaEnergia = Pick<Sessao, 'id' | 'inicio' | 'treino_id' | 'reduzir_5' | 'excluido'>;
export type SerieParaEnergia = Pick<
  Serie,
  'id' | 'sessao_id' | 'exercicio_id' | 'tipo' | 'peso_kg' | 'reps' | 'feita_em' | 'excluido'
>;

export interface EntradaEnergiaSugerida {
  readonly sessao_atual: Pick<Sessao, 'id' | 'inicio' | 'treino_id' | 'reduzir_5'>;
  readonly sessoes: readonly SessaoParaEnergia[];
  readonly series: readonly SerieParaEnergia[];
  /** Sessões em que a queda foi escolhida (deload): não sugerem nem servem de comparação. */
  readonly ignorar?: ReadonlySet<string>;
}

/** Válidas com repetição, por exercício, na ordem em que foram feitas. */
function validasPorExercicio(series: readonly SerieParaEnergia[], sessaoId: string): Map<string, SerieParaEnergia[]> {
  const validas = series
    .filter((s) => s.sessao_id === sessaoId && !s.excluido && s.tipo === 'valida' && s.reps > 0)
    .sort((a, b) => a.feita_em.localeCompare(b.feita_em) || a.id.localeCompare(b.id));
  const porExercicio = new Map<string, SerieParaEnergia[]>();
  for (const s of validas) porExercicio.set(s.exercicio_id, [...(porExercicio.get(s.exercicio_id) ?? []), s]);
  return porExercicio;
}

/** 1 subiu, -1 caiu, 0 igual: série a série (carga; com a mesma carga, repetições), pelo saldo. */
function tendencia(atual: readonly SerieParaEnergia[], anterior: readonly SerieParaEnergia[]): number {
  let saldo = 0;
  atual.forEach((serie, i) => {
    const antes = anterior[i];
    if (antes !== undefined) saldo += Math.sign(serie.peso_kg - antes.peso_kg || serie.reps - antes.reps);
  });
  return Math.sign(saldo);
}

/**
 * 5 = subiu na maioria; 4 = subiu em alguns sem cair em nenhum; 3 = manteve;
 * 2 = caiu em alguns; 1 = caiu na maioria; null = nada para comparar.
 */
export function sugerirEnergia({ sessao_atual, sessoes, series, ignorar }: EntradaEnergiaSugerida): Nota | null {
  if (sessao_atual.reduzir_5 || ignorar?.has(sessao_atual.id) === true) return null;
  const limite = Date.parse(sessao_atual.inicio);
  const anteriores = sessoes
    .filter(
      (s) =>
        !s.excluido &&
        !s.reduzir_5 &&
        s.id !== sessao_atual.id &&
        s.treino_id === sessao_atual.treino_id &&
        Date.parse(s.inicio) < limite &&
        ignorar?.has(s.id) !== true,
    )
    .sort((a, b) => Date.parse(b.inicio) - Date.parse(a.inicio) || b.id.localeCompare(a.id));
  // "A última vez que foi feito": sessão aberta sem nenhuma válida não conta.
  const anterior = anteriores.find((s) => validasPorExercicio(series, s.id).size > 0);
  if (anterior === undefined) return null;

  const antes = validasPorExercicio(series, anterior.id);
  const tendencias = [...validasPorExercicio(series, sessao_atual.id)].flatMap(([id, atual]) => {
    const base = antes.get(id);
    return base === undefined ? [] : [tendencia(atual, base)];
  });
  if (tendencias.length === 0) return null;
  const subiram = tendencias.filter((t) => t > 0).length;
  const cairam = tendencias.filter((t) => t < 0).length;
  if (subiram * 2 > tendencias.length) return 5;
  if (cairam * 2 > tendencias.length) return 1;
  if (cairam > 0) return 2;
  return subiram > 0 ? 4 : 3;
}
