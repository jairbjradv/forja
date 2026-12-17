import { obter } from '../../dados/repositorio';
import type { Sessao, Treino } from '../../dados/tipos';
import { sessaoEmAndamento } from '../../sessao/sessao';

export interface DadosCheckin {
  /** null se o treino não existe (ou foi excluído). */
  readonly treino: Treino | null;
  /** Sessão em andamento deste treino: se houver, o check-in não se repete. */
  readonly sessao: Sessao | null;
}

export async function lerCheckin(db: IDBDatabase, treinoId: string, agora: Date): Promise<DadosCheckin> {
  const treino = await obter(db, 'treino', treinoId);
  if (treino === undefined || treino.excluido) return { treino: null, sessao: null };
  return { treino, sessao: await sessaoEmAndamento(db, treinoId, agora) };
}
