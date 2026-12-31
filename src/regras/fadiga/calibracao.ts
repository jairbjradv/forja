/** Ajuste da meia-vida de cada músculo pelo desempenho da própria pessoa. */
import type { CalibracaoMusculo, GrupoMuscular, SinalCalibracao } from '../../dados/tipos';
import { comparacoesDoMusculo } from './desempenho';
import { diaLocal } from './datas';
import { cargasDoMusculo, type Historico } from './historico';
import { MEIA_VIDA_H, SEMANA_MS } from './parametros';
import { limitarMeiaVida, recuperacaoDoMusculo } from './recuperacao';
import { pesoNoMusculo } from './series';

const QUEDA_SINAL = 0.05;
const TOLERANCIA = 1e-9;
const FATOR: Readonly<Record<SinalCalibracao, number>> = { aumentar: 1.1, diminuir: 0.9 };

/** O que se grava em `calibracao_musculo` (sem os campos automáticos). */
export type DadosCalibracao = Pick<CalibracaoMusculo, 'musculo' | 'meia_vida_h' | 'ultimo_ajuste_em' | 'sinais_pendentes'>;

export function calibracaoInicial(musculo: GrupoMuscular): DadosCalibracao {
  return { musculo, meia_vida_h: MEIA_VIDA_H[musculo], ultimo_ajuste_em: null, sinais_pendentes: [] };
}

/**
 * O que a sessão diz sobre a meia-vida em uso. `neutro` = o modelo acertou;
 * null = a sessão não serve para calibrar (check-in incompleto ou ruim, Reduzir 5%,
 * deload, músculo já trabalhado antes no dia, nesta ou em outra sessão, ou exercício sem
 * vez anterior nos últimos 28 dias).
 */
export function sinalDaSessao(
  historico: Historico,
  sessao_id: string,
  musculo: GrupoMuscular,
  meia_vida_h: number,
): SinalCalibracao | 'neutro' | null {
  const sessao = historico.sessoes.find((s) => s.id === sessao_id);
  if (sessao === undefined || (sessao.energia ?? 0) < 3 || (sessao.sono ?? 0) < 3) return null;

  const dia = diaLocal(sessao.inicio_ms);
  const jaTrabalhado = cargasDoMusculo(historico, musculo, sessao.inicio_ms).some(
    (c) => c.sessao_id !== sessao_id && diaLocal(c.inicio_ms) === dia,
  );
  if (jaTrabalhado) return null;

  const primeira = sessao.series.find((s) => {
    const exercicio = historico.exercicios.get(s.exercicio_id);
    return s.tipo !== 'aquecimento' && exercicio !== undefined && pesoNoMusculo(exercicio, musculo) > 0;
  });
  // As comparações já deixam de fora Reduzir 5%, deload e exercício em que o músculo é secundário.
  const comparacao = comparacoesDoMusculo(historico, musculo, sessao.inicio_ms).find(
    (c) => c.sessao_id === sessao_id && c.exercicio_id === primeira?.exercicio_id,
  );
  if (comparacao === undefined) return null;

  const { estado } = recuperacaoDoMusculo(historico, musculo, meia_vida_h, sessao.inicio_ms);
  if (estado === 'pronto') return comparacao.variacao < -QUEDA_SINAL - TOLERANCIA ? 'aumentar' : 'neutro';
  return comparacao.variacao >= -TOLERANCIA ? 'diminuir' : 'neutro';
}

/**
 * Calibração depois do sinal. Chamar UMA vez por sessão e músculo, ao finalizar o treino
 * (a função não sabe se a sessão já foi contada).
 *
 * @throws RangeError se `ultimo_ajuste_em` for uma data inválida.
 */
export function aplicarSinal(atual: DadosCalibracao, sinal: SinalCalibracao | 'neutro' | null, agora_ms: number): DadosCalibracao {
  const { musculo, meia_vida_h, ultimo_ajuste_em, sinais_pendentes } = atual;
  if (sinal === null) return atual;
  if (sinal === 'neutro') return { musculo, meia_vida_h, ultimo_ajuste_em, sinais_pendentes: [] };

  const pendentes = sinais_pendentes.at(-1) === sinal ? [sinal, sinal] : [sinal];
  const ultimo = ultimo_ajuste_em === null ? -Infinity : Date.parse(ultimo_ajuste_em);
  if (Number.isNaN(ultimo)) throw new RangeError(`ultimo_ajuste_em inválido: ${JSON.stringify(ultimo_ajuste_em)}`);
  if (pendentes.length < 2 || agora_ms - ultimo < SEMANA_MS) {
    return { musculo, meia_vida_h, ultimo_ajuste_em, sinais_pendentes: pendentes };
  }
  return {
    musculo,
    meia_vida_h: Math.round(limitarMeiaVida(musculo, meia_vida_h * FATOR[sinal]) * 100) / 100,
    ultimo_ajuste_em: new Date(agora_ms).toISOString(),
    sinais_pendentes: [],
  };
}
