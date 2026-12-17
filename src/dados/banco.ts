/**
 * Wrapper mínimo do IndexedDB: abrir o banco (com migrações), aguardar
 * requisições e rodar código dentro de uma transação que é desfeita por
 * inteiro em caso de erro.
 */
import { MIGRACOES, migracoesPendentes, versaoFinal, type Migracao } from './migracoes';
import type { Config, NomeTabela } from './tipos';

export const NOME_BANCO = 'forja';

/** Dias até o lembrete de backup, quando a pessoa ainda não escolheu. */
export const LEMBRETE_DIAS_PADRAO = 7;

/** Transforma uma requisição do IndexedDB em Promise. */
export function aguardar<T>(requisicao: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    requisicao.onsuccess = () => {
      resolve(requisicao.result);
    };
    requisicao.onerror = () => {
      reject(requisicao.error ?? new Error('Falha no banco de dados'));
    };
  });
}

/** Resolve quando a transação é gravada; rejeita se ela falhar ou for abortada. */
export function concluir(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => {
      resolve();
    };
    tx.onerror = () => {
      reject(tx.error ?? new Error('Falha na transação'));
    };
    tx.onabort = () => {
      reject(tx.error ?? new Error('Transação abortada'));
    };
  });
}

/**
 * Roda `corpo` numa transação. Se `corpo` lançar erro, a transação é abortada
 * (nada é gravado) e o erro é repassado.
 *
 * Atenção: dentro de `corpo` só se pode esperar requisições desta transação;
 * esperar outra coisa (timer, fetch) faz o IndexedDB encerrá-la antes da hora.
 */
export async function emTransacao<R>(
  db: IDBDatabase,
  tabelas: NomeTabela | readonly NomeTabela[],
  modo: IDBTransactionMode,
  corpo: (tx: IDBTransaction) => Promise<R>,
): Promise<R> {
  const tx = db.transaction(tabelas as string | string[], modo);
  const fim = concluir(tx);
  let resultado: R;
  try {
    resultado = await corpo(tx);
  } catch (erro) {
    try {
      tx.abort();
    } catch {
      // A transação já tinha terminado (abortada pelo próprio IndexedDB).
    }
    await fim.catch(() => undefined);
    throw erro;
  }
  await fim;
  return resultado;
}

/** Erro do banco com mensagem pronta para mostrar à pessoa. */
export class ErroBanco extends Error {
  override readonly name = 'ErroBanco';
}

export const MENSAGEM_SEM_INDEXEDDB = 'Este navegador não oferece armazenamento local (IndexedDB).';
export const MENSAGEM_BLOQUEADO = 'Feche as outras abas ou janelas do Forja e tente de novo.';

export interface OpcoesAbertura {
  readonly fabrica?: IDBFactory | undefined;
  readonly nome?: string;
  readonly migracoes?: readonly Migracao[];
  readonly agora?: () => Date;
}

/**
 * Abre (ou cria) o banco aplicando as migrações pendentes. Ao final do
 * upgrade, garante o registro único de `config` com a versão do esquema.
 *
 * Se outra aba com versão antiga segurar o banco (evento `blocked`), rejeita
 * com mensagem clara; se depois a abertura concluir, a conexão é fechada.
 */
export function abrirBanco({
  fabrica = (globalThis as { indexedDB?: IDBFactory }).indexedDB,
  nome = NOME_BANCO,
  migracoes = MIGRACOES,
  agora = () => new Date(),
}: OpcoesAbertura = {}): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (fabrica === undefined) {
      reject(new ErroBanco(MENSAGEM_SEM_INDEXEDDB));
      return;
    }
    const versao = versaoFinal(migracoes);
    const requisicao = fabrica.open(nome, versao);
    let erroMigracao: unknown;
    let bloqueado = false;

    requisicao.onblocked = () => {
      bloqueado = true;
      reject(new ErroBanco(MENSAGEM_BLOQUEADO));
    };
    requisicao.onupgradeneeded = (evento) => {
      const db = requisicao.result;
      // Durante o upgrade a transação versionchange sempre existe.
      // eslint-disable-next-line @typescript-eslint/non-nullable-type-assertion-style -- sem `!` (regra strict)
      const tx = requisicao.transaction as IDBTransaction;
      try {
        for (const migracao of migracoesPendentes(migracoes, evento.oldVersion, versao)) {
          migracao.aplicar(db, tx);
        }
        garantirConfig(tx, versao, agora());
      } catch (erro) {
        erroMigracao = erro;
        tx.abort();
      }
    };
    requisicao.onsuccess = () => {
      const db = requisicao.result;
      if (bloqueado) {
        // Quem chamou já recebeu o erro; não deixa conexão sobrando.
        db.close();
        return;
      }
      // Outra aba abrindo uma versão mais nova: fecha esta conexão para não travá-la.
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    requisicao.onerror = () => {
      const erro = erroMigracao instanceof Error ? erroMigracao : requisicao.error;
      reject(erro ?? new Error('Não foi possível abrir o banco de dados'));
    };
  });
}

/** Cria o registro de config, ou atualiza a versão do esquema no existente. */
function garantirConfig(tx: IDBTransaction, versao: number, agora: Date): void {
  const store = tx.objectStore('config');
  const leitura = store.getAll() as IDBRequest<Config[]>;
  leitura.onsuccess = () => {
    const atual = leitura.result.find((c) => !c.excluido);
    const config: Config =
      atual === undefined
        ? {
            id: crypto.randomUUID(),
            atualizado_em: agora.toISOString(),
            excluido: false,
            ultimo_backup_em: null,
            lembrete_dias: LEMBRETE_DIAS_PADRAO,
            lembrete_atualizado_em: agora.toISOString(),
            versao_esquema: versao,
          }
        : { ...atual, versao_esquema: versao, atualizado_em: proximoInstante(atual.atualizado_em, agora) };
    store.put(config);
  };
}

/**
 * `atualizado_em` de uma alteração: o instante atual, mas sempre depois do
 * anterior (se o relógio do aparelho voltar, a edição continua sendo a mais nova).
 */
export function proximoInstante(anterior: string, agora: Date): string {
  return new Date(Math.max(agora.getTime(), Date.parse(anterior) + 1)).toISOString();
}

let conexao: Promise<IDBDatabase> | undefined;

/**
 * Conexão única do app, aberta na primeira vez que for pedida. O cache é
 * zerado quando a conexão cai: troca de versão por outra aba ou fechamento
 * pelo sistema (o WebKit derruba o IndexedDB de apps em segundo plano).
 */
export function obterBanco(): Promise<IDBDatabase> {
  if (conexao === undefined) {
    const abrindo = abrirBanco().then((db) => {
      const esquecer = () => {
        if (conexao === abrindo) conexao = undefined;
      };
      db.onversionchange = () => {
        db.close();
        esquecer();
      };
      db.onclose = esquecer;
      return db;
    });
    conexao = abrindo;
    // Se falhar, a próxima chamada tenta de novo.
    abrindo.catch(() => {
      if (conexao === abrindo) conexao = undefined;
    });
  }
  return conexao;
}

/** Esquece a conexão guardada (a próxima chamada a obterBanco reabre). */
export function esquecerConexao(): void {
  conexao = undefined;
}

/** Uso do banco por quem não guarda conexão (a interface). */
export type UsarBanco = <R>(acao: (db: IDBDatabase) => Promise<R>) => Promise<R>;

/**
 * Erros de conexão perdida: InvalidStateError (conexão já fechada ao abrir a
 * transação) e UnknownError (WebKit: "Connection to Indexed Database server
 * lost"). Nos dois casos a transação não chegou a gravar nada.
 */
function ehConexaoPerdida(erro: unknown): boolean {
  return (
    typeof erro === 'object' &&
    erro !== null &&
    'name' in erro &&
    (erro.name === 'InvalidStateError' || erro.name === 'UnknownError')
  );
}

/**
 * Roda `acao` com a conexão do app. Se a conexão tiver caído por baixo, fecha a
 * antiga, reabre e tenta UMA vez mais.
 */
export const comBanco: UsarBanco = async (acao) => {
  const db = await obterBanco();
  try {
    return await acao(db);
  } catch (erro) {
    if (!ehConexaoPerdida(erro)) throw erro;
    try {
      db.close();
    } catch {
      // Já estava fechada.
    }
    esquecerConexao();
    return acao(await obterBanco());
  }
};
