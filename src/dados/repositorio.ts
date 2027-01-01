/**
 * API pequena de acesso às tabelas: criar, atualizar, excluir (lógico) e listar.
 *
 * - `id`, `atualizado_em` e `excluido` são preenchidos aqui, nunca por quem chama;
 * - antes de gravar, na MESMA transação, valem as regras que o backup confere:
 *   esquema campo a campo (validarRegistro), referências para outras tabelas
 *   (o registro apontado precisa existir, mesmo excluído) e o máximo de
 *   registros por tabela (MAX_REGISTROS, contando excluídos). Assim o banco não
 *   guarda nada que um backup depois recusaria. Datas no futuro são medidas a
 *   partir do novo `atualizado_em` (ver `contextoDaGravacao`);
 * - excluir é lógico (`excluido: true`): o registro continua no banco e no
 *   backup, para o "Juntar" propagar a exclusão para o outro aparelho;
 * - prioridade e calibração têm um registro por músculo, com id fixo
 *   (`idDoMusculo`): criar de novo um músculo já ativo é recusado, e criar um
 *   músculo excluído o reativa;
 * - a config tem funções próprias (lerConfig, atualizarConfig).
 *
 * Os excluídos ocupam espaço no limite para sempre; limpar excluídos antigos
 * (já propagados aos outros aparelhos) fica para uma etapa futura.
 */
import { aguardar, emTransacao, proximoInstante } from './banco';
import { GRUPOS_MUSCULARES, TABELAS, type Config, type DadosNovos, type NomeTabela, type TabelaDados, type Tabelas } from './tipos';
import {
  ID_PERFIL,
  MAX_REGISTROS,
  REFERENCIAS,
  criarContexto,
  ehTabelaPorMusculo,
  type Contexto,
  type TabelaPorMusculo,
  idApontado,
  semReferencia,
  idDoMusculo,
  validarRegistro,
} from './esquema';

export class RegistroNaoEncontrado extends Error {
  override readonly name = 'RegistroNaoEncontrado';
}

export class RegistroDuplicado extends Error {
  override readonly name = 'RegistroDuplicado';
}

/** Gravação recusada para manter o banco importável: referência ou limite. */
export class ErroIntegridade extends Error {
  override readonly name = 'ErroIntegridade';
}

/** Tabelas que uma gravação em `tabela` precisa ler: ela e as que ela referencia. */
function tabelasDaGravacao(tabela: NomeTabela): NomeTabela[] {
  return [...new Set([tabela, ...REFERENCIAS.filter((r) => r.tabela === tabela).map((r) => r.alvo)])];
}

/** Toda referência do registro aponta para um registro existente (mesmo excluído). */
async function conferirReferencias(tx: IDBTransaction, tabela: NomeTabela, registro: object): Promise<void> {
  for (const referencia of REFERENCIAS.filter((r) => r.tabela === tabela)) {
    if (semReferencia(registro, referencia)) continue;
    const id = idApontado(registro, referencia);
    if ((await aguardar(tx.objectStore(referencia.alvo).count(id))) === 0) {
      throw new ErroIntegridade(`${tabela}.${referencia.campo} aponta para um registro inexistente em ${referencia.alvo}`);
    }
  }
}

function ehGrupo(valor: unknown): valor is (typeof GRUPOS_MUSCULARES)[number] {
  return (GRUPOS_MUSCULARES as readonly unknown[]).includes(valor);
}

/**
 * Contexto de validação de uma gravação: "agora" é o novo `atualizado_em`, que
 * nunca é menor que o relógio. Se o relógio voltou (mais de 24 h) depois de uma
 * edição, `proximoInstante` dá um instante "no futuro" para o relógio atual;
 * medir a partir dele mantém o registro editável (o exportar.ts corta esses
 * instantes para a hora da exportação).
 */
function contextoDaGravacao(atualizado_em: string): Contexto {
  return criarContexto(new Date(atualizado_em));
}

/** Id de um registro novo: fixo no perfil e nas tabelas por músculo, aleatório nas demais. */
function idNovo(tabela: TabelaDados, dados: object): string {
  if (tabela === 'perfil') return ID_PERFIL;
  if (ehTabelaPorMusculo(tabela) && 'musculo' in dados && ehGrupo(dados.musculo)) {
    return idDoMusculo(tabela, dados.musculo);
  }
  return crypto.randomUUID();
}

/** Tabelas que uma transação precisa abrir para gravar em `tabelas` (elas e as referenciadas). */
export function tabelasParaGravar(tabelas: readonly TabelaDados[]): NomeTabela[] {
  return [...new Set(tabelas.flatMap(tabelasDaGravacao))];
}

/**
 * `criar` dentro de uma transação já aberta (abra-a com `tabelasParaGravar`): para gravar
 * vários registros de uma vez, tudo ou nada.
 */
export async function criarNaTransacao<T extends TabelaDados>(
  tx: IDBTransaction,
  tabela: T,
  dados: DadosNovos<T>,
  agora: Date,
): Promise<Tabelas[T]> {
  const store = tx.objectStore(tabela);
  const id = idNovo(tabela, dados);
  const anterior = (await aguardar(store.get(id))) as Tabelas[T] | undefined;
  if (anterior !== undefined && !anterior.excluido) {
    throw new RegistroDuplicado(`Já existe um registro para este músculo em ${tabela}`);
  }
  if (anterior === undefined && (await aguardar(store.count())) >= MAX_REGISTROS[tabela]) {
    throw new ErroIntegridade(
      `Limite de ${String(MAX_REGISTROS[tabela])} registros em ${tabela} atingido (os excluídos também contam).`,
    );
  }
  const atualizado_em = anterior === undefined ? agora.toISOString() : proximoInstante(anterior.atualizado_em, agora);
  const registro = validarRegistro(
    tabela,
    { ...dados, id, atualizado_em, excluido: false },
    tabela,
    contextoDaGravacao(atualizado_em),
  );
  await conferirReferencias(tx, tabela, registro);
  await aguardar(store.put(registro));
  return registro;
}

export function criar<T extends TabelaDados>(
  db: IDBDatabase,
  tabela: T,
  dados: DadosNovos<T>,
  agora: Date = new Date(),
): Promise<Tabelas[T]> {
  return emTransacao(db, tabelasDaGravacao(tabela), 'readwrite', (tx) => criarNaTransacao(tx, tabela, dados, agora));
}

/** Lê o registro atual, aplica `alterar` e grava com `atualizado_em` novo. */
async function alterarNaTransacao<T extends NomeTabela>(
  tx: IDBTransaction,
  tabela: T,
  id: string,
  alterar: (atual: Tabelas[T], atualizado_em: string) => object,
  agora: Date,
): Promise<Tabelas[T]> {
  const store = tx.objectStore(tabela);
  const atual = (await aguardar(store.get(id))) as Tabelas[T] | undefined;
  if (atual === undefined || atual.excluido) {
    throw new RegistroNaoEncontrado(`Registro não encontrado em ${tabela}`);
  }
  const atualizado_em = proximoInstante(atual.atualizado_em, agora);
  const novo = validarRegistro(
    tabela,
    { ...alterar(atual, atualizado_em), id: atual.id, atualizado_em },
    tabela,
    contextoDaGravacao(atualizado_em),
  );
  await conferirReferencias(tx, tabela, novo);
  await aguardar(store.put(novo));
  return novo;
}

function gravarAlteracao<T extends NomeTabela>(
  db: IDBDatabase,
  tabela: T,
  id: string,
  alterar: (atual: Tabelas[T], atualizado_em: string) => object,
  agora: Date,
): Promise<Tabelas[T]> {
  return emTransacao(db, tabelasDaGravacao(tabela), 'readwrite', (tx) =>
    alterarNaTransacao(tx, tabela, id, alterar, agora),
  );
}

/** `atualizar` dentro de uma transação já aberta. */
export function atualizarNaTransacao<T extends TabelaDados>(
  tx: IDBTransaction,
  tabela: T,
  id: string,
  mudancas: Partial<DadosNovos<T>>,
  agora: Date,
): Promise<Tabelas[T]> {
  return alterarNaTransacao(tx, tabela, id, (atual) => ({ ...atual, ...mudancas, excluido: false }), agora);
}

/** `excluir` dentro de uma transação já aberta. */
export function excluirNaTransacao<T extends TabelaDados>(
  tx: IDBTransaction,
  tabela: T,
  id: string,
  agora: Date,
): Promise<Tabelas[T]> {
  return alterarNaTransacao(tx, tabela, id, (atual) => ({ ...atual, excluido: true }), agora);
}

/** Cria ou atualiza o registro único do músculo (prioridade e calibração). */
export async function gravarDoMusculoNaTransacao<T extends TabelaPorMusculo>(
  tx: IDBTransaction,
  tabela: T,
  dados: DadosNovos<T>,
  agora: Date,
): Promise<Tabelas[T]> {
  const id = idDoMusculo(tabela, dados.musculo);
  const atual = (await aguardar(tx.objectStore(tabela).get(id))) as Tabelas[T] | undefined;
  return atual === undefined || atual.excluido
    ? criarNaTransacao(tx, tabela, dados, agora)
    : atualizarNaTransacao(tx, tabela, id, dados, agora);
}

export function gravarDoMusculo<T extends TabelaPorMusculo>(
  db: IDBDatabase,
  tabela: T,
  dados: DadosNovos<T>,
  agora: Date = new Date(),
): Promise<Tabelas[T]> {
  return emTransacao(db, tabela, 'readwrite', (tx) => gravarDoMusculoNaTransacao(tx, tabela, dados, agora));
}

export function atualizar<T extends TabelaDados>(
  db: IDBDatabase,
  tabela: T,
  id: string,
  mudancas: Partial<DadosNovos<T>>,
  agora: Date = new Date(),
): Promise<Tabelas[T]> {
  return emTransacao(db, tabelasDaGravacao(tabela), 'readwrite', (tx) =>
    atualizarNaTransacao(tx, tabela, id, mudancas, agora),
  );
}

export async function excluir(db: IDBDatabase, tabela: TabelaDados, id: string, agora: Date = new Date()): Promise<void> {
  await gravarAlteracao(db, tabela, id, (atual) => ({ ...atual, excluido: true }), agora);
}

/** Registro pelo id, inclusive excluído (ou undefined se não existir). */
export function obter<T extends NomeTabela>(db: IDBDatabase, tabela: T, id: string): Promise<Tabelas[T] | undefined> {
  return emTransacao(db, tabela, 'readonly', (tx) =>
    aguardar(tx.objectStore(tabela).get(id) as IDBRequest<Tabelas[T] | undefined>),
  );
}

/** Todos os registros não excluídos da tabela. */
export async function listarAtivos<T extends NomeTabela>(db: IDBDatabase, tabela: T): Promise<Tabelas[T][]> {
  const todos = await emTransacao(db, tabela, 'readonly', (tx) =>
    aguardar(tx.objectStore(tabela).getAll() as IDBRequest<Tabelas[T][]>),
  );
  return todos.filter((r) => !r.excluido);
}

/** Percorre a store com cursor (um registro por vez na memória) contando os ativos. */
function contarAtivosDaStore(store: IDBObjectStore): Promise<number> {
  return new Promise((resolve, reject) => {
    let ativos = 0;
    const cursor = store.openCursor();
    cursor.onsuccess = () => {
      const atual = cursor.result;
      if (atual === null) {
        resolve(ativos);
        return;
      }
      if (!(atual.value as { excluido: boolean }).excluido) ativos++;
      atual.continue();
    };
    cursor.onerror = () => {
      reject(cursor.error ?? new Error('Falha ao contar registros'));
    };
  });
}

/** Quantos registros ativos há em cada tabela (uma transação só de leitura). */
export function contarAtivos(db: IDBDatabase): Promise<Record<NomeTabela, number>> {
  return emTransacao(db, TABELAS, 'readonly', async (tx) => {
    const contagem = {} as Record<NomeTabela, number>;
    for (const tabela of TABELAS) contagem[tabela] = await contarAtivosDaStore(tx.objectStore(tabela));
    return contagem;
  });
}

export interface UsoDaTabela {
  readonly tabela: NomeTabela;
  /** Registros gravados, inclusive excluídos. */
  readonly usados: number;
  readonly maximo: number;
}

/**
 * Tabelas de dados com uso a partir de `fracao` do limite (padrão 90%), para a
 * interface avisar antes de travar. A config e o perfil (no máximo 1 de 1) não entram.
 */
export function pertoDoLimite(db: IDBDatabase, fracao = 0.9): Promise<UsoDaTabela[]> {
  const tabelas = TABELAS.filter((t) => t !== 'config' && t !== 'perfil');
  return emTransacao(db, tabelas, 'readonly', async (tx) => {
    const perto: UsoDaTabela[] = [];
    for (const tabela of tabelas) {
      const usados = await aguardar(tx.objectStore(tabela).count());
      if (usados >= MAX_REGISTROS[tabela] * fracao) perto.push({ tabela, usados, maximo: MAX_REGISTROS[tabela] });
    }
    return perto;
  });
}

/** O registro único de configuração (criado na abertura do banco). */
export async function lerConfig(db: IDBDatabase): Promise<Config> {
  const [config] = await listarAtivos(db, 'config');
  if (config === undefined) throw new RegistroNaoEncontrado('Configuração não encontrada');
  return config;
}

/**
 * Só as preferências mudam por aqui; a versão do esquema é do próprio banco.
 * Mudar `lembrete_dias` também atualiza `lembrete_atualizado_em`.
 */
export async function atualizarConfig(
  db: IDBDatabase,
  mudancas: Partial<Pick<Config, 'ultimo_backup_em' | 'lembrete_dias'>>,
  agora: Date = new Date(),
): Promise<Config> {
  const config = await lerConfig(db);
  return gravarAlteracao(
    db,
    'config',
    config.id,
    (atual, atualizado_em) => ({
      ...atual,
      ...mudancas,
      ...(mudancas.lembrete_dias === undefined ? {} : { lembrete_atualizado_em: atualizado_em }),
    }),
    agora,
  );
}
