/** O plano de um exercício dentro do treino (faixa de repetições, descanso…) e como mostrá-lo. */
import type { TreinoExercicio } from '../../dados/tipos';

export type PlanoExtra = Pick<TreinoExercicio, 'reps_min' | 'reps_max' | 'descanso_s' | 'alternativa_id' | 'observacao'>;

/** Exercício recém-posto no treino: só as séries; o resto a pessoa ajusta depois. */
export const PLANO_VAZIO: PlanoExtra = {
  reps_min: null,
  reps_max: null,
  descanso_s: null,
  alternativa_id: null,
  observacao: null,
};

/** "3×6–9"; sem faixa, "3 séries"; sem séries planejadas, "6–9 reps" ou nada. */
export function textoPlano(series: number, repsMin: number | null, repsMax: number | null): string {
  const faixa =
    repsMin === null || repsMax === null ? null : repsMin === repsMax ? String(repsMin) : `${String(repsMin)}–${String(repsMax)}`;
  if (faixa === null) return '';
  return series > 0 ? `${String(series)}×${faixa}` : `${faixa} reps`;
}

/** "3 min" para minutos cheios a partir de 2; senão segundos ("90 s", "60 s"). */
export function textoDescanso(segundos: number): string {
  return segundos >= 120 && segundos % 60 === 0 ? `${String(segundos / 60)} min` : `${String(segundos)} s`;
}

/**
 * A alternativa que VALE em cada linha (id da linha → id do exercício). Um "Juntar" pode trazer a
 * mesma alternativa em duas linhas, ou uma que já é principal: essas são ignoradas, para nenhuma
 * série contar duas vezes. `linhas`: as ativas de UM treino, em qualquer ordem.
 */
export function alternativasEfetivas(
  linhas: readonly Pick<TreinoExercicio, 'id' | 'exercicio_id' | 'alternativa_id' | 'ordem'>[],
): ReadonlyMap<string, string> {
  const usados = new Set(linhas.map((l) => l.exercicio_id));
  const efetivas = new Map<string, string>();
  for (const linha of [...linhas].sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id))) {
    if (linha.alternativa_id === null || usados.has(linha.alternativa_id)) continue;
    usados.add(linha.alternativa_id);
    efetivas.set(linha.id, linha.alternativa_id);
  }
  return efetivas;
}
