import { carregarCatalogo } from '../../catalogo/carregar';
import { lerDescansoS } from '../../dados/estadoLocal';
import { listarAtivos, obter } from '../../dados/repositorio';
import type { DorCheckin, Exercicio, GrupoMuscular, Serie, Sessao, TipoSerie, Treino } from '../../dados/tipos';
import { lerRecuperacao, type Recuperacao } from '../../recuperacao/leitura';
import { musculosDoloridos } from '../../recuperacao/treinados';
import { deveSubirCarga, pesoSugerido, type CargaSugerida } from '../../regras';
import {
  prioridadeDe,
  quedaNoExercicio,
  resumoNoTreino,
  seriesNoDeload,
  type QuedaNoExercicio,
  type ResumoNoTreino,
} from '../../regras/fadiga';
import { sessaoEmAndamento } from '../../sessao/sessao';
import { idNoCatalogo } from '../catalogo/conversao';
import { alternativasEfetivas } from '../treino/plano';
import type { Opcao } from '../../ui';

/** No máximo isto de séries de aquecimento (e de preparo) por exercício na sessão. */
export const MAX_NAO_VALIDAS = 4;

export const ROTULO_TIPO: Readonly<Record<TipoSerie, string>> = {
  aquecimento: 'AQUEC.',
  preparo: 'PREPARO',
  valida: 'VÁLIDA',
};

export const NOME_TIPO: Readonly<Record<TipoSerie, string>> = {
  aquecimento: 'aquecimento',
  preparo: 'preparo',
  valida: 'válida',
};

/** "Série válida", "Série de aquecimento", "Série de preparo". */
export function descreverTipoSerie(tipo: TipoSerie): string {
  return tipo === 'valida' ? 'Série válida' : `Série de ${NOME_TIPO[tipo]}`;
}

/** RIR de 0 a 4; "4+" é gravado como 4. */
export const OPCOES_RIR: readonly Opcao<number>[] = [
  { valor: 0, rotulo: '0' },
  { valor: 1, rotulo: '1' },
  { valor: 2, rotulo: '2' },
  { valor: 3, rotulo: '3' },
  { valor: 4, rotulo: '4+' },
];

export interface Sugestao {
  /** Peso e repetições para a próxima válida, ou null (sem histórico ou sem cálculo). */
  readonly carga: CargaSugerida | null;
  /** Referência do histórico (última válida de treino anterior), sem o desconto de hoje. */
  readonly referencia: CargaSugerida | null;
  /** A conta falhou (data corrompida no histórico): segue sem sugestão. */
  readonly falhou: boolean;
}

/** Avisos de volume e fadiga da sessão (vazios se o histórico tiver data inválida). */
export interface AvisosDoTreino {
  /** Um por músculo principal do exercício. */
  readonly musculos: readonly (ResumoNoTreino & { readonly musculo: GrupoMuscular })[];
  /** Ids das séries que foram a 1ª útil de algum desses músculos hoje. */
  readonly principais: ReadonlySet<string>;
  readonly queda: QuedaNoExercicio | null;
  /** A sessão está numa semana leve (deload) aceita. */
  readonly semanaLeve: boolean;
  /** Músculos principais do exercício com dor forte no último treino deles. */
  readonly doloridos: readonly GrupoMuscular[];
}

export function avisosDoTreino(
  { historico, musculo_prioridade, sessao, serie, exercicio: exercicios }: Recuperacao,
  dores: readonly DorCheckin[],
  atual: Sessao,
  exercicio: Pick<Exercicio, 'id' | 'musculos_principais'>,
): AvisosDoTreino {
  const sessaoId = atual.id;
  const musculos = exercicio.musculos_principais.flatMap((musculo) => {
    if (historico === null || musculo === 'outros') return [];
    return [{ musculo, ...resumoNoTreino(historico, sessaoId, prioridadeDe(musculo, musculo_prioridade)) }];
  });
  return {
    musculos,
    principais: new Set(musculos.flatMap((m) => m.serie_principal_id ?? [])),
    queda: historico === null ? null : quedaNoExercicio(historico, sessaoId, exercicio.id),
    semanaLeve: historico?.sessoes.find((s) => s.id === sessaoId)?.em_deload === true,
    doloridos: musculosDoloridos({
      atual,
      musculos: exercicio.musculos_principais.filter((m) => m !== 'outros'),
      sessoes: sessao,
      series: serie,
      exercicios,
      dores,
    }),
  };
}

export type DadosExercicio =
  | { readonly estado: 'sem-treino' }
  | { readonly estado: 'sem-exercicio'; readonly treino: Treino }
  | { readonly estado: 'fora-do-treino'; readonly treino: Treino; readonly exercicio: Exercicio }
  | { readonly estado: 'sem-sessao'; readonly treino: Treino; readonly exercicio: Exercicio }
  | {
      readonly estado: 'ok';
      readonly treino: Treino;
      readonly exercicio: Exercicio;
      /** Item do catálogo cujo desenho aparece na tela, ou null. */
      readonly desenhoId: string | null;
      readonly sessao: Sessao;
      /** Séries válidas planejadas neste treino (0 se não houver plano). */
      readonly planejadas: number;
      /** Válidas de hoje feitas no exercício "par" (o principal ou a alternativa deste). */
      readonly noPar: number;
      readonly repsMin: number | null;
      readonly repsMax: number | null;
      readonly observacao: string | null;
      /** No último treino todas as séries chegaram ao topo da faixa. */
      readonly subirCarga: boolean;
      /** Séries de hoje (da sessão em andamento) deste exercício, na ordem em que foram feitas. */
      readonly hoje: readonly Serie[];
      readonly sugestao: Sugestao;
      readonly descansoS: number;
      readonly avisos: AvisosDoTreino;
    };

/** Ordem cronológica; ISO em UTC ordena como texto (e não quebra com data corrompida). */
function porHorario(a: Serie, b: Serie): number {
  if (a.feita_em !== b.feita_em) return a.feita_em < b.feita_em ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Sugestão de carga com a regra de ESCOPO 4.1. Só um `RangeError` (data corrompida no
 * histórico) é engolido: segue sem sugestão. Qualquer outro erro continua subindo.
 */
export function calcularSugestao(
  exercicio: Pick<Exercicio, 'id' | 'incremento_kg'>,
  sessao: Pick<Sessao, 'id' | 'inicio' | 'reduzir_5'>,
  sessoes: readonly Sessao[],
  series: readonly Serie[],
): Sugestao {
  try {
    const carga = pesoSugerido({
      exercicio_id: exercicio.id,
      sessao_atual: sessao,
      sessoes,
      series,
      incremento_kg: exercicio.incremento_kg,
    });
    // Referência histórica pura: sem as séries de hoje e sem o desconto.
    const referencia = pesoSugerido({
      exercicio_id: exercicio.id,
      sessao_atual: { id: sessao.id, inicio: sessao.inicio, reduzir_5: false },
      sessoes,
      series: series.filter((s) => s.sessao_id !== sessao.id),
      incremento_kg: exercicio.incremento_kg,
    });
    return { carga, referencia, falhou: false };
  } catch (erro) {
    if (erro instanceof RangeError) return { carga: null, referencia: null, falhou: true };
    throw erro;
  }
}

export async function lerExercicio(
  db: IDBDatabase,
  treinoId: string,
  exercicioId: string,
  agora: Date,
): Promise<DadosExercicio> {
  const treino = await obter(db, 'treino', treinoId);
  if (treino === undefined || treino.excluido) return { estado: 'sem-treino' };
  const exercicio = await obter(db, 'exercicio', exercicioId);
  if (exercicio === undefined || exercicio.excluido) return { estado: 'sem-exercicio', treino };
  const ligacoes = await listarAtivos(db, 'treino_exercicio');
  const doTreino = ligacoes.filter((l) => l.treino_id === treinoId);
  const alternativas = alternativasEfetivas(doTreino);
  const ligacao =
    doTreino.find((l) => l.exercicio_id === exercicioId) ?? doTreino.find((l) => alternativas.get(l.id) === exercicioId);
  // Só se registra série de um exercício que está neste treino.
  if (ligacao === undefined) return { estado: 'fora-do-treino', treino, exercicio };
  const sessao = await sessaoEmAndamento(db, treinoId, agora);
  if (sessao === null) return { estado: 'sem-sessao', treino, exercicio };

  const [sessoes, todasSeries, descansoPadrao, catalogo] = await Promise.all([
    listarAtivos(db, 'sessao'),
    listarAtivos(db, 'serie'),
    lerDescansoS(db),
    // O desenho é enfeite: se o catálogo não carregar, a tela segue sem ele.
    carregarCatalogo().catch(() => []),
  ]);
  const series = todasSeries.filter((s) => s.exercicio_id === exercicioId);
  const [recuperacao, dores] = await Promise.all([lerRecuperacao(db), listarAtivos(db, 'dor_checkin')]);
  const avisos = avisosDoTreino(recuperacao, dores, sessao, exercicio);
  const par = ligacao.exercicio_id === exercicioId ? alternativas.get(ligacao.id) : ligacao.exercicio_id;
  return {
    estado: 'ok',
    treino,
    exercicio,
    desenhoId: idNoCatalogo(catalogo, exercicio),
    sessao,
    avisos,
    planejadas: avisos.semanaLeve ? seriesNoDeload(ligacao.series_planejadas) : ligacao.series_planejadas,
    hoje: series.filter((s) => s.sessao_id === sessao.id).sort(porHorario),
    sugestao: calcularSugestao(exercicio, sessao, sessoes, series),
    descansoS: ligacao.descanso_s ?? descansoPadrao,
    noPar: todasSeries.filter((s) => s.sessao_id === sessao.id && s.exercicio_id === par && s.tipo === 'valida').length,
    repsMin: ligacao.reps_min,
    repsMax: ligacao.reps_max,
    observacao: ligacao.observacao,
    subirCarga:
      ligacao.reps_max !== null &&
      !sessao.reduzir_5 &&
      !avisos.semanaLeve &&
      deveSubirCarga({
        exercicio_id: exercicioId,
        sessao_atual: sessao,
        sessoes,
        series,
        reps_max: ligacao.reps_max,
        planejadas: ligacao.series_planejadas,
      }),
  };
}

export interface ValoresSerie {
  readonly peso_kg: number;
  readonly reps: number;
}

const REPS_PADRAO = 10;

/**
 * Peso e repetições que já vêm preenchidos na próxima série (só pré-preenchimento:
 * a pessoa sempre pode mudar).
 * - válida: a sugestão da regra de peso (que já olha as válidas de hoje);
 * - aquecimento/preparo: o último valor do mesmo tipo feito hoje, senão a sugestão;
 * - sem nada disso: zero kg e 10 repetições.
 */
export function valoresIniciais(tipo: TipoSerie, hoje: readonly Serie[], sugestao: CargaSugerida | null): ValoresSerie {
  const daSugestao = sugestao ?? { peso_kg: 0, reps: REPS_PADRAO };
  if (tipo === 'valida') return daSugestao;
  const ultima = [...hoje].reverse().find((s) => s.tipo === tipo);
  return ultima === undefined ? daSugestao : { peso_kg: ultima.peso_kg, reps: ultima.reps };
}

/** "38", "37,5": número com vírgula, sem zeros sobrando. */
export function formatarKg(kg: number): string {
  return String(Math.round(kg * 1000) / 1000).replace('.', ',');
}

/** "38 kg × 10". */
export function descreverSerie(serie: Pick<Serie, 'peso_kg' | 'reps'>): string {
  return `${formatarKg(serie.peso_kg)} kg × ${String(serie.reps)}`;
}

/** RIR gravado de 0 a 4; o 4 vale "4 ou mais". */
export function textoRir(rir: number): string {
  return rir >= 4 ? 'RIR 4+' : `RIR ${String(rir)}`;
}

/** MM:SS a partir de segundos (nunca negativo). */
export function formatarTempo(segundos: number): string {
  const total = Math.max(0, Math.floor(segundos));
  const minutos = Math.floor(total / 60);
  return `${String(minutos).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
