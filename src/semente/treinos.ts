/**
 * Semente da primeira abertura: os 4 treinos Upper/Lower, vazios (sem
 * exercícios; a pessoa adiciona pelo catálogo).
 *
 * - Idempotente e só uma vez na vida do aparelho: tudo numa transação só, e o
 *   marcador `semeado` (em `estado_local`, que o backup não apaga) registra que a
 *   semente já rodou. Sem marcador, só semeia se a store de treinos estiver
 *   inteiramente vazia (nem excluídos). Assim, quem excluiu os treinos ou fez
 *   "Substituir tudo" com um backup sem treinos NÃO os vê ressuscitar. Duas abas
 *   abrindo juntas não duplicam (transação readwrite nas duas stores).
 * - Os ids são FIXOS (como os dos registros por músculo): dois aparelhos que
 *   semeiam geram os mesmos treinos e o "Juntar" do backup os casa em vez de
 *   duplicar "Upper A".
 */
import { aguardar, concluir } from '../dados/banco';
import { CHAVE_SEMEADO, STORE_ESTADO_LOCAL } from '../dados/estadoLocal';
import { criarContexto, validarRegistro } from '../dados/esquema';
import type { DiaSemana, Treino } from '../dados/tipos';

interface TreinoSemente {
  readonly nome: string;
  readonly dias_semana: readonly DiaSemana[];
}

/** Segunda Upper A, terça Lower A, quinta Upper B, sexta Lower B. */
export const TREINOS_SEMENTE: readonly TreinoSemente[] = [
  { nome: 'Upper A', dias_semana: [1] },
  { nome: 'Lower A', dias_semana: [2] },
  { nome: 'Upper B', dias_semana: [4] },
  { nome: 'Lower B', dias_semana: [5] },
];

/** Id fixo do treino da semente na posição `indice` (0 a 3). */
export function idTreinoSemente(indice: number): string {
  return `00000000-0000-8000-8000-3${String(indice + 1).padStart(11, '0')}`;
}

/**
 * Data da exclusão dos treinos da semente que "Montar meu treino" tira de um app sem
 * uso: a mais antiga possível, para que no "Juntar" qualquer versão deles usada em
 * outro aparelho vença a exclusão.
 */
export const EXCLUSAO_FRACA = '2000-01-01T00:00:00.000Z';

export function exclusaoFraca(registro: { readonly excluido: boolean; readonly atualizado_em: string }): boolean {
  return registro.excluido && registro.atualizado_em === EXCLUSAO_FRACA;
}

/** Treino da semente com nome, dias e observação como vieram (excluído ou não). */
export function sementeIntocada(treino: Treino): boolean {
  return TREINOS_SEMENTE.some(
    (s, i) =>
      treino.id === idTreinoSemente(i) &&
      treino.nome === s.nome &&
      treino.observacao === null &&
      treino.dias_semana.join() === s.dias_semana.join(),
  );
}

/**
 * Cria os 4 treinos na primeira abertura. Devolve true se criou.
 * Se já havia qualquer treino (mesmo excluído), só registra o marcador e não cria nada.
 */
export async function semearTreinos(db: IDBDatabase, agora: Date = new Date()): Promise<boolean> {
  const tx = db.transaction(['treino', STORE_ESTADO_LOCAL], 'readwrite');
  const fim = concluir(tx);
  try {
    const treinos = tx.objectStore('treino');
    const estado = tx.objectStore(STORE_ESTADO_LOCAL);
    if ((await aguardar(estado.get(CHAVE_SEMEADO))) !== undefined) {
      await fim;
      return false;
    }
    const vazia = (await aguardar(treinos.count())) === 0;
    if (vazia) {
      const contexto = criarContexto(agora);
      for (const [indice, treino] of TREINOS_SEMENTE.entries()) {
        const registro = validarRegistro(
          'treino',
          { id: idTreinoSemente(indice), atualizado_em: agora.toISOString(), excluido: false, observacao: null, ...treino },
          'treino',
          contexto,
        );
        treinos.put(registro);
      }
    }
    estado.put({ chave: CHAVE_SEMEADO, valor: true });
    await fim;
    return vazia;
  } catch (erro) {
    try {
      tx.abort();
    } catch {
      // A transação já tinha terminado.
    }
    await fim.catch(() => undefined);
    throw erro;
  }
}
