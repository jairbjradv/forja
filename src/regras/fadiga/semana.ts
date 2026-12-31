/** Painel semanal por músculo: séries úteis, frequência e dias sem estímulo. */
import type { GrupoMuscular } from '../../dados/tipos';
import { inicioDaSemana } from './datas';
import { cargasDoMusculo, type CargaDaSessao, type Historico } from './historico';
import { DIA_MS, JANELA_ESTIMULO_MS, SEMANA_MS } from './parametros';
import { METAS, situacaoDaMeta, type DadosPrioridade, type SituacaoMeta } from './prioridade';

export { inicioDaSemana } from './datas';

export interface PainelSemanal {
  readonly musculo: GrupoMuscular;
  readonly series_uteis: number;
  /** Sessões com alguma série útil do músculo. */
  readonly frequencia: number;
  /** Dias perdidos dentro dos últimos 7; null = nunca teve série útil. */
  readonly dias_sem_estimulo: number | null;
  /** Dias perdidos até agora desde a última série útil; null = nunca teve. */
  readonly dias_sem_estimulo_agora: number | null;
  readonly situacao: SituacaoMeta;
  readonly frequencia_ok: boolean;
  /** Mostrar o aviso de músculo esquecido (só Foco e Desenvolvimento). */
  readonly avisar_sem_estimulo: boolean;
}

/** Séries úteis das sessões iniciadas em [inicio, fim). */
export function seriesUteisEntre(cargas: readonly CargaDaSessao[], inicio_ms: number, fim_ms: number): number {
  return cargas.reduce((soma, c) => (c.inicio_ms >= inicio_ms && c.inicio_ms < fim_ms ? soma + c.series_uteis : soma), 0);
}

/** Dias de 24 h completados fora da janela de estímulo, entre `de_ms` (exclusive) e `ate_ms`. */
function diasPerdidos(ultima_util_ms: number, de_ms: number, ate_ms: number): number {
  const contar = (t: number) => Math.max(0, Math.floor((t - ultima_util_ms - JANELA_ESTIMULO_MS) / DIA_MS));
  return Math.max(0, contar(ate_ms) - contar(de_ms));
}

/** Últimos 7 dias corridos até `agora_ms` (não é a semana do calendário). */
export function painelSemanal(historico: Historico, prioridade: DadosPrioridade, agora_ms: number): PainelSemanal {
  const { musculo, nivel } = prioridade;
  const inicio = agora_ms - SEMANA_MS;
  const cargas = cargasDoMusculo(historico, musculo, agora_ms).filter((c) => c.series_uteis > 0);
  const naSemana = cargas.filter((c) => c.inicio_ms > inicio);
  const series_uteis = naSemana.reduce((soma, c) => soma + c.series_uteis, 0);

  let dias: number | null = null;
  let diasAgora: number | null = null;
  for (const [i, carga] of cargas.entries()) {
    const ultima = carga.ultima_util_ms ?? carga.ultima_ms;
    const proxima = cargas[i + 1]?.primeira_util_ms ?? agora_ms;
    dias = (dias ?? 0) + (proxima > inicio ? diasPerdidos(ultima, inicio, proxima) : 0);
    diasAgora = diasPerdidos(ultima, ultima, agora_ms);
  }

  return {
    musculo,
    series_uteis,
    frequencia: naSemana.length,
    dias_sem_estimulo: dias,
    dias_sem_estimulo_agora: diasAgora,
    situacao: situacaoDaMeta(prioridade, series_uteis),
    frequencia_ok: naSemana.length >= METAS[nivel].frequencia,
    avisar_sem_estimulo: nivel !== 'manutencao' && (diasAgora ?? 0) >= 1,
  };
}

/**
 * É o 1º treino da semana (segunda a domingo)? É quando se chama `avaliarVolume`.
 * Outra sessão da semana só conta se tiver alguma série.
 */
export function ehPrimeiroTreinoDaSemana(historico: Historico, sessao_id: string): boolean {
  const i = historico.sessoes.findIndex((s) => s.id === sessao_id);
  const atual = historico.sessoes[i];
  if (atual === undefined) return false;
  const segunda = inicioDaSemana(atual.inicio_ms);
  return !historico.sessoes.slice(0, i).some((s) => s.inicio_ms >= segunda && s.series.length > 0);
}
