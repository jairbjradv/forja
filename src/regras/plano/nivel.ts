/**
 * Níveis 1 → 2 → 3 (ESCOPO 4.8): quando oferecer o próximo nível e quais
 * exercícios trocar, mantendo o padrão de movimento. Funções puras. A troca é
 * sempre opcional e não muda o número de séries (volume só sobe pelo fluxograma).
 */
import type { EntradaCatalogo } from '../../catalogo/converter';
import type {
  Exercicio,
  NivelPlano,
  Perfil,
  PreferenciaEquipamento,
  Serie,
  Sessao,
  TreinoExercicio,
} from '../../dados/tipos';
import { acharNaLista, distanciaDoEquipamento, opcoesDoPadrao, repeteLegPress } from './escolha';

const DIA_MS = 24 * 60 * 60 * 1000;
/** "Cerca de 3 meses" no nível. */
export const DIAS_NO_NIVEL = 90;
/** Antes disto a carga parada ainda não diz nada. */
export const DIAS_MINIMOS_PARA_CARGA = 28;
/** Depois de um "Agora não", quanto esperar para perguntar de novo. */
export const DIAS_ADIADO = 28;
/** Vezes que o exercício precisa ter sido feito para se dizer que a carga parou. */
const VEZES_MINIMAS = 4;
/** As últimas vezes, comparadas com todas as anteriores. */
const VEZES_RECENTES = 3;
const EXERCICIOS_MINIMOS = 2;

export type MotivoDoNivel = 'tempo' | 'carga';

export interface EntradaDoNivel {
  readonly perfil: Pick<Perfil, 'nivel_plano' | 'inicio_nivel' | 'adiado_em' | 'treinos_do_plano'>;
  readonly sessoes: readonly Pick<Sessao, 'id' | 'treino_id' | 'inicio' | 'reduzir_5' | 'excluido'>[];
  readonly series: readonly Pick<Serie, 'sessao_id' | 'exercicio_id' | 'tipo' | 'peso_kg' | 'reps' | 'rir' | 'excluido'>[];
  readonly agora: Date;
}

/** Marca de uma série: carga máxima estimada; sem peso, as repetições. */
function marca(serie: Pick<Serie, 'peso_kg' | 'reps' | 'rir'>): number {
  const reps = serie.reps + (serie.rir ?? 0);
  return serie.peso_kg > 0 ? serie.peso_kg * (1 + reps / 30) : reps;
}

/** Em pelo menos metade dos exercícios, as últimas vezes não passaram da melhor marca anterior. */
function cargaParou(sessoes: EntradaDoNivel['sessoes'], series: EntradaDoNivel['series']): boolean {
  const inicioDe = new Map(sessoes.filter((s) => !s.reduzir_5).map((s) => [s.id, Date.parse(s.inicio)]));
  const porExercicio = new Map<string, Map<string, number>>();
  for (const serie of series) {
    if (serie.excluido || serie.tipo !== 'valida' || !inicioDe.has(serie.sessao_id)) continue;
    const vezes = porExercicio.get(serie.exercicio_id) ?? new Map<string, number>();
    vezes.set(serie.sessao_id, Math.max(vezes.get(serie.sessao_id) ?? 0, marca(serie)));
    porExercicio.set(serie.exercicio_id, vezes);
  }
  let avaliados = 0;
  let parados = 0;
  for (const vezes of porExercicio.values()) {
    if (vezes.size < VEZES_MINIMAS) continue;
    const marcas = [...vezes].sort(([a], [b]) => (inicioDe.get(a) ?? 0) - (inicioDe.get(b) ?? 0)).map(([, m]) => m);
    avaliados++;
    if (Math.max(...marcas.slice(-VEZES_RECENTES)) <= Math.max(...marcas.slice(0, -VEZES_RECENTES))) parados++;
  }
  return avaliados >= EXERCICIOS_MINIMOS && parados * 2 >= avaliados;
}

/** Por que oferecer o próximo nível agora, ou null se não é hora. */
export function motivoParaSubir({ perfil, sessoes, series, agora }: EntradaDoNivel): MotivoDoNivel | null {
  if (perfil.nivel_plano >= 3 || perfil.treinos_do_plano.length === 0) return null;
  if (perfil.adiado_em !== null && agora.getTime() - Date.parse(perfil.adiado_em) < DIAS_ADIADO * DIA_MS) return null;
  const inicio = Date.parse(perfil.inicio_nivel);
  const doNivel = sessoes.filter(
    (s) => !s.excluido && perfil.treinos_do_plano.includes(s.treino_id) && Date.parse(s.inicio) >= inicio,
  );
  // Sem nenhum treino feito neste nível não há o que progredir.
  if (doNivel.length === 0) return null;
  const dias = (agora.getTime() - inicio) / DIA_MS;
  if (dias >= DIAS_NO_NIVEL) return 'tempo';
  return dias >= DIAS_MINIMOS_PARA_CARGA && cargaParou(doNivel, series) ? 'carga' : null;
}

/**
 * A linha com o exercício novo. A anotação era sobre o antigo e sai; repetições e
 * descanso continuam (o padrão de movimento é o mesmo). O alternativo só fica se ainda
 * existir, for outro exercício e trabalhar o mesmo músculo principal.
 */
export function linhaTrocada(linha: TreinoExercicio, novo: Exercicio, alternativa: Exercicio | undefined): TreinoExercicio {
  const serve =
    alternativa !== undefined &&
    !alternativa.excluido &&
    alternativa.id !== novo.id &&
    alternativa.musculos_principais.some((m) => novo.musculos_principais.includes(m));
  return { ...linha, exercicio_id: novo.id, observacao: null, alternativa_id: serve ? linha.alternativa_id : null };
}

export interface LinhaParaTroca {
  readonly id: string;
  readonly treino_id: string;
  /** Id no catálogo do exercício principal da linha (null = fora do catálogo). */
  readonly catalogo_id: string | null;
  /** Ids do catálogo do alternativo, se houver. */
  readonly alternativa_catalogo_id: string | null;
}

export interface Troca {
  readonly ligacao_id: string;
  readonly treino_id: string;
  readonly de: EntradaCatalogo;
  readonly para: EntradaCatalogo;
}

/**
 * Para cada linha com exercício da lista curada, o exercício do `nivelNovo` no mesmo
 * padrão de movimento. Nunca se afasta do equipamento preferido nem repete exercício
 * no treino; sem opção assim, a linha fica como está.
 */
export function calcularTrocas(
  linhas: readonly LinhaParaTroca[],
  nivelNovo: NivelPlano,
  preferencia: PreferenciaEquipamento,
  catalogo: readonly EntradaCatalogo[],
): Troca[] {
  const porId = new Map(catalogo.map((e) => [e.i, e]));
  const usados = new Map<string, Set<string>>();
  for (const linha of linhas) {
    const doTreino = usados.get(linha.treino_id) ?? new Set<string>();
    for (const id of [linha.catalogo_id, linha.alternativa_catalogo_id]) if (id !== null) doTreino.add(id);
    usados.set(linha.treino_id, doTreino);
  }
  const trocas: Troca[] = [];
  for (const linha of linhas) {
    const de = linha.catalogo_id === null ? undefined : porId.get(linha.catalogo_id);
    const posicao = de === undefined ? null : acharNaLista(de.i);
    if (de === undefined || posicao === null || posicao.nivel >= nivelNovo) continue;
    const doTreino = usados.get(linha.treino_id) ?? new Set<string>();
    const limite = distanciaDoEquipamento(preferencia, de.q);
    const [melhor] = opcoesDoPadrao(posicao.padrao, porId)
      .filter((o) => o.nivel === nivelNovo && !doTreino.has(o.entrada.i))
      .filter((o) => !repeteLegPress(o.entrada.i, [...doTreino].filter((id) => id !== de.i)))
      .filter((o) => distanciaDoEquipamento(preferencia, o.entrada.q) <= limite)
      .sort((a, b) => distanciaDoEquipamento(preferencia, a.entrada.q) - distanciaDoEquipamento(preferencia, b.entrada.q));
    if (melhor === undefined) continue;
    doTreino.add(melhor.entrada.i);
    trocas.push({ ligacao_id: linha.id, treino_id: linha.treino_id, de, para: melhor.entrada });
  }
  return trocas;
}
