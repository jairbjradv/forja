/** Quanto cada série vale: estímulo, fadiga, retorno decrescente e teto da sessão. Funções puras. */
import type { Exercicio, GrupoMuscular, TipoSerie } from '../../dados/tipos';
import { FATOR_ACIMA_DO_TETO, PESO_SECUNDARIO, REPS_MAX_ESTIMATIVA, RETORNO_POR_SERIE } from './parametros';

export interface PesoSerie {
  readonly estimulo: number;
  readonly fadiga: number;
}

function exigirNaoNegativo(valor: number, campo: string): void {
  if (!Number.isFinite(valor) || valor < 0) {
    throw new RangeError(`${campo} precisa ser finito e ≥ 0 (recebido: ${String(valor)})`);
  }
}

/**
 * Peso da série no estímulo e na fadiga. Válida sem RIR (null) não prova que foi
 * útil: estímulo 0, mas cobra a fadiga inteira.
 */
export function pesoDaSerie(tipo: TipoSerie, rir: number | null): PesoSerie {
  if (tipo === 'aquecimento') return { estimulo: 0, fadiga: 0 };
  if (tipo === 'preparo') return { estimulo: 0, fadiga: 0.3 };
  if (rir === null) return { estimulo: 0, fadiga: 1 };
  exigirNaoNegativo(rir, 'rir');
  if (rir <= 2) return { estimulo: 1, fadiga: 1 };
  if (rir <= 3) return { estimulo: 0.5, fadiga: 1 };
  return { estimulo: 0, fadiga: 0.5 };
}

/** 1 se o músculo é principal no exercício, 0,5 se é secundário, 0 se não trabalha. */
export function pesoNoMusculo(
  exercicio: Pick<Exercicio, 'musculos_principais' | 'musculos_secundarios'>,
  musculo: GrupoMuscular,
): number {
  if (exercicio.musculos_principais.includes(musculo)) return 1;
  return exercicio.musculos_secundarios.includes(musculo) ? PESO_SECUNDARIO : 0;
}

export interface SerieNoMusculo {
  readonly tipo: TipoSerie;
  readonly rir: number | null;
  readonly peso_musculo: number;
}

export interface Carga {
  /** Contagem que aparece nas metas (RIR 3 vale meia; secundário, metade). */
  readonly series_uteis: number;
  /** Séries úteis com o retorno decrescente. */
  readonly estimulo: number;
  readonly fadiga: number;
}

/** Soma as séries de UM músculo em UMA sessão, na ordem em que foram feitas. */
export function calcularCarga(series: readonly SerieNoMusculo[], teto: number): Carga {
  if (!Number.isFinite(teto) || teto <= 0) throw new RangeError(`teto precisa ser finito e > 0 (recebido: ${String(teto)})`);
  let series_uteis = 0;
  let estimulo = 0;
  let fadiga = 0;
  for (const { tipo, rir, peso_musculo } of series) {
    const peso = pesoDaSerie(tipo, rir);
    const util = peso.estimulo * peso_musculo;
    fadiga += peso.fadiga * peso_musculo * (series_uteis >= teto ? FATOR_ACIMA_DO_TETO : 1);
    estimulo += util * RETORNO_POR_SERIE ** series_uteis;
    series_uteis += util;
  }
  return { series_uteis, estimulo, fadiga };
}

/** Carga máxima estimada (Epley) contando as repetições que sobraram. */
export function e1rm(peso_kg: number, reps: number, rir: number): number {
  exigirNaoNegativo(peso_kg, 'peso_kg');
  exigirNaoNegativo(reps, 'reps');
  exigirNaoNegativo(rir, 'rir');
  return peso_kg * (1 + (reps + rir) / 30);
}

/**
 * RIR provável de uma série antiga ou importada, a partir da melhor marca (e1RM) do
 * exercício. Inteiro de 0 a 10; null quando não dá para estimar (sem marca, sem carga
 * ou acima de 12 repetições). Ideia adaptada do openGym (AGPL-3.0-or-later, ver NOTICE).
 */
export function estimarRir(peso_kg: number, reps: number, marca_kg: number | null): number | null {
  if (marca_kg === null || !(marca_kg > 0) || !(peso_kg > 0) || reps > REPS_MAX_ESTIMATIVA) return null;
  const maximo = 30 * (marca_kg / peso_kg - 1);
  return Math.min(10, Math.max(0, Math.round(maximo - reps)));
}
