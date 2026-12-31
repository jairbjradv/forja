/**
 * Lê as tabelas de que as regras de recuperação e volume precisam e monta o histórico.
 * Data corrompida no aparelho: `historico` vem null e a tela segue sem as contas.
 */
import { aguardar, emTransacao } from '../dados/banco';
import type { Tabelas } from '../dados/tipos';
import { montarHistorico, type Historico } from '../regras/fadiga';

export const TABELAS_DO_HISTORICO = [
  'sessao',
  'serie',
  'exercicio',
  'musculo_prioridade',
  'calibracao_musculo',
  'sugestao',
] as const;

type Linhas = { [T in (typeof TABELAS_DO_HISTORICO)[number]]: Tabelas[T][] };

export type Recuperacao = Linhas & { readonly historico: Historico | null };

/** Só o `RangeError` (data corrompida) é engolido. */
export function historicoSeguro(linhas: Linhas): Historico | null {
  try {
    return montarHistorico({
      sessoes: linhas.sessao,
      series: linhas.serie,
      exercicios: linhas.exercicio,
      prioridades: linhas.musculo_prioridade,
      sugestoes: linhas.sugestao,
    });
  } catch (erro) {
    if (erro instanceof RangeError) return null;
    throw erro;
  }
}

/** Dentro de uma transação que inclua `TABELAS_DO_HISTORICO`. Vêm também os excluídos. */
export async function lerNaTransacao(tx: IDBTransaction): Promise<Recuperacao> {
  const linhas = Object.fromEntries(
    await Promise.all(
      TABELAS_DO_HISTORICO.map(
        async (tabela) => [tabela, await aguardar(tx.objectStore(tabela).getAll() as IDBRequest<unknown[]>)] as const,
      ),
    ),
  ) as Linhas;
  return { ...linhas, historico: historicoSeguro(linhas) };
}

export function lerRecuperacao(db: IDBDatabase): Promise<Recuperacao> {
  return emTransacao(db, TABELAS_DO_HISTORICO, 'readonly', lerNaTransacao);
}
