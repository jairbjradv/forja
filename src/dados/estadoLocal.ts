/**
 * Estado local do aparelho: o que NÃO vai para o backup nem é apagado ao
 * importar (store `estado_local`, criada pela migração 2).
 *
 * - o timer de descanso em andamento (`TimerDescanso`, em epoch ms), para o
 *   descanso continuar certo se a tela bloquear ou o app fechar;
 * - a duração padrão do descanso, em segundos.
 *
 * O que vem do IndexedDB não é confiável (outra versão do app, dado corrompido):
 * toda leitura valida e, se o valor estiver estranho, devolve o padrão (ou nada)
 * em vez de lançar erro.
 */
import { DESCANSO_MAX_S, DESCANSO_MIN_S } from './esquema';
import { aguardar, concluir } from './banco';
import type { TimerDescanso } from '../regras';

export const STORE_ESTADO_LOCAL = 'estado_local';

const CHAVE_TIMER = 'timer';
const CHAVE_DESCANSO = 'descanso_s';
/** Marcador "a semente dos treinos já rodou neste aparelho" (ver src/semente). */
export const CHAVE_SEMEADO = 'semeado';

/** Descanso padrão entre séries. */
export const DESCANSO_PADRAO_S = 90;
export { DESCANSO_MIN_S, DESCANSO_MAX_S };

/** Um timer nunca passa de 24 h (descanso máximo mais muitos "+30 s"). */
const DURACAO_MAXIMA_MS = 24 * 60 * 60 * 1000;
const INSTANTE_MINIMO_MS = Date.UTC(2000, 0, 1);
const INSTANTE_MAXIMO_MS = Date.UTC(2200, 0, 1);

interface RegistroEstado {
  readonly chave: string;
  readonly valor: unknown;
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** Folga para relógios levemente adiantados: um timer iniciado além disto "no futuro" é descartado. */
export const FOLGA_FUTURO_MS = 60_000;

/**
 * Timer válido (cópia só com os campos conhecidos) ou null. Com `agoraMs`, também
 * descarta quem começou no futuro (relógio do aparelho voltou, ou dado corrompido):
 * esse timer ficaria parado na duração cheia.
 */
function timerValido(valor: unknown, agoraMs?: number): TimerDescanso | null {
  if (!ehObjeto(valor)) return null;
  const { iniciado_em_ms, duracao_ms } = valor;
  if (typeof iniciado_em_ms !== 'number' || typeof duracao_ms !== 'number') return null;
  if (!Number.isFinite(iniciado_em_ms) || iniciado_em_ms < INSTANTE_MINIMO_MS || iniciado_em_ms > INSTANTE_MAXIMO_MS) {
    return null;
  }
  if (!Number.isFinite(duracao_ms) || duracao_ms < 0 || duracao_ms > DURACAO_MAXIMA_MS) return null;
  if (agoraMs !== undefined && iniciado_em_ms > agoraMs + FOLGA_FUTURO_MS) return null;
  return { iniciado_em_ms, duracao_ms };
}

function descansoValido(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= DESCANSO_MIN_S && valor <= DESCANSO_MAX_S;
}

async function lerValor(db: IDBDatabase, chave: string): Promise<unknown> {
  const tx = db.transaction(STORE_ESTADO_LOCAL, 'readonly');
  const registro = (await aguardar(tx.objectStore(STORE_ESTADO_LOCAL).get(chave))) as RegistroEstado | undefined;
  return registro?.valor;
}

async function gravarValor(db: IDBDatabase, chave: string, valor: unknown): Promise<void> {
  const tx = db.transaction(STORE_ESTADO_LOCAL, 'readwrite');
  const fim = concluir(tx);
  tx.objectStore(STORE_ESTADO_LOCAL).put({ chave, valor } satisfies RegistroEstado);
  await fim;
}

/**
 * O timer gravado, ou null se não houver, se estiver inválido ou se tiver começado
 * no futuro (além de 1 min). `agoraMs` é o relógio da interface (`agora().getTime()`).
 */
export async function lerTimer(db: IDBDatabase, agoraMs: number = Date.now()): Promise<TimerDescanso | null> {
  return timerValido(await lerValor(db, CHAVE_TIMER), agoraMs);
}

/** Grava o timer (substitui o anterior). Lança RangeError se o timer for inválido. */
export async function gravarTimer(db: IDBDatabase, timer: TimerDescanso): Promise<void> {
  const valido = timerValido(timer);
  if (valido === null) throw new RangeError('Timer de descanso inválido');
  await gravarValor(db, CHAVE_TIMER, valido);
}

export async function limparTimer(db: IDBDatabase): Promise<void> {
  const tx = db.transaction(STORE_ESTADO_LOCAL, 'readwrite');
  const fim = concluir(tx);
  tx.objectStore(STORE_ESTADO_LOCAL).delete(CHAVE_TIMER);
  await fim;
}

/** Duração do descanso em segundos (padrão 90 se não houver valor válido). */
export async function lerDescansoS(db: IDBDatabase): Promise<number> {
  const valor = await lerValor(db, CHAVE_DESCANSO);
  return descansoValido(valor) ? valor : DESCANSO_PADRAO_S;
}

/** Grava a duração do descanso: inteiro de 15 a 600 s (senão, RangeError). */
export async function gravarDescansoS(db: IDBDatabase, segundos: number): Promise<void> {
  if (!descansoValido(segundos)) {
    throw new RangeError(`Descanso deve ser um número inteiro de ${String(DESCANSO_MIN_S)} a ${String(DESCANSO_MAX_S)} segundos`);
  }
  await gravarValor(db, CHAVE_DESCANSO, segundos);
}
