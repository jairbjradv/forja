/** Leitura e gravação das telas de adicionar e de cadastrar/editar exercício. */
import type { EntradaCatalogo } from '../../catalogo/converter';
import { aguardar, emTransacao, proximoInstante } from '../../dados/banco';
import { MAX_REGISTROS, criarContexto, validarRegistro } from '../../dados/esquema';
import { ErroIntegridade, RegistroNaoEncontrado, listarAtivos, obter } from '../../dados/repositorio';
import type { DadosNovos, Exercicio, Tabelas, Treino, TreinoExercicio } from '../../dados/tipos';
import { PLANO_VAZIO } from '../treino/plano';
import { normalizar } from './busca';
import { nomeDoCatalogo, valoresDoCatalogo, type ValoresExercicio } from './conversao';

/** Outro exercício ativo já usa este nome. */
export class NomeEmUso extends Error {
  override readonly name = 'NomeEmUso';
}

/** O exercício já está neste treino. */
export class JaNoTreino extends Error {
  override readonly name = 'JaNoTreino';
}

/** Segunda primeiro, domingo por último; sem dia, no fim. */
function posicaoNaSemana(treino: Treino): number {
  const posicoes = treino.dias_semana.map((d) => (d + 6) % 7);
  return posicoes.length === 0 ? 99 : Math.min(...posicoes);
}

export async function listarTreinos(db: IDBDatabase): Promise<Treino[]> {
  const treinos = await listarAtivos(db, 'treino');
  return treinos.sort((a, b) => posicaoNaSemana(a) - posicaoNaSemana(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// ------------------------------------------------------------------ adicionar

/** Os exercícios que a pessoa já tem, prontos para casar com as entradas do catálogo. */
export interface JaCadastrados {
  /** Os que vieram de algum catálogo, pelo id dele. */
  readonly porId: ReadonlyMap<string, Exercicio>;
  /** Todos, pelo nome normalizado. */
  readonly porNome: ReadonlyMap<string, Exercicio>;
}

/**
 * Se dois exercícios dividem a chave (possível depois de juntar backups), vale o que já está no
 * treino: assim o aviso "já está neste treino" não é contornado pelo outro.
 */
export function indexarCadastrados(exercicios: readonly Exercicio[], noTreino: ReadonlySet<string>): JaCadastrados {
  const porId = new Map<string, Exercicio>();
  const porNome = new Map<string, Exercicio>();
  const guardar = (mapa: Map<string, Exercicio>, chave: string, exercicio: Exercicio): void => {
    if (!mapa.has(chave) || noTreino.has(exercicio.id)) mapa.set(chave, exercicio);
  };
  for (const exercicio of exercicios) {
    if (exercicio.catalogo_id !== null) guardar(porId, exercicio.catalogo_id, exercicio);
    guardar(porNome, normalizar(exercicio.nome), exercicio);
  }
  return { porId, porNome };
}

/**
 * O exercício da pessoa que corresponde à entrada: pelo id do catálogo ou pelo mesmo nome
 * (criado à mão, importado ou do catálogo anterior). É reaproveitado como está.
 */
export function cadastradoPara({ porId, porNome }: JaCadastrados, entrada: EntradaCatalogo): Exercicio | undefined {
  return porId.get(entrada.i) ?? porNome.get(normalizar(nomeDoCatalogo(entrada)));
}

export interface DadosAdicionar {
  readonly treino: Treino | null;
  /** Exercícios ativos já cadastrados. */
  readonly cadastrados: JaCadastrados;
  /** Ids dos exercícios que já estão neste treino. */
  readonly noTreino: ReadonlySet<string>;
}

export async function lerAdicionar(db: IDBDatabase, treinoId: string): Promise<DadosAdicionar> {
  const treino = await obter(db, 'treino', treinoId);
  const [exercicios, ligacoes] = await Promise.all([listarAtivos(db, 'exercicio'), listarAtivos(db, 'treino_exercicio')]);
  const noTreino = exerciciosDoTreino(ligacoes, treinoId);
  return {
    treino: treino === undefined || treino.excluido ? null : treino,
    cadastrados: indexarCadastrados(exercicios, noTreino),
    noTreino,
  };
}

/** Ids dos exercícios que o treino usa: os principais e os alternativos. */
export function exerciciosDoTreino(ligacoes: readonly TreinoExercicio[], treinoId: string): Set<string> {
  const ids = new Set<string>();
  for (const l of ligacoes) {
    if (l.treino_id !== treinoId) continue;
    ids.add(l.exercicio_id);
    if (l.alternativa_id !== null) ids.add(l.alternativa_id);
  }
  return ids;
}

/** Ordem da próxima ligação no treino: depois da última. */
function proximaOrdem(ligacoes: readonly TreinoExercicio[], treinoId: string): number {
  return ligacoes.reduce((maior, l) => (l.treino_id === treinoId ? Math.max(maior, l.ordem) : maior), -1) + 1;
}

// As gravações abaixo rodam cada uma numa ÚNICA transação (exercício, ligação e o treino
// apontado), como `iniciarSessao` e `semearTreinos`: a checagem de nome e o reaproveitamento
// do exercício já cadastrado (por id ou nome) acontecem dentro dela, então duas abas ou dois toques seguidos não duplicam e uma
// falha no meio não deixa exercício sem ligação nem ligação órfã. Se a conexão cair e o
// `comBanco` repetir a ação, a transação anterior não gravou nada.
const TABELAS_DE_GRAVACAO = ['exercicio', 'treino', 'treino_exercicio'] as const;

function lerTodos<T extends 'exercicio' | 'treino_exercicio'>(tx: IDBTransaction, tabela: T): Promise<Tabelas[T][]> {
  return aguardar(tx.objectStore(tabela).getAll() as IDBRequest<Tabelas[T][]>);
}

const ativosDe = <R extends { readonly excluido: boolean }>(registros: readonly R[]): R[] =>
  registros.filter((r) => !r.excluido);

/**
 * Grava um registro novo (`anterior` ausente) ou uma alteração dele, com as mesmas regras do
 * repositório: esquema, limite de registros e `atualizado_em` sempre crescente.
 */
async function gravarRegistro<T extends 'exercicio' | 'treino_exercicio'>(
  tx: IDBTransaction,
  tabela: T,
  id: string,
  dados: DadosNovos<T> & { readonly excluido?: boolean },
  agora: Date,
  anterior?: Tabelas[T],
): Promise<Tabelas[T]> {
  const store = tx.objectStore(tabela);
  if (anterior === undefined && (await aguardar(store.count())) >= MAX_REGISTROS[tabela]) {
    throw new ErroIntegridade(
      `Limite de ${String(MAX_REGISTROS[tabela])} registros em ${tabela} atingido (os excluídos também contam).`,
    );
  }
  const atualizado_em = anterior === undefined ? agora.toISOString() : proximoInstante(anterior.atualizado_em, agora);
  const registro = validarRegistro(
    tabela,
    { excluido: false, ...dados, id, atualizado_em },
    tabela,
    criarContexto(new Date(atualizado_em)),
  );
  await aguardar(store.put(registro));
  return registro;
}

/** A ligação precisa apontar para um treino que existe (mesmo excluído), como no repositório. */
async function conferirTreino(tx: IDBTransaction, treinoId: string): Promise<void> {
  if ((await aguardar(tx.objectStore('treino').count(treinoId))) === 0) {
    throw new ErroIntegridade('treino_exercicio.treino_id aponta para um registro inexistente em treino');
  }
}

function dadosDoExercicio(v: ValoresExercicio): DadosNovos<'exercicio'> {
  return {
    catalogo_id: v.catalogoId,
    nome: v.nome,
    equipamento: v.equipamento,
    estabilidade: v.estabilidade,
    incremento_kg: v.incremento,
    musculos_principais: v.principais,
    musculos_secundarios: v.secundarios,
  };
}

/** Cria o exercício da entrada do catálogo (quando a pessoa ainda não tem um que corresponda). */
function criarDaEntrada(tx: IDBTransaction, entrada: EntradaCatalogo, agora: Date): Promise<Exercicio> {
  return gravarRegistro(tx, 'exercicio', crypto.randomUUID(), dadosDoExercicio(valoresDoCatalogo(entrada)), agora);
}

/**
 * Faz do exercício do catálogo a alternativa da linha do treino cujo principal é `principalId`.
 * `JaNoTreino` se o treino já o usa em outro lugar.
 */
export function definirAlternativaDoCatalogo(
  db: IDBDatabase,
  entrada: EntradaCatalogo,
  treinoId: string,
  principalId: string,
  agora: Date,
): Promise<Exercicio> {
  return emTransacao(db, TABELAS_DE_GRAVACAO, 'readwrite', async (tx) => {
    const [exercicios, ligacoes] = await Promise.all([
      lerTodos(tx, 'exercicio').then(ativosDe),
      lerTodos(tx, 'treino_exercicio').then(ativosDe),
    ]);
    const linha = ligacoes.find((l) => l.treino_id === treinoId && l.exercicio_id === principalId);
    if (linha === undefined) throw new RegistroNaoEncontrado('Registro não encontrado em treino_exercicio');
    const noTreino = exerciciosDoTreino(ligacoes, treinoId);
    const existente = cadastradoPara(indexarCadastrados(exercicios, noTreino), entrada);
    if (existente !== undefined) {
      if (existente.id === linha.alternativa_id) return existente;
      if (noTreino.has(existente.id)) throw new JaNoTreino(existente.nome);
    }
    const exercicio = existente ?? (await criarDaEntrada(tx, entrada, agora));
    await gravarRegistro(tx, 'treino_exercicio', linha.id, { ...linha, alternativa_id: exercicio.id }, agora, linha);
    return exercicio;
  });
}

/**
 * Põe um exercício do catálogo no treino. Reaproveita, sem alterar, o exercício já cadastrado
 * que corresponde à entrada (`cadastradoPara`); senão cria. Lança `JaNoTreino` se ele já está
 * no treino.
 */
export function adicionarDoCatalogo(
  db: IDBDatabase,
  entrada: EntradaCatalogo,
  treinoId: string,
  series: number,
  agora: Date,
): Promise<Exercicio> {
  return emTransacao(db, TABELAS_DE_GRAVACAO, 'readwrite', async (tx) => {
    const [exercicios, ligacoes] = await Promise.all([
      lerTodos(tx, 'exercicio').then(ativosDe),
      lerTodos(tx, 'treino_exercicio').then(ativosDe),
    ]);
    const noTreino = exerciciosDoTreino(ligacoes, treinoId);
    const existente = cadastradoPara(indexarCadastrados(exercicios, noTreino), entrada);
    if (existente !== undefined && noTreino.has(existente.id)) throw new JaNoTreino(existente.nome);
    await conferirTreino(tx, treinoId);
    const exercicio = existente ?? (await criarDaEntrada(tx, entrada, agora));
    await gravarRegistro(
      tx,
      'treino_exercicio',
      crypto.randomUUID(),
      { treino_id: treinoId, exercicio_id: exercicio.id, ordem: proximaOrdem(ligacoes, treinoId), series_planejadas: series, ...PLANO_VAZIO },
      agora,
    );
    return exercicio;
  });
}

// ------------------------------------------------------------------ formulário

export interface DadosFormulario {
  readonly treinos: readonly Treino[];
  /** Em edição: o exercício (null se não existe ou foi excluído). Em cadastro: undefined. */
  readonly exercicio: Exercicio | null | undefined;
  /** Séries planejadas por treino, do exercício em edição. */
  readonly planejadas: ReadonlyMap<string, number>;
}

export async function lerFormulario(db: IDBDatabase, exercicioId: string | undefined): Promise<DadosFormulario> {
  const treinos = await listarTreinos(db);
  if (exercicioId === undefined) return { treinos, exercicio: undefined, planejadas: new Map() };
  const encontrado = await obter(db, 'exercicio', exercicioId);
  const exercicio = encontrado === undefined || encontrado.excluido ? null : encontrado;
  const ligacoes = exercicio === null ? [] : await listarAtivos(db, 'treino_exercicio');
  const planejadas = new Map(
    ligacoes.filter((l) => l.exercicio_id === exercicioId).map((l) => [l.treino_id, l.series_planejadas] as const),
  );
  return { treinos, exercicio, planejadas };
}

export interface PedidoSalvar {
  /**
   * Id do exercício. Em edição, o do exercício existente. Em cadastro (`novo`), um id novo que o
   * formulário gera UMA vez: se a ação for repetida, o exercício já gravado com esse id é
   * atualizado em vez de acusar nome em uso ou duplicar.
   */
  readonly exercicioId: string;
  /** Cadastro: cria o exercício se o id ainda não existe. Sem isto, id inexistente é erro. */
  readonly novo: boolean;
  readonly valores: ValoresExercicio;
  /** Treinos oferecidos no formulário: séries planejadas dos marcados (os outros não aparecem aqui). */
  readonly treinos: ReadonlyMap<string, number>;
  /** Todos os treinos oferecidos (marcados ou não). */
  readonly treinosOferecidos: readonly string[];
}

/**
 * Grava o exercício e as ligações com os treinos, tudo numa transação só (ou grava tudo, ou nada).
 * Lança `NomeEmUso` se o nome já é de outro exercício ativo.
 */
export function salvarExercicio(db: IDBDatabase, pedido: PedidoSalvar, agora: Date): Promise<Exercicio> {
  const { valores, exercicioId } = pedido;
  return emTransacao(db, TABELAS_DE_GRAVACAO, 'readwrite', async (tx) => {
    const todos = await lerTodos(tx, 'exercicio');
    const nome = normalizar(valores.nome);
    if (ativosDe(todos).some((e) => e.id !== exercicioId && normalizar(e.nome) === nome)) throw new NomeEmUso(valores.nome);

    const atual = todos.find((e) => e.id === exercicioId);
    let exercicio: Exercicio;
    if (atual !== undefined && !atual.excluido) {
      const dados = { ...atual, ...dadosDoExercicio(valores), catalogo_id: atual.catalogo_id };
      exercicio = await gravarRegistro(tx, 'exercicio', exercicioId, dados, agora, atual);
    } else if (pedido.novo && atual === undefined) {
      exercicio = await gravarRegistro(tx, 'exercicio', exercicioId, dadosDoExercicio(valores), agora);
    } else {
      throw new RegistroNaoEncontrado('Registro não encontrado em exercicio');
    }

    const ligacoes = ativosDe(await lerTodos(tx, 'treino_exercicio'));
    for (const treinoId of pedido.treinosOferecidos) {
      const existente = ligacoes.find((l) => l.treino_id === treinoId && l.exercicio_id === exercicio.id);
      const series = pedido.treinos.get(treinoId);
      if (series === undefined) {
        if (existente !== undefined) await gravarRegistro(tx, 'treino_exercicio', existente.id, { ...existente, excluido: true }, agora, existente);
      } else if (existente === undefined) {
        // Já é a alternativa de uma linha deste treino: uma linha própria contaria as séries duas vezes.
        if (exerciciosDoTreino(ligacoes, treinoId).has(exercicio.id)) throw new JaNoTreino(exercicio.nome);
        await conferirTreino(tx, treinoId);
        await gravarRegistro(
          tx,
          'treino_exercicio',
          crypto.randomUUID(),
          { treino_id: treinoId, exercicio_id: exercicio.id, ordem: proximaOrdem(ligacoes, treinoId), series_planejadas: series, ...PLANO_VAZIO },
          agora,
        );
      } else if (existente.series_planejadas !== series) {
        await gravarRegistro(tx, 'treino_exercicio', existente.id, { ...existente, series_planejadas: series }, agora, existente);
      }
    }
    return exercicio;
  });
}

/**
 * Exclusão lógica do exercício e das ligações dele com os treinos (as séries ficam no histórico),
 * numa transação só. Repetir é inofensivo: o que já está excluído (ou não existe) fica como está.
 */
export function excluirExercicio(db: IDBDatabase, exercicioId: string, agora: Date): Promise<void> {
  return emTransacao(db, TABELAS_DE_GRAVACAO, 'readwrite', async (tx) => {
    const atual = (await lerTodos(tx, 'exercicio')).find((e) => e.id === exercicioId);
    if (atual !== undefined && !atual.excluido) {
      await gravarRegistro(tx, 'exercicio', exercicioId, { ...atual, excluido: true }, agora, atual);
    }
    const ligacoes = ativosDe(await lerTodos(tx, 'treino_exercicio'));
    const ativos = new Set(ativosDe(await lerTodos(tx, 'exercicio')).map((e) => e.id));
    for (const ligacao of ligacoes) {
      const alternativa = ligacao.alternativa_id;
      const promover =
        ligacao.exercicio_id === exercicioId &&
        alternativa !== null &&
        ativos.has(alternativa) &&
        !ligacoes.some((l) => l.treino_id === ligacao.treino_id && l.exercicio_id === alternativa);
      if (promover) {
        // "Hack ou Pêndulo" sem o Hack: o Pêndulo assume a linha, com o plano.
        const promovida = { ...ligacao, exercicio_id: alternativa, alternativa_id: null };
        await gravarRegistro(tx, 'treino_exercicio', ligacao.id, promovida, agora, ligacao);
      } else if (ligacao.exercicio_id === exercicioId) {
        await gravarRegistro(tx, 'treino_exercicio', ligacao.id, { ...ligacao, excluido: true }, agora, ligacao);
      } else if (ligacao.alternativa_id === exercicioId) {
        // Era só a alternativa: a linha do treino fica, sem ela.
        await gravarRegistro(tx, 'treino_exercicio', ligacao.id, { ...ligacao, alternativa_id: null }, agora, ligacao);
      }
    }
  });
}
