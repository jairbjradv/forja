/**
 * Sessão de treino: começar, retomar e finalizar.
 *
 * "Em andamento" = sessão ativa (`excluido = false`), com `fim = null` e a última
 * atividade (última série, ou o `inicio`) há menos de 12 horas. Uma sessão esquecida
 * aberta de ontem não conta: o treino seguinte começa uma sessão nova. Se ela tiver
 * séries, ainda pode ser finalizada depois (`sessaoPendente`).
 *
 * Sessão sem série nenhuma não é treino feito: finalizar ou descartar a exclui.
 */
import { aguardar, emTransacao } from '../dados/banco';
import { MAX_REGISTROS, criarContexto, validarRegistro } from '../dados/esquema';
import {
  ErroIntegridade,
  RegistroNaoEncontrado,
  atualizarNaTransacao,
  criarNaTransacao,
  excluirNaTransacao,
  gravarDoMusculoNaTransacao,
  tabelasParaGravar,
} from '../dados/repositorio';
import type { DadosNovos, GrupoMuscular, Nota, Serie, Sessao, Treino } from '../dados/tipos';
import { calibracoesDaSessao } from '../recuperacao/calibrar';
import { TABELAS_DO_HISTORICO, lerNaTransacao } from '../recuperacao/leitura';
import { mvrsNoTopo } from '../recuperacao/mvr';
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

/** Horário (ms) da última série ativa de cada sessão; datas inválidas ficam de fora. */
export function ultimasSeries(
  series: readonly Pick<Serie, 'sessao_id' | 'feita_em' | 'excluido'>[],
): ReadonlyMap<string, number> {
  const ultimas = new Map<string, number>();
  for (const { sessao_id, feita_em, excluido } of series) {
    const ms = Date.parse(feita_em);
    if (!excluido && !Number.isNaN(ms)) ultimas.set(sessao_id, Math.max(ms, ultimas.get(sessao_id) ?? ms));
  }
  return ultimas;
}

/** A sessão conta como em andamento neste instante? As 12 h contam da última série. */
export function ehEmAndamento(sessao: Sessao, agora: Date, ultimaSerieMs = -Infinity): boolean {
  if (sessao.excluido || sessao.fim !== null) return false;
  return agora.getTime() - Math.max(Date.parse(sessao.inicio), ultimaSerieMs) < LIMITE_EM_ANDAMENTO_MS;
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

/** As sessões e, havendo alguma sem `fim`, o horário da última série de cada uma. */
async function lerSessoesComSeries(tx: IDBTransaction) {
  const sessoes = await lerSessoes(tx);
  const abertas = sessoes.some((s) => !s.excluido && s.fim === null);
  const series = abertas ? ((await aguardar(tx.objectStore('serie').getAll())) as Serie[]) : [];
  return { sessoes, ultimas: ultimasSeries(series) };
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
  const { sessoes, ultimas } = await emTransacao(db, ['sessao', 'serie'], 'readonly', lerSessoesComSeries);
  const candidatas = sessoes.filter(
    (s) => ehEmAndamento(s, agora, ultimas.get(s.id)) && (treinoId === undefined || s.treino_id === treinoId),
  );
  return maisRecente(candidatas) ?? null;
}

/** Sessão vencida do treino, com séries e sem `fim`: ainda pode ser finalizada. A mais recente, ou null. */
export async function sessaoPendente(db: IDBDatabase, treinoId: string, agora: Date = new Date()): Promise<Sessao | null> {
  const { sessoes, ultimas } = await emTransacao(db, ['sessao', 'serie'], 'readonly', lerSessoesComSeries);
  const candidatas = sessoes.filter((s) => {
    const ultima = ultimas.get(s.id);
    const aberta = !s.excluido && s.fim === null && s.treino_id === treinoId;
    return aberta && ultima !== undefined && !ehEmAndamento(s, agora, ultima);
  });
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
  return await emTransacao(db, ['sessao', 'serie', 'treino'], 'readwrite', async (tx) => {
    const treino = (await aguardar(tx.objectStore('treino').get(dados.treinoId))) as Treino | undefined;
    if (treino === undefined || treino.excluido) throw new RegistroNaoEncontrado('Treino não encontrado');

    const { sessoes, ultimas } = await lerSessoesComSeries(tx);
    const aberta = maisRecente(
      sessoes.filter((s) => ehEmAndamento(s, agora, ultimas.get(s.id)) && s.treino_id === dados.treinoId),
    );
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

/** A sessão acabou (finalizada, descartada ou vencida) enquanto a tela ainda a mostrava. */
export class SessaoEncerrada extends ErroIntegridade {}

/**
 * Grava uma série só se a sessão ainda estiver em andamento, conferindo na mesma
 * transação: uma tela esquecida aberta de um dia para o outro não reabre o treino.
 * Senão, lança SessaoEncerrada e nada é gravado.
 */
export function gravarSerie(db: IDBDatabase, dados: DadosNovos<'serie'>, agora: Date = new Date()): Promise<Serie> {
  return emTransacao(db, tabelasParaGravar(['serie']), 'readwrite', async (tx) => {
    const sessao = (await aguardar(tx.objectStore('sessao').get(dados.sessao_id))) as Sessao | undefined;
    const ultima = ultimasSeries(await seriesDaSessao(tx, dados.sessao_id)).get(dados.sessao_id);
    if (sessao === undefined || !ehEmAndamento(sessao, agora, ultima)) {
      throw new SessaoEncerrada('Esse treino já tinha acabado, então a série não foi gravada. Comece o treino de novo.');
    }
    return await criarNaTransacao(tx, 'serie', dados, agora);
  });
}

const TABELAS_DO_FIM = [
  ...new Set([
    ...tabelasParaGravar(['sessao', 'dor_checkin', 'calibracao_musculo', 'musculo_prioridade']),
    ...TABELAS_DO_HISTORICO,
  ]),
];

async function lerSessaoAtiva(tx: IDBTransaction, sessaoId: string): Promise<Sessao> {
  const sessao = (await aguardar(tx.objectStore('sessao').get(sessaoId))) as Sessao | undefined;
  if (sessao === undefined) throw new RegistroNaoEncontrado('Sessão não encontrada');
  return sessao;
}

async function seriesDaSessao(tx: IDBTransaction, sessaoId: string): Promise<Serie[]> {
  const series = (await aguardar(tx.objectStore('serie').getAll())) as Serie[];
  return series.filter((s) => s.sessao_id === sessaoId && !s.excluido);
}

/**
 * Exclui uma sessão aberta sem nenhuma série (começou sem querer). Com séries, ou já
 * finalizada ou descartada, devolve como está.
 */
export function descartarSessao(db: IDBDatabase, sessaoId: string, agora: Date = new Date()): Promise<Sessao> {
  return emTransacao(db, [...tabelasParaGravar(['sessao']), 'serie'], 'readwrite', async (tx) => {
    const atual = await lerSessaoAtiva(tx, sessaoId);
    if (atual.excluido || atual.fim !== null || (await seriesDaSessao(tx, sessaoId)).length > 0) return atual;
    return await excluirNaTransacao(tx, 'sessao', sessaoId, agora);
  });
}

/**
 * Encerra a sessão, grava as respostas (sem `respostas`, nada além do fim), calibra os
 * músculos e registra o MVR de quem chegou ao topo da faixa, tudo numa transação: a
 * calibração acontece uma única vez por sessão. `fim` = agora ou, se a sessão já venceu,
 * o horário da última série; nunca antes do início. Sem série nenhuma, a sessão é
 * descartada (não conta como treino feito). Já finalizada: devolve como está.
 * Lança RegistroNaoEncontrado se a sessão não existir.
 */
export function finalizarSessao(
  db: IDBDatabase,
  sessaoId: string,
  agora: Date = new Date(),
  respostas?: RespostasFinais,
): Promise<Sessao> {
  return emTransacao(db, TABELAS_DO_FIM, 'readwrite', async (tx) => {
    const atual = await lerSessaoAtiva(tx, sessaoId);
    if (atual.excluido) throw new RegistroNaoEncontrado('Sessão não encontrada');
    if (atual.fim !== null) return atual;
    const series = await seriesDaSessao(tx, sessaoId);
    if (series.length === 0) return await excluirNaTransacao(tx, 'sessao', sessaoId, agora);

    const ultima = ultimasSeries(series).get(sessaoId);
    const referencia = ehEmAndamento(atual, agora, ultima) ? agora.getTime() : (ultima ?? agora.getTime());
    const fim = new Date(Math.max(referencia, Date.parse(atual.inicio))).toISOString();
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
    const dados = await lerNaTransacao(tx);
    for (const calibracao of calibracoesDaSessao(dados, sessaoId, agora)) {
      await gravarDoMusculoNaTransacao(tx, 'calibracao_musculo', calibracao, agora);
    }
    for (const prioridade of mvrsNoTopo(dados, agora)) {
      await gravarDoMusculoNaTransacao(tx, 'musculo_prioridade', prioridade, agora);
    }
    return sessao;
  });
}
