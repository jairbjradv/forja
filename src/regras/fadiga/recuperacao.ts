/** Fadiga atual de cada músculo, estado e tempo até ficar pronto. Funções puras; o relógio é parâmetro. */
import { GRUPOS_MUSCULARES, type CalibracaoMusculo, type GrupoMuscular } from '../../dados/tipos';
import { diaLocal } from './datas';
import { cargasDoMusculo, type Historico } from './historico';
import {
  HORA_MS,
  JANELA_FADIGA_MS,
  LIMIAR_FATIGADO,
  LIMIAR_PRONTO,
  MEIA_VIDA_FATOR_MAX,
  MEIA_VIDA_FATOR_MIN,
  MEIA_VIDA_H,
  NOVIDADE_DIAS_MIN,
  NOVIDADE_MAX,
  NOVIDADE_MIN,
  NOVIDADE_SERIES_BASE,
  SERIES_POR_UNIDADE,
} from './parametros';

export type EstadoMuscular = 'pronto' | 'recuperando' | 'fatigado';

export interface Recuperacao {
  readonly musculo: GrupoMuscular;
  /** De 0 (descansado) a quase 1. */
  readonly fadiga: number;
  readonly estado: EstadoMuscular;
  /** 0 quando já está pronto. */
  readonly horas_ate_pronto: number;
  /** Última série que cansou o músculo; null = sem registro recente. */
  readonly ultima_ms: number | null;
}

/**
 * Carga acima do costume cansa mais; abaixo, menos. Recebe a soma dos últimos 7 e 28
 * dias, com a sessão avaliada incluída nas duas.
 * Fórmula adaptada do openGym (AGPL-3.0-or-later, ver NOTICE), com limites mais estreitos.
 */
export function ganhoNovidade(carga_7d: number, carga_28d: number): number {
  const razao = (carga_7d + NOVIDADE_SERIES_BASE) / (carga_28d / 4 + NOVIDADE_SERIES_BASE);
  return Math.min(NOVIDADE_MAX, Math.max(NOVIDADE_MIN, razao));
}

/** Quanto a sessão soma ao acúmulo. */
export function estimuloFadiga(fadiga_sessao: number, ganho: number): number {
  return (fadiga_sessao / SERIES_POR_UNIDADE) * ganho;
}

export function nivelDeFadiga(acumulo: number): number {
  return 1 - Math.exp(-acumulo);
}

export function estadoDaFadiga(fadiga: number): EstadoMuscular {
  if (fadiga < LIMIAR_PRONTO) return 'pronto';
  return fadiga > LIMIAR_FATIGADO ? 'fatigado' : 'recuperando';
}

/** Horas de descanso até a fadiga cair ao limite de "pronto". */
export function horasAtePronto(acumulo: number, meia_vida_h: number): number {
  const limite = -Math.log(1 - LIMIAR_PRONTO);
  return acumulo <= limite ? 0 : meia_vida_h * Math.log2(acumulo / limite);
}

/** Prende a meia-vida entre −30% e +50% do valor inicial do músculo. */
export function limitarMeiaVida(musculo: GrupoMuscular, meia_vida_h: number): number {
  const inicial = MEIA_VIDA_H[musculo];
  return Math.min(inicial * MEIA_VIDA_FATOR_MAX, Math.max(inicial * MEIA_VIDA_FATOR_MIN, meia_vida_h));
}

/** Meia-vida em uso: a calibrada (dentro dos limites) ou a inicial. */
export function meiaVidaDe(
  musculo: GrupoMuscular,
  calibracoes: readonly Pick<CalibracaoMusculo, 'musculo' | 'meia_vida_h' | 'excluido'>[],
): number {
  const calibracao = calibracoes.find((c) => c.musculo === musculo && !c.excluido);
  return limitarMeiaVida(musculo, calibracao?.meia_vida_h ?? MEIA_VIDA_H[musculo]);
}

/** Fadiga do músculo em `agora_ms`, só com o que já tinha acontecido até ali. */
export function recuperacaoDoMusculo(
  historico: Historico,
  musculo: GrupoMuscular,
  meia_vida_h: number,
  agora_ms: number,
): Recuperacao {
  const cargas = cargasDoMusculo(historico, musculo, agora_ms).map((c) => ({ ...c, dia: diaLocal(c.inicio_ms) }));
  const primeira = historico.sessoes.find((s) => s.series.length > 0);
  const primeiroDia = primeira === undefined ? 0 : diaLocal(primeira.inicio_ms);
  let acumulo = 0;
  let ultima_ms: number | null = null;
  cargas.forEach((carga, i) => {
    if (carga.ultima_ms <= agora_ms - JANELA_FADIGA_MS) return;
    let em7 = 0;
    let em28 = 0;
    // Da própria sessão para trás; em dias do calendário, para o horário do treino não mudar a conta.
    for (const anterior of cargas.slice(0, i + 1)) {
      const idade = carga.dia - anterior.dia;
      if (idade < 7) em7 += anterior.fadiga;
      if (idade < 28) em28 += anterior.fadiga;
    }
    const ganho = carga.dia - primeiroDia < NOVIDADE_DIAS_MIN ? 1 : ganhoNovidade(em7, em28);
    const horas = (agora_ms - carga.ultima_ms) / HORA_MS;
    acumulo += estimuloFadiga(carga.fadiga, ganho) * 0.5 ** (horas / meia_vida_h);
    ultima_ms = Math.max(ultima_ms ?? carga.ultima_ms, carga.ultima_ms);
  });
  const fadiga = nivelDeFadiga(acumulo);
  return { musculo, fadiga, estado: estadoDaFadiga(fadiga), horas_ate_pronto: horasAtePronto(acumulo, meia_vida_h), ultima_ms };
}

/** Todos os grupos, na ordem de `GRUPOS_MUSCULARES` (tela Músculos). */
export function recuperacaoDeTodos(
  historico: Historico,
  calibracoes: readonly Pick<CalibracaoMusculo, 'musculo' | 'meia_vida_h' | 'excluido'>[],
  agora_ms: number,
): Recuperacao[] {
  return GRUPOS_MUSCULARES.map((m) => recuperacaoDoMusculo(historico, m, meiaVidaDe(m, calibracoes), agora_ms));
}
