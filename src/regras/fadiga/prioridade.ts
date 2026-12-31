/** Prioridade de cada músculo e a meta semanal de séries úteis. */
import type { GrupoMuscular, MusculoPrioridade, NivelPrioridade } from '../../dados/tipos';
import { TETO_SESSAO_PADRAO } from './parametros';

export interface Meta {
  readonly minimo: number;
  /** null = sem limite fixo (Foco sobe até o volume máximo recuperável). */
  readonly maximo: number | null;
  /** Sessões por semana. */
  readonly frequencia: number;
}

export const METAS: Readonly<Record<NivelPrioridade, Meta>> = {
  manutencao: { minimo: 3, maximo: 4, frequencia: 1 },
  desenvolvimento: { minimo: 8, maximo: 12, frequencia: 2 },
  foco: { minimo: 10, maximo: null, frequencia: 2 },
};

/** Acima disto o app avisa que há músculos demais em Foco. */
export const MAX_GRUPOS_EM_FOCO = 3;

/** O que se grava em `musculo_prioridade` (sem os campos automáticos). */
export type DadosPrioridade = Pick<MusculoPrioridade, 'musculo' | 'nivel' | 'meta_semanal' | 'mvr' | 'teto_sessao'>;

export type SituacaoMeta = 'abaixo' | 'na_meta' | 'acima';

/** Prioridade do músculo; sem registro, Desenvolvimento no começo da faixa. */
export function prioridadeDe(
  musculo: GrupoMuscular,
  prioridades: readonly (DadosPrioridade & Pick<MusculoPrioridade, 'excluido'>)[],
): DadosPrioridade {
  return (
    prioridades.find((p) => p.musculo === musculo && !p.excluido) ?? {
      musculo,
      nivel: 'desenvolvimento',
      meta_semanal: METAS.desenvolvimento.minimo,
      mvr: null,
      teto_sessao: TETO_SESSAO_PADRAO,
    }
  );
}

/** Troca o nível: a meta recomeça no mínimo do nível novo; MVR e teto ficam. Mesmo nível: nada muda. */
export function dadosParaNivel(atual: DadosPrioridade, nivel: NivelPrioridade): DadosPrioridade {
  const { musculo, mvr, teto_sessao } = atual;
  const meta_semanal = nivel === atual.nivel ? atual.meta_semanal : METAS[nivel].minimo;
  return { musculo, nivel, meta_semanal, mvr, teto_sessao };
}

/** Compara as séries úteis da semana com a meta do músculo e o limite do nível (no Foco, o MVR). */
export function situacaoDaMeta(prioridade: DadosPrioridade, series_uteis: number): SituacaoMeta {
  const { nivel, meta_semanal, mvr } = prioridade;
  if (series_uteis < meta_semanal) return 'abaixo';
  const limite = METAS[nivel].maximo ?? mvr;
  return limite !== null && series_uteis > Math.max(limite, meta_semanal) ? 'acima' : 'na_meta';
}

export function avisarFocoDemais(prioridades: readonly Pick<MusculoPrioridade, 'nivel' | 'excluido'>[]): boolean {
  return prioridades.filter((p) => !p.excluido && p.nivel === 'foco').length > MAX_GRUPOS_EM_FOCO;
}
