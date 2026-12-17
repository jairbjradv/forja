/**
 * Peso sugerido na série válida (ESCOPO 4.1) e o "Reduzir 5%".
 *
 * Funções puras: recebem o histórico já lido do banco e devolvem a sugestão.
 * Não leem relógio, não gravam nada, não alteram as entradas.
 *
 * Modelo de decisão adotado (cobre as regras 1, 3, 4, 5 e 6 do ESCOPO 4.1):
 * - Só contam séries `tipo = 'valida'`, `excluido = false`, do exercício pedido.
 *   Aquecimento e preparo nunca viram referência.
 * - Referência histórica = última válida (maior `feita_em`) da sessão mais recente
 *   (maior `inicio`) ANTERIOR à atual, não excluída, com `reduzir_5 = false` e que
 *   tenha válida do exercício. Preferir as sessões normais cobre as regras 4 e 5;
 *   energia baixa + Manter grava `reduzir_5 = false` e conta normal (regra 6).
 * - Sem nenhuma sessão normal com o exercício (decisão do dono, 17/12/2026: "usa a
 *   última série válida mesmo"): vale a última válida da sessão Reduzir mais recente
 *   com o exercício, com peso e reps como registrados (o desconto não é desfeito).
 * - Sessão atual com `reduzir_5 = true` (regra 3, "as válidas de hoje vêm com −5%"):
 *   a sugestão é SEMPRE a referência histórica −5%, arredondada ao incremento, com
 *   as mesmas repetições, mesmo depois de já haver válida hoje (e mesmo que a pessoa
 *   tenha subido a carga no meio do treino). Se a referência veio de uma sessão
 *   Reduzir, o −5% incide sobre a carga já reduzida: consequência literal da regra 3.
 * - Sessão atual com Reduzir e sem histórico nenhum: não há o que descontar; vale a
 *   última válida de hoje, se houver.
 * - Sessão atual normal: a última válida do exercício, incluindo as de hoje
 *   (se já houver válida hoje, vale a última de hoje; senão, a histórica).
 */
import type { Serie, Sessao } from '../dados/tipos';

/** Campos da sessão que a regra usa. */
export type SessaoParaPeso = Pick<Sessao, 'id' | 'inicio' | 'reduzir_5' | 'excluido'>;

/** Campos da série que a regra usa. */
export type SerieParaPeso = Pick<
  Serie,
  'id' | 'sessao_id' | 'exercicio_id' | 'tipo' | 'peso_kg' | 'reps' | 'feita_em' | 'excluido'
>;

/** Peso e repetições que vêm preenchidos na próxima série válida. */
export interface CargaSugerida {
  readonly peso_kg: number;
  readonly reps: number;
}

export interface EntradaPesoSugerido {
  readonly exercicio_id: string;
  /** Sessão em andamento. Ela e as que começam no mesmo instante ou depois não são histórico. */
  readonly sessao_atual: Pick<Sessao, 'id' | 'inicio' | 'reduzir_5'>;
  /** Sessões conhecidas, em qualquer ordem (a atual pode estar junto). */
  readonly sessoes: readonly SessaoParaPeso[];
  /** Séries conhecidas, em qualquer ordem, de qualquer exercício. */
  readonly series: readonly SerieParaPeso[];
  /** `Exercicio.incremento_kg` (padrão 2,5 kg; halter 2 kg). */
  readonly incremento_kg: number;
}

/** Folga para erro de ponto flutuante ao contar passos do incremento. */
const TOLERANCIA = 1e-9;
/** Casas usadas para limpar o resultado (evita 2,8000000000000003). */
const ESCALA = 1e6;

function exigirIncremento(incremento_kg: number): void {
  if (!Number.isFinite(incremento_kg) || incremento_kg <= 0) {
    throw new RangeError(`incremento_kg precisa ser finito e > 0 (recebido: ${String(incremento_kg)})`);
  }
}

/**
 * Reduz 5% e arredonda ao múltiplo mais próximo do incremento do aparelho.
 * Empate (exatamente no meio de dois múltiplos) vai para BAIXO: o objetivo é reduzir.
 *
 * Alcance real (fiel ao ESCOPO, sem forçar um passo a menos): o desconto de 5% só
 * muda um peso que está na grade do incremento quando chega a meio passo, ou seja,
 * com peso ≥ 10 passos. Abaixo disso a carga volta ao mesmo valor:
 * - passo 2,5 kg: até 22,5 kg não muda; 25 kg → 22,5 kg;
 * - halter, passo 2 kg: até 18 kg não muda; 20 kg → 18 kg.
 * A tela (Etapa 4) deve comparar sugestão com referência e, se forem iguais com
 * Reduzir ativo, avisar "5% é menos que um passo, carga mantida".
 *
 * Garantias: nunca devolve mais que o peso de entrada (peso fora da grade e abaixo
 * de 10 passos, que arredondaria para cima, fica no próprio peso: 4 kg, passo 2,5 → 4)
 * e nunca zera uma carga positiva (1,3 kg, passo 2,5 → 1,3 e não 0). Peso 0 continua 0.
 *
 * @throws RangeError se peso_kg < 0 ou não finito, ou incremento_kg ≤ 0 ou não finito.
 */
export function reduzirCincoPorCento(peso_kg: number, incremento_kg: number): number {
  if (!Number.isFinite(peso_kg) || peso_kg < 0) {
    throw new RangeError(`peso_kg precisa ser finito e ≥ 0 (recebido: ${String(peso_kg)})`);
  }
  exigirIncremento(incremento_kg);
  // 95% em "passos do incremento". Multiplicar por 95 e dividir por 100 depois
  // mantém exatos os casos inteiros e de meio quilo (0,95 não é exato em binário).
  const passos = (peso_kg * 95) / (100 * incremento_kg);
  const inteiros = Math.floor(passos);
  // Sobe só se passar do meio com folga: empate (ou quase, por erro de ponto
  // flutuante) fica embaixo. 22,9999999 tem fração ~1 e sobe para 23, como deve.
  const n = passos - inteiros > 0.5 + TOLERANCIA ? inteiros + 1 : inteiros;
  const resultado = Math.round(n * incremento_kg * ESCALA) / ESCALA;
  // Nunca acima do peso de entrada, nunca zerar carga positiva.
  if (resultado > peso_kg || resultado === 0) return peso_kg;
  return resultado;
}

/** Converte data ISO 8601 em instante (ms); data inválida lança RangeError. */
function instante(iso: string, campo: string, id: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new RangeError(`${campo} inválido no registro ${id}: ${JSON.stringify(iso)}`);
  }
  return ms;
}

/** `a` vem depois de `b`? Empate de horário: vence o maior id (estável, independe da ordem). */
function vemDepois(ta: number, idA: string, tb: number, idB: string): boolean {
  return ta > tb || (ta === tb && idA > idB);
}

interface SerieDatada {
  readonly serie: SerieParaPeso;
  readonly feita_ms: number;
}

function ultimaSerie(series: readonly SerieDatada[]): SerieParaPeso | undefined {
  let ultima: SerieDatada | undefined;
  for (const s of series) {
    if (ultima === undefined || vemDepois(s.feita_ms, s.serie.id, ultima.feita_ms, ultima.serie.id)) {
      ultima = s;
    }
  }
  return ultima?.serie;
}

function carga(serie: SerieParaPeso): CargaSugerida {
  return { peso_kg: serie.peso_kg, reps: serie.reps };
}

/**
 * Peso e repetições sugeridos para a próxima série válida do exercício.
 * Devolve null quando não há referência: nenhuma válida ativa do exercício em sessão
 * anterior nem hoje.
 *
 * Datas validadas (todas, antes de decidir, para o erro não depender da ordem):
 * `inicio` da sessão atual e de TODAS as sessões não excluídas (mesmo as que não têm
 * o exercício), e `feita_em` das séries válidas ativas do exercício. Registros
 * excluídos ou de outro exercício não são lidos. Por isso uma data corrompida em
 * qualquer sessão derruba a sugestão: a tela deve capturar o RangeError e seguir
 * sem sugestão (campos vazios), sem travar o registro da série.
 *
 * Custo: O(sessões + séries) por chamada (uma passada em cada lista, sem ordenar).
 *
 * @throws RangeError se incremento_kg ≤ 0 ou não finito; se alguma das datas acima
 *   for inválida; ou, com Reduzir, se o peso da referência for negativo ou não finito.
 */
export function pesoSugerido(entrada: EntradaPesoSugerido): CargaSugerida | null {
  const { exercicio_id, sessao_atual, sessoes, series, incremento_kg } = entrada;
  exigirIncremento(incremento_kg);
  const inicioAtual = instante(sessao_atual.inicio, 'inicio', sessao_atual.id);

  // Válidas ativas do exercício, agrupadas por sessão (datas já validadas).
  const porSessao = new Map<string, SerieDatada[]>();
  for (const s of series) {
    if (s.excluido || s.tipo !== 'valida' || s.exercicio_id !== exercicio_id) continue;
    const datada: SerieDatada = { serie: s, feita_ms: instante(s.feita_em, 'feita_em', s.id) };
    const lista = porSessao.get(s.sessao_id);
    if (lista === undefined) porSessao.set(s.sessao_id, [datada]);
    else lista.push(datada);
  }

  // Sessões não excluídas, com início validado.
  const ativas = sessoes
    .filter((sessao) => !sessao.excluido)
    .map((sessao) => ({ sessao, inicio: instante(sessao.inicio, 'inicio', sessao.id) }));

  // Referência histórica, entre as sessões anteriores à atual com válida do exercício:
  // a normal mais recente; senão, a Reduzir mais recente (peso como registrado).
  let normal: Candidata | undefined;
  let reduzida: Candidata | undefined;
  for (const { sessao, inicio } of ativas) {
    if (sessao.id === sessao_atual.id || !(inicio < inicioAtual)) continue;
    const ultima = ultimaSerie(porSessao.get(sessao.id) ?? []);
    if (ultima === undefined) continue;
    const candidata: Candidata = { inicio, id: sessao.id, serie: ultima };
    if (sessao.reduzir_5) reduzida = maisRecente(reduzida, candidata);
    else normal = maisRecente(normal, candidata);
  }
  const referencia = (normal ?? reduzida)?.serie;
  const deHoje = ultimaSerie(porSessao.get(sessao_atual.id) ?? []);

  // Reduzir hoje: sempre a referência histórica −5% (regra 3), nunca a carga de hoje.
  // Sem histórico nenhum, não há o que descontar: vale a última válida de hoje.
  if (sessao_atual.reduzir_5 && referencia !== undefined) {
    return { peso_kg: reduzirCincoPorCento(referencia.peso_kg, incremento_kg), reps: referencia.reps };
  }

  // Sessão normal (ou Reduzir sem histórico): a última válida, incluindo as de hoje.
  const ultima = deHoje ?? referencia;
  return ultima === undefined ? null : carga(ultima);
}

interface Candidata {
  readonly inicio: number;
  readonly id: string;
  readonly serie: SerieParaPeso;
}

function maisRecente(atual: Candidata | undefined, nova: Candidata): Candidata {
  return atual === undefined || vemDepois(nova.inicio, nova.id, atual.inicio, atual.id) ? nova : atual;
}
