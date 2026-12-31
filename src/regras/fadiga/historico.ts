/**
 * Prepara o histórico uma vez para todas as regras de recuperação e volume: valida
 * datas, ordena, completa o RIR que falta e soma a carga por músculo e sessão.
 * Não altera as entradas.
 */
import {
  GRUPOS_MUSCULARES,
  type Exercicio,
  type GrupoMuscular,
  type MusculoPrioridade,
  type Serie,
  type Sessao,
  type Sugestao,
} from '../../dados/tipos';
import { JANELA_MARCA_MS, REPS_MAX_ESTIMATIVA, SEMANA_MS, TETO_SESSAO_PADRAO } from './parametros';
import { calcularCarga, e1rm, estimarRir, pesoDaSerie, pesoNoMusculo, type Carga } from './series';

/** Valor de `Sugestao.tipo` do deload: é por ele que o histórico sabe das semanas de deload. */
export const SUGESTAO_DELOAD = 'deload';

export type SessaoDeEntrada = Pick<
  Sessao,
  'id' | 'inicio' | 'sono' | 'energia' | 'dor_articular' | 'reduzir_5' | 'so_cansaco' | 'excluido'
>;
export type SerieDeEntrada = Pick<
  Serie,
  'id' | 'sessao_id' | 'exercicio_id' | 'tipo' | 'peso_kg' | 'reps' | 'rir' | 'feita_em' | 'excluido'
>;
export type ExercicioDeEntrada = Pick<Exercicio, 'id' | 'musculos_principais' | 'musculos_secundarios'>;

export interface EntradaHistorico {
  readonly sessoes: readonly SessaoDeEntrada[];
  readonly series: readonly SerieDeEntrada[];
  /** Todos, inclusive os excluídos: as séries antigas continuam valendo. */
  readonly exercicios: readonly ExercicioDeEntrada[];
  /** Só o teto por sessão é usado aqui. */
  readonly prioridades?: readonly Pick<MusculoPrioridade, 'musculo' | 'teto_sessao' | 'excluido'>[];
  /** Só as de tipo `deload` são usadas aqui. */
  readonly sugestoes?: readonly Pick<Sugestao, 'sessao_id' | 'tipo' | 'aceita' | 'excluido'>[];
}

export interface SeriePronta extends SerieDeEntrada {
  readonly feita_ms: number;
  /** RIR registrado ou, se faltava, o estimado. As comparações de desempenho usam só o registrado (`rir`). */
  readonly rir_usado: number | null;
}

export interface SessaoPronta extends SessaoDeEntrada {
  readonly inicio_ms: number;
  /** Em ordem de execução. */
  readonly series: readonly SeriePronta[];
  /** Começou dentro de uma semana de deload aceita. */
  readonly em_deload: boolean;
}

export interface CargaDaSessao extends Carga {
  readonly sessao_id: string;
  readonly inicio_ms: number;
  /** Horário da última série que cansou o músculo. */
  readonly ultima_ms: number;
  readonly primeira_util_ms: number | null;
  readonly ultima_util_ms: number | null;
  /** 1ª série útil da sessão com o músculo como principal. */
  readonly serie_principal_id: string | null;
}

export interface DeloadRespondido {
  readonly inicio_ms: number;
  readonly aceito: boolean;
}

export interface Historico {
  /** Em ordem de início. */
  readonly sessoes: readonly SessaoPronta[];
  readonly exercicios: ReadonlyMap<string, ExercicioDeEntrada>;
  readonly cargas: ReadonlyMap<GrupoMuscular, readonly CargaDaSessao[]>;
  /** Sugestões de deload já respondidas, em ordem. */
  readonly deloads: readonly DeloadRespondido[];
}

function instante(iso: string, campo: string, id: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new RangeError(`${campo} inválido no registro ${id}: ${JSON.stringify(iso)}`);
  return ms;
}

function porId(a: string, b: string): number {
  return a < b ? -1 : Number(a > b);
}

interface Marca {
  readonly inicio_ms: number;
  readonly valor: number;
}

/**
 * Melhor marca de cada exercício nos 90 dias até a sessão (ela incluída). Receber as
 * sessões em ordem de início. Cada fila guarda só marcas que ainda podem ser a melhor,
 * em ordem decrescente: a primeira é a resposta, e o custo total é linear.
 */
function criarMarcas(): (inicio_ms: number, series: readonly SerieDeEntrada[]) => (exercicio_id: string) => number | null {
  const filas = new Map<string, Marca[]>();
  return (inicio_ms, series) => {
    for (const s of series) {
      const rir = s.rir ?? 0;
      if (s.tipo !== 'valida' || s.reps + rir > REPS_MAX_ESTIMATIVA) continue;
      const fila = filas.get(s.exercicio_id) ?? [];
      const valor = e1rm(s.peso_kg, s.reps, rir);
      while ((fila.at(-1)?.valor ?? Infinity) <= valor) fila.pop();
      fila.push({ inicio_ms, valor });
      filas.set(s.exercicio_id, fila);
    }
    return (exercicio_id) => {
      const fila = filas.get(exercicio_id) ?? [];
      while ((fila[0]?.inicio_ms ?? Infinity) <= inicio_ms - JANELA_MARCA_MS) fila.shift();
      return fila[0]?.valor ?? null;
    };
  };
}

function cargaDaSessao(
  sessao: SessaoPronta,
  musculo: GrupoMuscular,
  exercicios: ReadonlyMap<string, ExercicioDeEntrada>,
  teto: number,
): CargaDaSessao | null {
  const itens = sessao.series.flatMap((serie) => {
    const exercicio = exercicios.get(serie.exercicio_id);
    const peso_musculo = exercicio === undefined ? 0 : pesoNoMusculo(exercicio, musculo);
    const peso = pesoDaSerie(serie.tipo, serie.rir_usado);
    if (peso_musculo === 0 || peso.fadiga === 0) return [];
    return [{ id: serie.id, tipo: serie.tipo, rir: serie.rir_usado, peso_musculo, feita_ms: serie.feita_ms, util: peso.estimulo > 0 }];
  });
  const ultima = itens.at(-1);
  if (ultima === undefined) return null;
  const uteis = itens.filter((i) => i.util);
  return {
    ...calcularCarga(itens, teto),
    sessao_id: sessao.id,
    inicio_ms: sessao.inicio_ms,
    ultima_ms: ultima.feita_ms,
    primeira_util_ms: uteis[0]?.feita_ms ?? null,
    ultima_util_ms: uteis.at(-1)?.feita_ms ?? null,
    serie_principal_id: uteis.find((i) => i.peso_musculo === 1)?.id ?? null,
  };
}

/**
 * Monta o histórico. Ignora registros excluídos, séries de sessão desconhecida e
 * séries com 0 repetição.
 *
 * @throws RangeError se houver data inválida em sessão ou série ativa. A tela deve
 *   capturar e seguir sem as sugestões, sem travar o registro do treino.
 */
export function montarHistorico(entrada: EntradaHistorico): Historico {
  const { sessoes, series, prioridades = [], sugestoes = [] } = entrada;
  const exercicios = new Map(entrada.exercicios.map((e) => [e.id, e]));

  const porSessao = new Map<string, (SerieDeEntrada & { feita_ms: number })[]>();
  for (const sessao of sessoes) if (!sessao.excluido) porSessao.set(sessao.id, []);
  for (const s of series) {
    if (s.excluido || s.reps === 0) continue;
    porSessao.get(s.sessao_id)?.push({ ...s, feita_ms: instante(s.feita_em, 'feita_em', s.id) });
  }

  const ordenadas = sessoes
    .filter((sessao) => !sessao.excluido)
    .map((sessao) => ({
      ...sessao,
      inicio_ms: instante(sessao.inicio, 'inicio', sessao.id),
      series: (porSessao.get(sessao.id) ?? []).sort((a, b) => a.feita_ms - b.feita_ms || porId(a.id, b.id)),
    }))
    .sort((a, b) => a.inicio_ms - b.inicio_ms || porId(a.id, b.id));

  // Com as descartadas: a semana leve aceita vale mesmo que a sessão do aceite não tenha virado treino.
  const inicios = new Map(sessoes.map((s) => [s.id, Date.parse(s.inicio)]));
  const deloads = sugestoes
    .flatMap((s): DeloadRespondido[] => {
      const inicio_ms = inicios.get(s.sessao_id);
      if (s.excluido || s.tipo !== SUGESTAO_DELOAD || s.aceita === null) return [];
      if (inicio_ms === undefined || Number.isNaN(inicio_ms)) return [];
      return [{ inicio_ms, aceito: s.aceita }];
    })
    .sort((a, b) => a.inicio_ms - b.inicio_ms);

  const marcasAte = criarMarcas();
  const prontas = ordenadas.map((sessao): SessaoPronta => {
    const marcaDe = marcasAte(sessao.inicio_ms, sessao.series);
    return {
      ...sessao,
      em_deload: deloads.some((d) => d.aceito && sessao.inicio_ms >= d.inicio_ms && sessao.inicio_ms < d.inicio_ms + SEMANA_MS),
      series: sessao.series.map((s) => ({
        ...s,
        rir_usado: s.rir === null && s.tipo === 'valida' ? estimarRir(s.peso_kg, s.reps, marcaDe(s.exercicio_id)) : s.rir,
      })),
    };
  });

  const tetos = new Map(prioridades.filter((p) => !p.excluido).map((p) => [p.musculo, p.teto_sessao]));
  const cargas = new Map(
    GRUPOS_MUSCULARES.map((musculo) => [
      musculo,
      prontas.flatMap((s) => cargaDaSessao(s, musculo, exercicios, tetos.get(musculo) ?? TETO_SESSAO_PADRAO) ?? []),
    ]),
  );
  return { sessoes: prontas, exercicios, cargas, deloads };
}

/** Cargas do músculo por sessão, em ordem, só das sessões cujas séries já aconteceram em `ate_ms`. */
export function cargasDoMusculo(historico: Historico, musculo: GrupoMuscular, ate_ms: number): readonly CargaDaSessao[] {
  return (historico.cargas.get(musculo) ?? []).filter((c) => c.inicio_ms <= ate_ms && c.ultima_ms <= ate_ms);
}
