/** Desempenho do músculo: compara cada exercício com a vez anterior dele. */
import type { GrupoMuscular } from '../../dados/tipos';
import type { Historico, SessaoPronta } from './historico';
import { JANELA_COMPARACAO_MS } from './parametros';
import { e1rm, pesoDaSerie } from './series';

/** Folga para erro de ponto flutuante. */
const TOLERANCIA = 1e-9;

export interface Desempenho {
  readonly peso_kg: number;
  readonly reps: number;
  readonly rir: number;
}

export interface Comparacao {
  readonly progrediu: boolean;
  /** Variação do e1RM: 0,05 = subiu 5%. */
  readonly variacao: number;
}

export interface ComparacaoExercicio extends Comparacao {
  readonly exercicio_id: string;
  readonly sessao_id: string;
  readonly inicio_ms: number;
}

/**
 * Progrediu = e1RM maior, ou mais repetições com a mesma carga. As duas sem carga
 * (peso do corpo): compara só repetições. Uma com carga e a outra sem: null.
 */
export function compararSeries(atual: Desempenho, anterior: Desempenho): Comparacao | null {
  if ((atual.peso_kg === 0) !== (anterior.peso_kg === 0)) return null;
  const valor = (d: Desempenho) => e1rm(d.peso_kg === 0 ? 1 : d.peso_kg, d.reps, d.rir);
  const variacao = valor(atual) / valor(anterior) - 1;
  const maisReps = atual.peso_kg === anterior.peso_kg && atual.reps > anterior.reps;
  return { variacao, progrediu: variacao > TOLERANCIA || maisReps };
}

/** 1ª série útil do exercício na sessão, com o RIR registrado (estimado não serve para comparar). */
function primeiraUtil(sessao: SessaoPronta, exercicio_id: string): Desempenho | null {
  for (const { tipo, exercicio_id: id, peso_kg, reps, rir } of sessao.series) {
    if (id === exercicio_id && rir !== null && pesoDaSerie(tipo, rir).estimulo > 0) return { peso_kg, reps, rir };
  }
  return null;
}

export interface RegistroDesempenho extends Desempenho {
  readonly exercicio_id: string;
  readonly sessao_id: string;
  readonly inicio_ms: number;
}

/**
 * 1ª série útil de cada exercício que tem o músculo como principal, em ordem de sessão.
 * Ficam de fora as sessões com Reduzir 5% e as de deload: nelas a queda foi escolhida.
 */
export function registrosDoMusculo(historico: Historico, musculo: GrupoMuscular, ate_ms: number): RegistroDesempenho[] {
  return historico.sessoes.flatMap((sessao) => {
    if (sessao.inicio_ms > ate_ms || sessao.reduzir_5 || sessao.em_deload) return [];
    return [...new Set(sessao.series.map((s) => s.exercicio_id))].flatMap((exercicio_id) => {
      const util = primeiraUtil(sessao, exercicio_id);
      if (util === null || !historico.exercicios.get(exercicio_id)?.musculos_principais.includes(musculo)) return [];
      return [{ ...util, exercicio_id, sessao_id: sessao.id, inicio_ms: sessao.inicio_ms }];
    });
  });
}

/**
 * Cada exercício do músculo contra a vez anterior dele, em ordem de sessão. Depois de
 * mais de 28 dias parado não compara: a sessão da volta vira a nova base.
 */
export function comparacoesDoMusculo(historico: Historico, musculo: GrupoMuscular, ate_ms: number): ComparacaoExercicio[] {
  const anteriores = new Map<string, RegistroDesempenho>();
  const comparacoes: ComparacaoExercicio[] = [];
  for (const registro of registrosDoMusculo(historico, musculo, ate_ms)) {
    const { exercicio_id, sessao_id, inicio_ms } = registro;
    const anterior = anteriores.get(exercicio_id);
    anteriores.set(exercicio_id, registro);
    if (anterior === undefined || inicio_ms - anterior.inicio_ms > JANELA_COMPARACAO_MS) continue;
    const comparacao = compararSeries(registro, anterior);
    if (comparacao !== null) comparacoes.push({ ...comparacao, exercicio_id, sessao_id, inicio_ms });
  }
  return comparacoes;
}

/** Pelo menos metade progrediu? null = nada para comparar. */
export function maioriaProgrediu(comparacoes: readonly Comparacao[]): boolean | null {
  if (comparacoes.length === 0) return null;
  return comparacoes.filter((c) => c.progrediu).length * 2 >= comparacoes.length;
}

/** O músculo progrediu em [inicio, fim)? Vale a última comparação de cada exercício no período. */
export function progrediuNoPeriodo(comparacoes: readonly ComparacaoExercicio[], inicio_ms: number, fim_ms: number): boolean | null {
  const noPeriodo = comparacoes.filter((c) => c.inicio_ms >= inicio_ms && c.inicio_ms < fim_ms);
  return maioriaProgrediu([...new Map(noPeriodo.map((c) => [c.exercicio_id, c])).values()]);
}
