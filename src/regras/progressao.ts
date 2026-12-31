/**
 * Progressão por faixa de repetições (regra do dono, na planilha de treino): "ao atingir o
 * topo da faixa em todas as séries, subir a carga". Só AVISA; o peso que vem preenchido
 * continua sendo o da regra 4.1 (última válida).
 */
import type { Serie, Sessao } from '../dados/tipos';

export interface EntradaProgressao {
  readonly exercicio_id: string;
  readonly sessao_atual: Pick<Sessao, 'id' | 'inicio' | 'treino_id'>;
  readonly sessoes: readonly Pick<Sessao, 'id' | 'inicio' | 'treino_id' | 'reduzir_5' | 'excluido'>[];
  readonly series: readonly Pick<Serie, 'sessao_id' | 'exercicio_id' | 'tipo' | 'reps' | 'excluido'>[];
  /** Topo da faixa planejada. */
  readonly reps_max: number;
  /** Séries válidas planejadas (0 = sem plano: basta uma). */
  readonly planejadas: number;
}

/**
 * true se na última vez NORMAL (sem "Reduzir 5%") DESTE treino (a faixa é de cada treino) houve pelo menos as
 * séries válidas planejadas e todas chegaram ao topo da faixa. Data inválida: não conta.
 */
export function deveSubirCarga(entrada: EntradaProgressao): boolean {
  const { exercicio_id, sessao_atual, sessoes, series, reps_max, planejadas } = entrada;
  const porSessao = new Map<string, number[]>();
  for (const s of series) {
    if (s.excluido || s.tipo !== 'valida' || s.exercicio_id !== exercicio_id) continue;
    const reps = porSessao.get(s.sessao_id);
    if (reps === undefined) porSessao.set(s.sessao_id, [s.reps]);
    else reps.push(s.reps);
  }
  const limite = Date.parse(sessao_atual.inicio);
  let ultima: { readonly inicio: number; readonly reps: readonly number[] } | undefined;
  for (const sessao of sessoes) {
    if (sessao.excluido || sessao.reduzir_5 || sessao.id === sessao_atual.id) continue;
    if (sessao.treino_id !== sessao_atual.treino_id) continue;
    const reps = porSessao.get(sessao.id);
    const inicio = Date.parse(sessao.inicio);
    if (reps === undefined || !(inicio < limite)) continue;
    if (ultima === undefined || inicio > ultima.inicio) ultima = { inicio, reps };
  }
  return ultima !== undefined && ultima.reps.length >= Math.max(1, planejadas) && ultima.reps.every((r) => r >= reps_max);
}
