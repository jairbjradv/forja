/** Avisos durante o treino: teto da sessão, queda de rendimento e ajuste do dia. */
import type { DorCheckin, GrupoMuscular } from '../../dados/tipos';
import { compararSeries, type Desempenho } from './desempenho';
import type { Historico } from './historico';
import type { DadosPrioridade } from './prioridade';
import type { EstadoMuscular } from './recuperacao';

/** Queda do e1RM, entre séries do mesmo exercício, que sugere encerrar. */
const QUEDA_ENCERRAR = 0.1;
/** Nota de dor muscular que tira uma série do dia. */
const DOR_MUSCULAR_ALTA = 4;
const TOLERANCIA = 1e-9;

export interface ResumoNoTreino {
  readonly series_uteis: number;
  readonly estimulo: number;
  readonly teto: number;
  /** Chegou ao teto: a próxima série é mais fadiga que estímulo. */
  readonly no_teto: boolean;
  /** Série a destacar como principal; null = ainda não houve. */
  readonly serie_principal_id: string | null;
}

export function resumoNoTreino(historico: Historico, sessao_id: string, prioridade: DadosPrioridade): ResumoNoTreino {
  const carga = historico.cargas.get(prioridade.musculo)?.find((c) => c.sessao_id === sessao_id);
  const series_uteis = carga?.series_uteis ?? 0;
  const teto = prioridade.teto_sessao;
  return {
    series_uteis,
    estimulo: carga?.estimulo ?? 0,
    teto,
    no_teto: series_uteis >= teto,
    serie_principal_id: carga?.serie_principal_id ?? null,
  };
}

export interface QuedaNoExercicio {
  /** Quanto a última válida ficou abaixo da melhor anterior de hoje (0,15 = 15%). */
  readonly queda: number;
  readonly encerrar: boolean;
}

export function quedaNoExercicio(historico: Historico, sessao_id: string, exercicio_id: string): QuedaNoExercicio {
  const series = historico.sessoes.find((s) => s.id === sessao_id)?.series ?? [];
  const validas = series.flatMap(({ tipo, exercicio_id: id, peso_kg, reps, rir }): Desempenho[] =>
    tipo === 'valida' && id === exercicio_id && rir !== null ? [{ peso_kg, reps, rir }] : [],
  );
  const ultima = validas.at(-1);
  let queda = 0;
  if (ultima !== undefined) {
    for (const anterior of validas.slice(0, -1)) queda = Math.max(queda, -(compararSeries(ultima, anterior)?.variacao ?? 0));
  }
  return { queda, encerrar: queda > QUEDA_ENCERRAR + TOLERANCIA };
}

export interface AjusteDoDia {
  /** Séries a somar hoje: −1 (repor em outro treino da semana) ou 0. */
  readonly series: -1 | 0;
  readonly motivo: 'fatigado' | 'dor_muscular' | null;
}

/** Só muda o dia: a dor muscular nunca entra em progressão nem em volume semanal. */
export function ajusteDoDia(entrada: {
  readonly musculo: GrupoMuscular;
  readonly estado: EstadoMuscular;
  readonly sessao_id: string;
  readonly dores: readonly Pick<DorCheckin, 'sessao_id' | 'musculo' | 'nota' | 'excluido'>[];
}): AjusteDoDia {
  const { musculo, estado, sessao_id, dores } = entrada;
  if (estado === 'fatigado') return { series: -1, motivo: 'fatigado' };
  const dolorido = dores.some(
    (d) => !d.excluido && d.sessao_id === sessao_id && d.musculo === musculo && d.nota >= DOR_MUSCULAR_ALTA,
  );
  return dolorido ? { series: -1, motivo: 'dor_muscular' } : { series: 0, motivo: null };
}
