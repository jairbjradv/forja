/** Criar, editar e excluir treinos (nome e dias da semana) com as mesmas regras do repositório. */
import { aguardar, emTransacao, proximoInstante } from '../../dados/banco';
import { MAX_REGISTROS, criarContexto, validarRegistro } from '../../dados/esquema';
import { ErroIntegridade, RegistroNaoEncontrado } from '../../dados/repositorio';
import type { DiaSemana, Treino, TreinoExercicio } from '../../dados/tipos';

/** Outro treino ativo já usa este nome. */
export class NomeDeTreinoEmUso extends Error {
  override readonly name = 'NomeDeTreinoEmUso';
}

/** Nomes sugeridos na tela de treino; cada pessoa monta a divisão do seu jeito. */
export const NOMES_SUGERIDOS: readonly string[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'Upper A',
  'Upper B',
  'Lower A',
  'Lower B',
];

/** Dias na ordem da semana brasileira (segunda primeiro, domingo por último). */
export const DIAS_NA_ORDEM: readonly DiaSemana[] = [1, 2, 3, 4, 5, 6, 0];

/** Para comparar nomes: sem acento, sem diferença de caixa e sem espaço sobrando. */
export function chaveDoNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface PedidoTreino {
  /** Id do treino; ao criar, é gerado uma vez pela tela (repetir o pedido atualiza o mesmo registro). */
  readonly treinoId: string;
  readonly novo: boolean;
  readonly nome: string;
  readonly dias: readonly DiaSemana[];
}

/** Grava (esquema, limite de registros e `atualizado_em` sempre crescente) dentro da transação. */
async function gravar(
  tx: IDBTransaction,
  tabela: 'treino' | 'treino_exercicio',
  id: string,
  dados: object,
  agora: Date,
  anterior: { readonly atualizado_em: string } | undefined,
): Promise<void> {
  const store = tx.objectStore(tabela);
  if (anterior === undefined && (await aguardar(store.count())) >= MAX_REGISTROS[tabela]) {
    throw new ErroIntegridade(
      `Limite de ${String(MAX_REGISTROS[tabela])} registros em ${tabela} atingido (os excluídos também contam).`,
    );
  }
  const atualizado_em = anterior === undefined ? agora.toISOString() : proximoInstante(anterior.atualizado_em, agora);
  const valido = validarRegistro(
    tabela,
    { excluido: false, ...dados, id, atualizado_em },
    tabela,
    criarContexto(new Date(atualizado_em)),
  );
  await aguardar(store.put(valido));
}

/**
 * Cria ou atualiza um treino numa única transação.
 * `NomeDeTreinoEmUso` se outro treino ativo tem o mesmo nome; `RegistroNaoEncontrado` se é edição
 * de um treino que não existe mais.
 */
export function salvarTreino(db: IDBDatabase, pedido: PedidoTreino, agora: Date): Promise<string> {
  const dias = [...new Set(pedido.dias)].sort((a, b) => a - b);
  return emTransacao(db, ['treino'], 'readwrite', async (tx) => {
    const todos = await aguardar(tx.objectStore('treino').getAll() as IDBRequest<Treino[]>);
    const chave = chaveDoNome(pedido.nome);
    if (todos.some((t) => !t.excluido && t.id !== pedido.treinoId && chaveDoNome(t.nome) === chave)) {
      throw new NomeDeTreinoEmUso(pedido.nome);
    }
    const atual = todos.find((t) => t.id === pedido.treinoId);
    if (atual !== undefined && !atual.excluido) {
      await gravar(tx, 'treino', atual.id, { ...atual, nome: pedido.nome, dias_semana: dias }, agora, atual);
    } else if (pedido.novo && atual === undefined) {
      await gravar(tx, 'treino', pedido.treinoId, { nome: pedido.nome, dias_semana: dias }, agora, undefined);
    } else {
      throw new RegistroNaoEncontrado('Registro não encontrado em treino');
    }
    return pedido.treinoId;
  });
}

/**
 * Exclui o treino e as ligações dele com exercícios (os exercícios e as séries já registradas ficam).
 * Idempotente: excluir um treino já excluído ou inexistente não dá erro.
 */
export function excluirTreino(db: IDBDatabase, treinoId: string, agora: Date): Promise<void> {
  return emTransacao(db, ['treino', 'treino_exercicio'], 'readwrite', async (tx) => {
    const atual = (await aguardar(tx.objectStore('treino').get(treinoId))) as Treino | undefined;
    if (atual === undefined || atual.excluido) return;
    const ligacoes = await aguardar(
      tx.objectStore('treino_exercicio').getAll() as IDBRequest<TreinoExercicio[]>,
    );
    await gravar(tx, 'treino', atual.id, { ...atual, excluido: true }, agora, atual);
    for (const ligacao of ligacoes) {
      if (ligacao.treino_id === treinoId && !ligacao.excluido) {
        await gravar(tx, 'treino_exercicio', ligacao.id, { ...ligacao, excluido: true }, agora, ligacao);
      }
    }
  });
}
