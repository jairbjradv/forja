/**
 * Sessão de treino: começar, retomar e finalizar.
 *
 * "Em andamento" = sessão ativa (`excluido = false`), com `fim = null` e `inicio`
 * há menos de 12 horas. Uma sessão esquecida aberta de ontem não conta: o treino
 * seguinte começa uma sessão nova.
 */
import { aguardar, emTransacao } from '../dados/banco';
import { MAX_REGISTROS, criarContexto, validarRegistro } from '../dados/esquema';
import {
  ErroIntegridade,
  RegistroNaoEncontrado,
  atualizarNaTransacao,
  criarNaTransacao,
  gravarDoMusculoNaTransacao,
  tabelasParaGravar,
} from '../dados/repositorio';
import type { GrupoMuscular, Nota, Sessao, Treino } from '../dados/tipos';
import { calibracoesDaSessao } from '../recuperacao/calibrar';
import { TABELAS_DO_HISTORICO, lerNaTransacao } from '../recuperacao/leitura';
import { deveOferecerReducao } from '../regras';

/** Depois disto, uma sessão sem `fim` deixa de contar como em andamento. */
export const LIMITE_EM_ANDAMENTO_MS = 12 * 60 * 60 * 1000;

export interface DadosIniciarSessao {
  readonly treinoId: string;
  /** Energia do check-in (1 a 5), ou null se não respondeu / pulou. */
  readonly energia: Nota | null;
  /** `escolhaParaReduzir5(energia, escolha)`: só vale com energia 1 ou 2. */
  readonly reduzir_5: boolean;
  /** Começou sem responder o check-in. Exige `energia = null` e `reduzir_5 = false`. */
  readonly pulou_checkin: boolean;
}

/** A sessão conta como em andamento neste instante? */
export function ehEmAndamento(sessao: Sessao, agora: Date): boolean {
  if (sessao.excluido || sessao.fim !== null) return false;
  return agora.getTime() - Date.parse(sessao.inicio) < LIMITE_EM_ANDAMENTO_MS;
}

/** A mais recente (maior `inicio`; empate pelo maior id, para não depender da ordem). */
function maisRecente(sessoes: readonly Sessao[]): Sessao | undefined {
  return sessoes.reduce<Sessao | undefined>((melhor, atual) => {
    if (melhor === undefined) return atual;
    const a = Date.parse(atual.inicio);
    const b = Date.parse(melhor.inicio);
    return a > b || (a === b && atual.id > melhor.id) ? atual : melhor;
  }, undefined);
}

async function lerSessoes(tx: IDBTransaction): Promise<Sessao[]> {
  return (await aguardar(tx.objectStore('sessao').getAll())) as Sessao[];
}

/**
 * A sessão em andamento do treino (ou de qualquer treino, sem `treinoId`).
 * Devolve a mais recente, ou null.
 */
export async function sessaoEmAndamento(
  db: IDBDatabase,
  treinoId?: string,
  agora: Date = new Date(),
): Promise<Sessao | null> {
  const todas = await emTransacao(db, 'sessao', 'readonly', lerSessoes);
  const candidatas = todas.filter(
    (s) => ehEmAndamento(s, agora) && (treinoId === undefined || s.treino_id === treinoId),
  );
  return maisRecente(candidatas) ?? null;
}

function conferirDados({ energia, reduzir_5, pulou_checkin }: DadosIniciarSessao): void {
  if (reduzir_5 && !deveOferecerReducao(energia)) {
    throw new RangeError('Reduzir 5% só vale com energia 1 ou 2');
  }
  if (pulou_checkin && (energia !== null || reduzir_5)) {
    throw new RangeError('Check-in pulado não pode ter energia nem Reduzir 5%');
  }
}

/**
 * Começa o treino. Se já houver sessão em andamento do MESMO treino, devolve
 * essa (retoma, não duplica; o check-in novo é ignorado). Tudo numa transação:
 * dois toques seguidos não criam duas sessões.
 *
 * Lança RangeError se os dados forem incoerentes e RegistroNaoEncontrado se o
 * treino não existir (ou estiver excluído).
 */
export async function iniciarSessao(db: IDBDatabase, dados: DadosIniciarSessao, agora: Date = new Date()): Promise<Sessao> {
  conferirDados(dados);
  return await emTransacao(db, ['sessao', 'treino'], 'readwrite', async (tx) => {
    const treino = (await aguardar(tx.objectStore('treino').get(dados.treinoId))) as Treino | undefined;
    if (treino === undefined || treino.excluido) throw new RegistroNaoEncontrado('Treino não encontrado');

    const sessoes = await lerSessoes(tx);
    const aberta = maisRecente(sessoes.filter((s) => ehEmAndamento(s, agora) && s.treino_id === dados.treinoId));
    if (aberta !== undefined) return aberta;

    if (sessoes.length >= MAX_REGISTROS.sessao) {
      throw new ErroIntegridade(`Limite de ${String(MAX_REGISTROS.sessao)} registros em sessao atingido (os excluídos também contam).`);
    }
    const sessao = validarRegistro(
      'sessao',
      {
        id: crypto.randomUUID(),
        atualizado_em: agora.toISOString(),
        excluido: false,
        treino_id: dados.treinoId,
        inicio: agora.toISOString(),
        fim: null,
        sono: null,
        energia: dados.energia,
        estresse: null,
        dor_articular: null,
        reduzir_5: dados.reduzir_5,
        pulou_checkin: dados.pulou_checkin,
        so_cansaco: null,
      },
      'sessao',
      criarContexto(agora),
    );
    await aguardar(tx.objectStore('sessao').put(sessao));
    return sessao;
  });
}

/**
 * Começa o treino sem perguntar nada (as perguntas vêm no fim). `pulou_checkin` fica
 * true até a pessoa responder alguma coisa ao finalizar.
 */
export function comecarTreino(db: IDBDatabase, treinoId: string, agora: Date = new Date()): Promise<Sessao> {
  return iniciarSessao(db, { treinoId, energia: null, reduzir_5: false, pulou_checkin: true }, agora);
}

/** Respostas do fim do treino; null = não respondeu. */
export interface RespostasFinais {
  readonly energia: Nota | null;
  readonly sono: Nota | null;
  readonly dor_articular: Nota | null;
  readonly so_cansaco: boolean | null;
  readonly dores: readonly { readonly musculo: GrupoMuscular; readonly nota: Nota }[];
}

const TABELAS_DO_FIM = [...new Set([...tabelasParaGravar(['sessao', 'dor_checkin', 'calibracao_musculo']), ...TABELAS_DO_HISTORICO])];

/**
 * Encerra a sessão (`fim` = agora; nunca antes do início, se o relógio voltou), grava as
 * respostas (sem `respostas`, nada além do fim) e calibra os músculos, tudo numa
 * transação: a calibração acontece uma única vez por sessão. Já finalizada: devolve
 * como está, sem mexer. Lança RegistroNaoEncontrado se a sessão não existir.
 */
export function finalizarSessao(
  db: IDBDatabase,
  sessaoId: string,
  agora: Date = new Date(),
  respostas?: RespostasFinais,
): Promise<Sessao> {
  return emTransacao(db, TABELAS_DO_FIM, 'readwrite', async (tx) => {
    const atual = (await aguardar(tx.objectStore('sessao').get(sessaoId))) as Sessao | undefined;
    if (atual === undefined || atual.excluido) throw new RegistroNaoEncontrado('Sessão não encontrada');
    if (atual.fim !== null) return atual;

    const fim = new Date(Math.max(agora.getTime(), Date.parse(atual.inicio))).toISOString();
    let mudancas: Partial<Sessao> = { fim };
    if (respostas !== undefined) {
      const { dores, ...notas } = respostas;
      const respondeu = dores.length > 0 || Object.values(notas).some((v) => v !== null);
      mudancas = { fim, ...notas, pulou_checkin: atual.pulou_checkin && !respondeu };
    }
    const sessao = await atualizarNaTransacao(tx, 'sessao', sessaoId, mudancas, agora);
    for (const { musculo, nota } of respostas?.dores ?? []) {
      await criarNaTransacao(tx, 'dor_checkin', { sessao_id: sessaoId, musculo, nota }, agora);
    }
    for (const calibracao of calibracoesDaSessao(await lerNaTransacao(tx), sessaoId, agora)) {
      await gravarDoMusculoNaTransacao(tx, 'calibracao_musculo', calibracao, agora);
    }
    return sessao;
  });
}
