/** Sinais para reduzir o volume e a sugestão de semana de deload. */
import { GRUPOS_MUSCULARES, type GrupoMuscular } from '../../dados/tipos';
import { comparacoesDoMusculo, maioriaProgrediu, registrosDoMusculo, type ComparacaoExercicio } from './desempenho';
import type { Historico, SessaoPronta } from './historico';
import { DIA_MS, INTERVALO_DELOAD_MS, JANELA_ALERTAS_MS, SEMANA_MS } from './parametros';
import { e1rm } from './series';

/** RIR em que as séries param na semana de deload. A carga fica a mesma. */
export const RIR_NO_DELOAD = 3;

const QUINZENA_MS = 14 * DIA_MS;
/** Queda que conta, e em que parte dos exercícios. */
const QUEDA_MIN = 0.02;
const PARTE_CAINDO = 0.6;
const TOLERANCIA = 1e-9;

export interface Alertas {
  /** Alerta 1: músculos com o desempenho parado ou caindo. */
  readonly sem_progresso: readonly GrupoMuscular[];
  /** Alerta 2: a última resposta (até 7 dias) foi "só cansaço". */
  readonly so_cansaco: boolean;
  /** Alerta 3: dor articular ou energia ruim repetidas nos check-ins. */
  readonly recuperacao: boolean;
  readonly sugerir_deload: boolean;
  readonly deload_em_andamento: boolean;
}

/** Fim do último deload aceito: sinais anteriores a ele já foram tratados. */
function fimDoUltimoDeload(historico: Historico, agora_ms: number): number {
  const ultimo = historico.deloads.filter((d) => d.aceito && d.inicio_ms <= agora_ms).at(-1);
  return ultimo === undefined ? -Infinity : ultimo.inicio_ms + SEMANA_MS;
}

export function deloadEmAndamento(historico: Historico, agora_ms: number): boolean {
  return agora_ms < fimDoUltimoDeload(historico, agora_ms);
}

/** Melhor marca da quinzena caiu 2% ou mais, contra a quinzena anterior, em 60% dos exercícios. Só registros a partir de `desde_ms`. */
function caindo(historico: Historico, musculo: GrupoMuscular, desde_ms: number, agora_ms: number): boolean {
  const recente = new Map<string, number>();
  const antes = new Map<string, number>();
  for (const r of registrosDoMusculo(historico, musculo, agora_ms)) {
    if (r.inicio_ms < desde_ms || r.inicio_ms <= agora_ms - 2 * QUINZENA_MS) continue;
    const quinzena = r.inicio_ms > agora_ms - QUINZENA_MS ? recente : antes;
    quinzena.set(r.exercicio_id, Math.max(quinzena.get(r.exercicio_id) ?? 0, e1rm(r.peso_kg, r.reps, r.rir)));
  }
  const quedas = [...recente].flatMap(([id, valor]) => {
    const anterior = antes.get(id) ?? 0;
    return anterior > 0 ? [valor <= anterior * (1 - QUEDA_MIN) + TOLERANCIA] : [];
  });
  return quedas.length > 0 && quedas.filter(Boolean).length >= quedas.length * PARTE_CAINDO;
}

/** Alerta 1 de um músculo: 2 sessões seguidas sem progresso, ou queda na quinzena. */
export function alertaDesempenho(historico: Historico, musculo: GrupoMuscular, agora_ms: number): boolean {
  const desde = Math.max(agora_ms - JANELA_ALERTAS_MS, fimDoUltimoDeload(historico, agora_ms));
  const porSessao = new Map<string, ComparacaoExercicio[]>();
  for (const c of comparacoesDoMusculo(historico, musculo, agora_ms)) {
    if (c.inicio_ms < desde) continue;
    porSessao.set(c.sessao_id, [...(porSessao.get(c.sessao_id) ?? []), c]);
  }
  if (porSessao.size === 0) return false;
  const ultimas = [...porSessao.values()].slice(-2);
  return (ultimas.length === 2 && ultimas.every((s) => maioriaProgrediu(s) === false)) || caindo(historico, musculo, desde, agora_ms);
}

function alertaRecuperacao(sessoes: readonly SessaoPronta[]): boolean {
  const dores = sessoes.flatMap((s) => s.dor_articular ?? []).slice(-2);
  const energias = sessoes.flatMap((s) => s.energia ?? []).slice(-5);
  return (dores.length === 2 && dores.every((n) => n >= 3)) || energias.filter((n) => n <= 2).length >= 3;
}

/**
 * Todos os alertas em `agora_ms`. Deload: alerta 3 sozinho, ou os alertas 1 e 2 juntos,
 * desde que a última sugestão respondida tenha 3 semanas ou mais. O alerta 1 sozinho
 * vira redução do músculo em `avaliarVolume`.
 */
export function avaliarAlertas(historico: Historico, agora_ms: number): Alertas {
  const desde = Math.max(agora_ms - JANELA_ALERTAS_MS, fimDoUltimoDeload(historico, agora_ms));
  const sessoes = historico.sessoes.filter((s) => s.inicio_ms >= desde && s.inicio_ms <= agora_ms);
  const sem_progresso = GRUPOS_MUSCULARES.filter((m) => alertaDesempenho(historico, m, agora_ms));
  const so_cansaco = sessoes.filter((s) => s.so_cansaco !== null && s.inicio_ms > agora_ms - SEMANA_MS).at(-1)?.so_cansaco ?? false;
  const recuperacao = alertaRecuperacao(sessoes);
  const recente = historico.deloads.some((d) => d.inicio_ms <= agora_ms && agora_ms - d.inicio_ms < INTERVALO_DELOAD_MS);
  return {
    sem_progresso,
    so_cansaco,
    recuperacao,
    sugerir_deload: !recente && (recuperacao || (so_cansaco && sem_progresso.length > 0)),
    deload_em_andamento: deloadEmAndamento(historico, agora_ms),
  };
}

/** Séries válidas de um exercício na semana de deload: metade, arredondada para cima. */
export function seriesNoDeload(series: number): number {
  if (!Number.isInteger(series) || series < 0) throw new RangeError(`series precisa ser inteiro ≥ 0 (recebido: ${String(series)})`);
  return Math.ceil(series / 2);
}
