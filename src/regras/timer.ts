/**
 * Timer de descanso (ESCOPO 4.2).
 *
 * O estado é só o horário de início e a duração, em milissegundos (epoch ms),
 * JSON puro para gravar e restaurar. Tudo é derivado de `agora_ms - iniciado_em_ms`,
 * nunca de contagem de ticks: com a tela bloqueada ou o app fechado, a próxima
 * leitura já sai certa. O relógio é sempre passado por quem chama.
 */

/** Estado serializável do timer. */
export interface TimerDescanso {
  /** Quando o descanso começou (epoch ms). */
  readonly iniciado_em_ms: number;
  /** Duração total, já com os acréscimos de +30 s (ms, ≥ 0). */
  readonly duracao_ms: number;
}

/** Quanto o botão "+30 s" acrescenta. */
export const ACRESCIMO_PADRAO_S = 30;

const MS_POR_S = 1000;

function exigirInstante(agora_ms: number): void {
  if (!Number.isFinite(agora_ms)) {
    throw new RangeError(`agora_ms precisa ser um número finito (recebido: ${String(agora_ms)})`);
  }
}

function exigirTimer(timer: TimerDescanso): void {
  if (!Number.isFinite(timer.iniciado_em_ms)) {
    throw new RangeError(`iniciado_em_ms inválido: ${String(timer.iniciado_em_ms)}`);
  }
  if (!Number.isFinite(timer.duracao_ms) || timer.duracao_ms < 0) {
    throw new RangeError(`duracao_ms precisa ser finito e ≥ 0 (recebido: ${String(timer.duracao_ms)})`);
  }
}

/**
 * Começa um descanso agora. A duração é parâmetro: o ESCOPO não define um
 * padrão, quem decide é a tela. Duração 0 é aceita (já começa terminado).
 */
export function iniciarTimer(agora_ms: number, duracao_s: number): TimerDescanso {
  exigirInstante(agora_ms);
  if (!Number.isFinite(duracao_s) || duracao_s < 0) {
    throw new RangeError(`duracao_s precisa ser finito e ≥ 0 (recebido: ${String(duracao_s)})`);
  }
  return { iniciado_em_ms: agora_ms, duracao_ms: Math.round(duracao_s * MS_POR_S) };
}

/** Instante em que o descanso termina (epoch ms). */
export function fimEmMs(timer: TimerDescanso): number {
  exigirTimer(timer);
  return timer.iniciado_em_ms + timer.duracao_ms;
}

/**
 * Milissegundos que faltam, entre 0 e a duração.
 * Relógio que voltou para trás (agora antes do início) conta como "nada decorrido":
 * devolve a duração inteira, nunca mais que ela.
 */
export function restanteMs(timer: TimerDescanso, agora_ms: number): number {
  exigirInstante(agora_ms);
  exigirTimer(timer);
  const decorrido = Math.max(0, agora_ms - timer.iniciado_em_ms);
  return Math.max(0, timer.duracao_ms - decorrido);
}

/** Segundos que faltam, arredondados para cima (0,2 s mostra 1), nunca negativo. */
export function restanteSegundos(timer: TimerDescanso, agora_ms: number): number {
  return Math.ceil(restanteMs(timer, agora_ms) / MS_POR_S);
}

/** O descanso acabou? (restante zero, inclusive no instante exato do fim) */
export function terminou(timer: TimerDescanso, agora_ms: number): boolean {
  return restanteMs(timer, agora_ms) === 0;
}

/**
 * Botão "+30 s": soma ao fim, mantendo o início.
 * Se o timer já terminou, recomeça: novo fim = agora + segundos, para o toque ter
 * efeito visível (somar a um fim que já passou poderia não mudar nada na tela).
 * Devolve um timer novo; o recebido não muda.
 */
export function adicionarTempo(
  timer: TimerDescanso,
  agora_ms: number,
  segundos = ACRESCIMO_PADRAO_S,
): TimerDescanso {
  if (!Number.isFinite(segundos) || segundos <= 0) {
    throw new RangeError(`segundos precisa ser finito e > 0 (recebido: ${String(segundos)})`);
  }
  const acrescimo_ms = Math.round(segundos * MS_POR_S);
  if (terminou(timer, agora_ms)) {
    return { iniciado_em_ms: agora_ms, duracao_ms: acrescimo_ms };
  }
  return { iniciado_em_ms: timer.iniciado_em_ms, duracao_ms: timer.duracao_ms + acrescimo_ms };
}
