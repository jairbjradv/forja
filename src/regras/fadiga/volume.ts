/** Fluxograma semanal: aumentar, manter ou reduzir as séries úteis de um músculo. */
import { alertaDesempenho, avaliarAlertas, deloadEmAndamento, type Alertas } from './alertas';
import { inicioDaSemana } from './datas';
import { comparacoesDoMusculo, progrediuNoPeriodo } from './desempenho';
import { cargasDoMusculo, type Historico, type SessaoPronta } from './historico';
import { METAS, type DadosPrioridade } from './prioridade';
import { seriesUteisEntre } from './semana';

/** Quantas semanas olhar para trás ao procurar o último volume em que progrediu. */
const SEMANAS_ATRAS = 12;
/** Maior meta que o banco aceita. */
const META_MAXIMA = 60;

export type AcaoVolume = 'aumentar' | 'manter' | 'reduzir';

export type MotivoVolume =
  | 'progrediu'
  | 'topo_da_faixa'
  | 'sem_progresso'
  | 'abaixo_da_meta'
  | 'sem_comparacao'
  | 'dor_articular'
  | 'energia_baixa'
  | 'sem_checkin'
  | 'alerta_recuperacao'
  | 'deload'
  | 'alerta_desempenho';

export interface AvaliacaoVolume {
  readonly acao: AcaoVolume;
  readonly motivo: MotivoVolume;
  /** Séries úteis feitas na semana avaliada. */
  readonly series_semana: number;
  /** Séries úteis sugeridas para esta semana; ao manter, a própria meta. */
  readonly volume_sugerido: number;
  /** Novos valores para gravar em `musculo_prioridade` se a pessoa aceitar. */
  readonly meta_semanal: number;
  readonly mvr: number | null;
}

/** O que impede de aumentar nos check-ins da semana; null = controlado. */
function impedimento(sessoes: readonly SessaoPronta[]): MotivoVolume | null {
  const dores = sessoes.flatMap((s) => s.dor_articular ?? []);
  const energias = sessoes.flatMap((s) => s.energia ?? []);
  if (dores.some((n) => n > 2)) return 'dor_articular';
  if (energias.length > 0 && energias.reduce<number>((a, b) => a + b, 0) / energias.length < 3) return 'energia_baixa';
  return dores.length === 0 || energias.length === 0 ? 'sem_checkin' : null;
}

/** Tira 1 ou 2 séries da meta, o mais perto possível do último volume em que progrediu. */
function volumeReduzido(meta: number, ultimoBom: number | null): number {
  const maximo = meta - 1;
  return Math.min(maximo, Math.max(meta - 2, 1, Math.floor(ultimoBom ?? maximo)));
}

/**
 * Avalia a semana passada (segunda a domingo). Chamar no 1º treino da semana
 * (`ehPrimeiroTreinoDaSemana`). Manutenção não passa pelo fluxograma: null.
 * `alertas`: para avaliar vários músculos, passe o `avaliarAlertas` do MESMO histórico e
 * instante, calculado uma vez só.
 */
export function avaliarVolume(
  historico: Historico,
  prioridade: DadosPrioridade,
  agora_ms: number,
  alertas?: Alertas,
): AvaliacaoVolume | null {
  const { musculo, nivel, meta_semanal, mvr } = prioridade;
  if (nivel === 'manutencao') return null;
  const inicio = inicioDaSemana(agora_ms, -1);
  const fim = inicioDaSemana(agora_ms);
  const cargas = cargasDoMusculo(historico, musculo, agora_ms);
  const comparacoes = comparacoesDoMusculo(historico, musculo, agora_ms);
  const series_semana = seriesUteisEntre(cargas, inicio, fim);
  const manter = (motivo: MotivoVolume, novoMvr = mvr): AvaliacaoVolume => ({
    acao: 'manter',
    motivo,
    series_semana,
    volume_sugerido: meta_semanal,
    meta_semanal,
    mvr: novoMvr,
  });

  if (deloadEmAndamento(historico, agora_ms)) return manter('deload');
  const progrediu = progrediuNoPeriodo(comparacoes, inicio, fim);
  if (progrediu === null) return manter('sem_comparacao');

  if (!progrediu) {
    // Com meta de 1 série não há o que tirar.
    const emAlerta = () => alertas?.sem_progresso.includes(musculo) ?? alertaDesempenho(historico, musculo, agora_ms);
    if (meta_semanal < 2 || !emAlerta()) return manter('sem_progresso');
    // Fez menos do que a meta já reduzida: o problema não é volume demais.
    if (series_semana < meta_semanal - 1) return manter('abaixo_da_meta');
    let ultimoBom: number | null = null;
    for (let s = 2; s <= SEMANAS_ATRAS && ultimoBom === null; s += 1) {
      const de = inicioDaSemana(agora_ms, -s);
      const ate = inicioDaSemana(agora_ms, 1 - s);
      if (progrediuNoPeriodo(comparacoes, de, ate) === true) ultimoBom = seriesUteisEntre(cargas, de, ate);
    }
    const volume_sugerido = volumeReduzido(meta_semanal, ultimoBom);
    return {
      acao: 'reduzir',
      motivo: 'alerta_desempenho',
      series_semana,
      volume_sugerido,
      meta_semanal: volume_sugerido,
      mvr,
    };
  }

  const bloqueio = impedimento(historico.sessoes.filter((s) => s.inicio_ms >= inicio && s.inicio_ms < fim));
  if (bloqueio !== null) return manter(bloqueio);
  const { recuperacao, sugerir_deload } = alertas ?? avaliarAlertas(historico, agora_ms);
  if (recuperacao || sugerir_deload) return manter('alerta_recuperacao');

  const feitas = Math.floor(series_semana);
  const novoMvr = Math.min(META_MAXIMA, Math.max(mvr ?? 0, feitas));
  const volume_sugerido = feitas + 1;
  if (volume_sugerido > (METAS[nivel].maximo ?? META_MAXIMA)) return manter('topo_da_faixa', novoMvr);
  return {
    acao: 'aumentar',
    motivo: 'progrediu',
    series_semana,
    volume_sugerido,
    meta_semanal: Math.max(meta_semanal, volume_sugerido),
    mvr: novoMvr,
  };
}
