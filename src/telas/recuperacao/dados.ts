/** Sugestões do treino (fluxograma, alertas e deload) e a gravação da resposta. */
import { aguardar, emTransacao } from '../../dados/banco';
import { criarNaTransacao, gravarDoMusculoNaTransacao, tabelasParaGravar } from '../../dados/repositorio';
import { GRUPOS_MUSCULARES, type GrupoMuscular, type Sugestao } from '../../dados/tipos';
import { lerRecuperacao } from '../../recuperacao/leitura';
import {
  SUGESTAO_DELOAD,
  avaliarAlertas,
  avaliarVolume,
  dadosParaNivel,
  ehPrimeiroTreinoDaSemana,
  prioridadeDe,
  type Alertas,
  type AvaliacaoVolume,
  type DadosPrioridade,
} from '../../regras/fadiga';
import { inicioDaSemana } from '../../regras/fadiga/datas';

export interface SugestaoDeVolume {
  readonly musculo: GrupoMuscular;
  readonly prioridade: DadosPrioridade;
  readonly avaliacao: AvaliacaoVolume;
}

export interface Conselhos {
  readonly alertas: Alertas;
  /** Aumentar ou reduzir, ainda sem resposta nesta semana. */
  readonly pendentes: readonly SugestaoDeVolume[];
  /** Músculos treinados na semana passada que ficam como estão (com o porquê). */
  readonly mantidos: readonly SugestaoDeVolume[];
}

const PREFIXO_VOLUME = 'volume_';

/** null = histórico com data inválida: sem sugestões. */
export async function lerConselhos(db: IDBDatabase, sessaoId: string, agora: Date): Promise<Conselhos | null> {
  const { historico, musculo_prioridade, sugestao, sessao } = await lerRecuperacao(db);
  if (historico === null) return null;
  const agoraMs = agora.getTime();
  const alertas = avaliarAlertas(historico, agoraMs);
  if (!ehPrimeiroTreinoDaSemana(historico, sessaoId)) return { alertas, pendentes: [], mantidos: [] };

  const segunda = inicioDaSemana(agoraMs);
  // Com as descartadas: o que foi respondido nelas não volta a ser perguntado.
  const daSemana = new Set(sessao.filter((s) => Date.parse(s.inicio) >= segunda).map((s) => s.id));
  const respondidos = new Set(
    sugestao
      .filter((s) => !s.excluido && s.tipo.startsWith(PREFIXO_VOLUME) && daSemana.has(s.sessao_id))
      .map((s) => s.musculo),
  );
  const avaliados = GRUPOS_MUSCULARES.flatMap((musculo): SugestaoDeVolume[] => {
    if (respondidos.has(musculo)) return [];
    const prioridade = prioridadeDe(musculo, musculo_prioridade);
    const avaliacao = avaliarVolume(historico, prioridade, agoraMs, alertas);
    return avaliacao === null ? [] : [{ musculo, prioridade, avaliacao }];
  });
  return {
    alertas,
    pendentes: avaliados.filter((s) => s.avaliacao.acao !== 'manter'),
    mantidos: avaliados.filter((s) => s.avaliacao.acao === 'manter' && s.avaliacao.series_semana > 0),
  };
}

async function jaRespondida(tx: IDBTransaction, sessaoId: string, tipo: string, musculo: GrupoMuscular | null) {
  const todas = (await aguardar(tx.objectStore('sugestao').getAll())) as Sugestao[];
  return todas.some((s) => !s.excluido && s.sessao_id === sessaoId && s.tipo === tipo && s.musculo === musculo);
}

/**
 * Guarda a resposta e o MVR; se aceita, também a meta nova. Recusada, a meta fica.
 * Tudo numa transação, uma vez só.
 */
export function responderVolume(
  db: IDBDatabase,
  sessaoId: string,
  { musculo, prioridade, avaliacao }: SugestaoDeVolume,
  aceita: boolean,
  agora: Date,
): Promise<void> {
  const tipo = `${PREFIXO_VOLUME}${avaliacao.acao}`;
  return emTransacao(db, tabelasParaGravar(['sugestao', 'musculo_prioridade']), 'readwrite', async (tx) => {
    if (await jaRespondida(tx, sessaoId, tipo, musculo)) return;
    await criarNaTransacao(tx, 'sugestao', { sessao_id: sessaoId, musculo, tipo, aceita }, agora);
    const { mvr } = avaliacao;
    if (!aceita && mvr === prioridade.mvr) return;
    const meta_semanal = aceita ? avaliacao.meta_semanal : prioridade.meta_semanal;
    const novo = { ...dadosParaNivel(prioridade, prioridade.nivel), meta_semanal, mvr };
    await gravarDoMusculoNaTransacao(tx, 'musculo_prioridade', novo, agora);
  });
}

export function responderDeload(db: IDBDatabase, sessaoId: string, aceita: boolean, agora: Date): Promise<void> {
  return emTransacao(db, tabelasParaGravar(['sugestao']), 'readwrite', async (tx) => {
    if (await jaRespondida(tx, sessaoId, SUGESTAO_DELOAD, null)) return;
    await criarNaTransacao(tx, 'sugestao', { sessao_id: sessaoId, musculo: null, tipo: SUGESTAO_DELOAD, aceita }, agora);
  });
}
