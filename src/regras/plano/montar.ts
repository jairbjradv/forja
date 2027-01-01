/**
 * Gerador de treino (ESCOPO 4.8 e MODELO-FADIGA): divisão pelos dias, volume pela
 * prioridade de cada músculo e exercícios da lista curada. Função pura.
 *
 * As metas em séries válidas por semana (principal vale 1, secundário meia) são as de
 * `regras/fadiga`: a meta gravada do músculo (Foco 10, Desenvolvimento 8 e Manutenção 3
 * quando não mudou). Do nível 2 em diante, o gerador põe uma série além da meta de quem
 * está em Desenvolvimento no começo da faixa: iniciante começa com menos.
 *
 * Tetos por sessão, que valem mais que a meta: o do músculo (`teto_sessao`), 26 séries no
 * total e um leg press. O que ficar abaixo é mostrado na sugestão (`abaixoDaMeta`).
 * Músculo em foco tem ainda 6 séries diretas, mesmo que o trabalho indireto já cubra
 * a meta, e todo músculo ganha ao menos 2 séries antes de os focos serem completados.
 * Com 5 dias ou mais, cada sessão tem ao menos 4 exercícios, se couber.
 */
import type { EntradaCatalogo } from '../../catalogo/converter';
import {
  GRUPOS_MUSCULARES,
  type DiaSemana,
  type GrupoMuscular,
  type NivelExperiencia,
  type NivelPlano,
  type PreferenciaEquipamento,
} from '../../dados/tipos';
import { MAX_GRUPOS_EM_FOCO, METAS, type DadosPrioridade } from '../fadiga';
import { PADROES } from './curada';
import { opcoesDoPadrao, ordenarOpcoes, repeteLegPress, type Opcao } from './escolha';
import { COMPLEMENTARES, GRANDES, PRINCIPAIS, prioridadePadrao, prioridadesDoPlano } from './prioridades';

/** Séries válidas numa sessão, somando todos os exercícios. */
export const TETO_SERIES_SESSAO = 26;
/** Com 5 dias ou mais, sessão com menos que isso não compensa a ida à academia. */
export const MIN_EXERCICIOS_POR_SESSAO = 4;
const DIAS_COM_MINIMO = 5;
/** Séries contadas na semana que cada músculo tem garantidas. */
export const RESERVA_POR_MUSCULO = 2;
/**
 * Os músculos sobem em degraus, juntos: se a sessão encher, faltam umas séries a
 * cada um em vez de faltar tudo aos últimos da fila.
 */
const DEGRAUS = [4, 6, METAS.desenvolvimento.minimo];
const SERIES_ALEM_DA_META = 1;
const MAX_SERIES_POR_EXERCICIO: Readonly<Record<NivelPlano, number>> = { 1: 3, 2: 4, 3: 4 };
const MIN_SERIES_POR_EXERCICIO = 2;
/** Séries com o músculo como principal que o Foco garante por semana. */
export const DIRETAS_EM_FOCO = 6;

export function nivelDaExperiencia(nivel: NivelExperiencia): NivelPlano {
  return nivel === 'iniciante' ? 1 : nivel === 'intermediario' ? 2 : 3;
}

export type TipoSessao = 'corpo' | 'superior' | 'inferior' | 'empurrar' | 'puxar' | 'pernas';

const NOME_DA_SESSAO: Readonly<Record<TipoSessao, string>> = {
  corpo: 'Corpo inteiro',
  superior: 'Upper',
  inferior: 'Lower',
  empurrar: 'Empurrar',
  puxar: 'Puxar',
  pernas: 'Pernas',
};

const PERNAS: readonly GrupoMuscular[] = [
  'quadriceps',
  'posteriores',
  'gluteos',
  'panturrilha',
  'adutores',
  'abdutores',
  'lombar',
  'abdomen',
];

export const MUSCULOS_DA_SESSAO: Readonly<Record<TipoSessao, readonly GrupoMuscular[]>> = {
  corpo: GRUPOS_MUSCULARES,
  superior: ['peito', 'costas', 'trapezio', 'ombros', 'biceps', 'triceps', 'antebraco', 'abdomen'],
  inferior: PERNAS,
  empurrar: ['peito', 'ombros', 'triceps', 'abdomen'],
  puxar: ['costas', 'trapezio', 'biceps', 'antebraco'],
  pernas: PERNAS,
};

/** Divisão pelo número de dias (2 a 7). */
export function divisaoDosDias(dias: number): readonly TipoSessao[] {
  if (!Number.isInteger(dias) || dias < 2 || dias > 7) throw new RangeError('A divisão precisa de 2 a 7 dias');
  if (dias <= 3) return Array<TipoSessao>(dias).fill('corpo');
  if (dias === 6) return ['empurrar', 'puxar', 'pernas', 'empurrar', 'puxar', 'pernas'];
  return Array.from({ length: dias }, (_, i) => (i % 2 === 0 ? 'superior' : 'inferior'));
}

export interface PedidoPlano {
  readonly nivel_plano: NivelPlano;
  readonly enfases: readonly GrupoMuscular[];
  readonly dias_semana: readonly DiaSemana[];
  readonly equipamento: PreferenciaEquipamento;
  /** O que está gravado em `musculo_prioridade`; sem isto, o padrão do gerador. */
  readonly prioridades?: readonly DadosPrioridade[];
}

/** O pedido com a prioridade de cada músculo resolvida. */
interface Montagem extends PedidoPlano {
  readonly prio: (musculo: GrupoMuscular) => DadosPrioridade;
}

function resolver(pedido: PedidoPlano): Montagem {
  const mapa = prioridadesDoPlano(pedido.enfases, pedido.prioridades);
  // O mapa tem todos os grupos; o `??` só satisfaz o tipo.
  return { ...pedido, prio: (musculo) => mapa.get(musculo) ?? prioridadePadrao(musculo) };
}

export interface LinhaPlano {
  readonly entrada: EntradaCatalogo;
  readonly series: number;
}

export interface TreinoPlano {
  readonly nome: string;
  readonly tipo: TipoSessao;
  readonly dia: DiaSemana;
  readonly linhas: readonly LinhaPlano[];
}

interface Sessao {
  readonly dia: DiaSemana;
  readonly tipo: TipoSessao;
  readonly linhas: LinhaPlano[];
  /** Séries contadas por músculo nesta sessão. */
  readonly contado: Map<GrupoMuscular, number>;
  series: number;
}

/** Quanto cada série do exercício conta em cada músculo. */
function pesos(entrada: EntradaCatalogo): (readonly [GrupoMuscular, number])[] {
  const todos = [[entrada.m, 1] as const, ...entrada.x.map((m) => [m, 0.5] as const)];
  return todos.flatMap(([m, peso]) => (m === 'outros' ? [] : [[m, peso] as const]));
}

function contadoNaSemana(sessoes: readonly Sessao[], musculo: GrupoMuscular): number {
  return sessoes.reduce((soma, s) => soma + (s.contado.get(musculo) ?? 0), 0);
}

/** Maior número de séries (até `desejado`) que cabe nos tetos da sessão: o total e o de cada músculo. */
function seriesQueCabem(sessao: Sessao, entrada: EntradaCatalogo, desejado: number, montagem: Montagem): number {
  return pesos(entrada).reduce(
    (menor, [m, peso]) => Math.min(menor, Math.floor((montagem.prio(m).teto_sessao - (sessao.contado.get(m) ?? 0)) / peso)),
    Math.min(desejado, TETO_SERIES_SESSAO - sessao.series),
  );
}

function diretasNaSemana(sessoes: readonly Sessao[], musculo: GrupoMuscular): number {
  return sessoes
    .flatMap((s) => s.linhas)
    .reduce((soma, l) => (l.entrada.m === musculo ? soma + l.series : soma), 0);
}

function somar(sessao: Sessao, entrada: EntradaCatalogo, series: number): void {
  sessao.series += series;
  for (const [m, peso] of pesos(entrada)) sessao.contado.set(m, (sessao.contado.get(m) ?? 0) + peso * series);
}

/** Uma série a mais num exercício do plano que atenda a `serve`; false se nenhum tem folga. */
function acrescentarSerie(
  sessoes: readonly Sessao[],
  musculo: GrupoMuscular,
  maximo: number,
  serve: (entrada: EntradaCatalogo) => boolean,
  montagem: Montagem,
): boolean {
  const porVolume = [...sessoes].sort((a, b) => (a.contado.get(musculo) ?? 0) - (b.contado.get(musculo) ?? 0));
  for (const sessao of porVolume) {
    for (const [i, linha] of sessao.linhas.entries()) {
      if (!serve(linha.entrada) || linha.series >= maximo || seriesQueCabem(sessao, linha.entrada, 1, montagem) < 1) continue;
      sessao.linhas[i] = { entrada: linha.entrada, series: linha.series + 1 };
      somar(sessao, linha.entrada, 1);
      return true;
    }
  }
  return false;
}

/** As opções de cada padrão de movimento do músculo, na ordem de escolha. */
function opcoesDoMusculo(
  musculo: GrupoMuscular,
  montagem: Montagem,
  porId: ReadonlyMap<string, EntradaCatalogo>,
): Opcao[][] {
  const emFoco = montagem.prio(musculo).nivel === 'foco';
  return PADROES[musculo].map((p) =>
    ordenarOpcoes(opcoesDoPadrao(p, porId), montagem.nivel_plano, montagem.equipamento, emFoco),
  );
}

/**
 * O exercício que entra na sessão, com até `desejado` séries (no mínimo 2), ou
 * undefined. `vez` alterna os padrões (supino reto, inclinado, crucifixo...).
 */
function escolher(
  sessao: Sessao,
  padroes: readonly (readonly Opcao[])[],
  vez: number,
  desejado: number,
  montagem: Montagem,
): LinhaPlano | undefined {
  const usados = sessao.linhas.map((l) => l.entrada.i);
  const inicio = vez % padroes.length;
  const rodada = [...padroes.slice(inicio), ...padroes.slice(0, inicio)];
  // A melhor opção de cada padrão antes da segunda de qualquer um: se o teto de um
  // músculo secundário barra uma, outra ainda pode caber.
  return Array.from({ length: Math.max(...rodada.map((o) => o.length)) }, (_, i) => rodada.flatMap((o) => o[i] ?? []))
    .flat()
    .filter((o) => !usados.includes(o.entrada.i) && !repeteLegPress(o.entrada.i, usados))
    .map((o) => ({ entrada: o.entrada, series: seriesQueCabem(sessao, o.entrada, desejado, montagem) }))
    .find((c) => c.series >= MIN_SERIES_POR_EXERCICIO);
}

function incluir(sessao: Sessao, linha: LinhaPlano): void {
  sessao.linhas.push(linha);
  somar(sessao, linha.entrada, linha.series);
}

/**
 * Até onde levar o músculo: as séries diretas do foco ou um total de séries na semana
 * (limitado à meta da prioridade).
 */
type Alvo = 'diretas' | number;

/** Distribui as séries de um músculo pelas sessões que o treinam, até o alvo. */
function cobrir(
  sessoes: readonly Sessao[],
  musculo: GrupoMuscular,
  montagem: Montagem,
  porId: ReadonlyMap<string, EntradaCatalogo>,
  alvo: Alvo,
): void {
  const { nivel: prioridade, meta_semanal } = montagem.prio(musculo);
  const emFoco = prioridade === 'foco';
  const alem =
    prioridade === 'desenvolvimento' && meta_semanal === METAS.desenvolvimento.minimo && montagem.nivel_plano > 1;
  const cheia = meta_semanal + (alem ? SERIES_ALEM_DA_META : 0);
  const meta = alvo === 'diretas' ? cheia : Math.min(alvo, cheia);
  const padroes = opcoesDoMusculo(musculo, montagem, porId);
  const possiveis = sessoes.filter((s) => MUSCULOS_DA_SESSAO[s.tipo].includes(musculo));
  const cheias = new Set<Sessao>();
  const faltam = (): number =>
    alvo === 'diretas' ? DIRETAS_EM_FOCO - diretasNaSemana(sessoes, musculo) : meta - contadoNaSemana(sessoes, musculo);
  const maximo = MAX_SERIES_POR_EXERCICIO[montagem.nivel_plano];
  // Primeiro num exercício direto; senão num que conte o músculo como secundário.
  const limite = emFoco ? maximo + 1 : maximo;
  const acrescentar = (): boolean =>
    acrescentarSerie(sessoes, musculo, limite, (e) => e.m === musculo, montagem) ||
    (alvo !== 'diretas' &&
      acrescentarSerie(sessoes, musculo, limite, (e) => (e.x as readonly string[]).includes(musculo), montagem));
  let blocos = sessoes.flatMap((s) => s.linhas).filter((l) => l.entrada.m === musculo).length;
  while (faltam() > 0) {
    // Falta pouco: uma série num exercício que já está no treino, em vez de outro.
    if (faltam() < MIN_SERIES_POR_EXERCICIO && acrescentar()) continue;
    // Já está em 2 dias: mais séries nos mesmos exercícios, sem alongar a lista.
    const vezes = sessoes.filter((s) => s.linhas.some((l) => l.entrada.m === musculo)).length;
    if (alvo !== 'diretas' && alvo > RESERVA_POR_MUSCULO && vezes >= 2 && acrescentarSerie(sessoes, musculo, maximo, (e) => e.m === musculo, montagem)) continue;
    // Primeiro a sessão com menos deste músculo (frequência), depois a mais vazia.
    // Na manutenção uma vez por semana basta: vale só a mais vazia.
    const doMusculo = (s: Sessao): number => (prioridade === 'manutencao' ? 0 : (s.contado.get(musculo) ?? 0));
    const [sessao] = possiveis.filter((s) => !cheias.has(s)).sort((a, b) => doMusculo(a) - doMusculo(b) || a.series - b.series);
    if (sessao === undefined) {
      // Não cabe outro exercício em sessão nenhuma: completa nos que já estão.
      if (acrescentar()) continue;
      return;
    }
    const falta = faltam();
    const frequencia = sessoes.filter((s) => (s.contado.get(musculo) ?? 0) > 0).length;
    // Não gasta tudo num dia só: a meta pede o músculo ao menos 2 vezes na semana.
    const parte = prioridade !== 'manutencao' && frequencia === 0 && possiveis.length > 1 && falta >= 4 ? falta / 2 : falta;
    const desejado = Math.min(Math.max(Math.ceil(parte), MIN_SERIES_POR_EXERCICIO), maximo);
    const linha = escolher(sessao, padroes, blocos, desejado, montagem);
    if (linha === undefined) {
      cheias.add(sessao);
      continue;
    }
    incluir(sessao, linha);
    blocos++;
  }
}

/** Os músculos por prioridade: as ênfases do perfil na frente, depois a ordem dos grupos. */
function porPrioridade(montagem: Montagem, nivel: DadosPrioridade['nivel']): GrupoMuscular[] {
  const ordem = [...new Set([...montagem.enfases, ...PRINCIPAIS, ...COMPLEMENTARES])];
  return ordem.filter((m) => montagem.prio(m).nivel === nivel);
}

/**
 * Monta em passos; o que vem por último é o primeiro a ficar de fora quando a sessão
 * enche (a Manutenção, além da reserva):
 * 1. a reserva de abdutores e lombar (todo exercício deles conta para glúteos: depois
 *    não sobraria teto);
 * 2. o mínimo de séries diretas dos primeiros focos, antes que o trabalho indireto ocupe
 *    o teto deles (ex.: glúteo no agachamento);
 * 3. a base dos grandes: os exercícios deles já alimentam os menores;
 * 4. a reserva de todos os outros músculos;
 * 5. o que falta dos focos, do Desenvolvimento (em degraus) e, por último, da Manutenção.
 */
function distribuir(sessoes: readonly Sessao[], montagem: Montagem, porId: ReadonlyMap<string, EntradaCatalogo>): void {
  const passo = (musculos: readonly GrupoMuscular[], alvo: Alvo): void => {
    for (const m of musculos) cobrir(sessoes, m, montagem, porId, alvo);
  };
  const focos = porPrioridade(montagem, 'foco');
  passo(['abdutores', 'lombar'], RESERVA_POR_MUSCULO);
  passo(focos.slice(0, MAX_GRUPOS_EM_FOCO), 'diretas');
  passo(GRANDES, DEGRAUS[0] ?? RESERVA_POR_MUSCULO);
  passo([...PRINCIPAIS, ...COMPLEMENTARES], RESERVA_POR_MUSCULO);
  passo(focos, 'diretas');
  // Até 3 focos cabem inteiros; com mais, sobem juntos como os outros.
  if (focos.length <= MAX_GRUPOS_EM_FOCO) passo(focos, Infinity);
  else for (const degrau of [...DEGRAUS, Infinity]) passo(focos, degrau);
  const desenvolvimento = porPrioridade(montagem, 'desenvolvimento');
  for (const degrau of [...DEGRAUS, Infinity]) passo(desenvolvimento, degrau);
  passo(porPrioridade(montagem, 'manutencao'), Infinity);
}

/**
 * Divide um exercício de 3 séries ou mais em dois do mesmo músculo. Com 4 ou mais o
 * volume não muda (4 = 2 + 2); com 3 entra uma série a mais (2 + 2).
 */
function dividir(sessao: Sessao, montagem: Montagem, porId: ReadonlyMap<string, EntradaCatalogo>): boolean {
  const grandes = [...sessao.linhas.entries()]
    .filter(([, l]) => l.series > MIN_SERIES_POR_EXERCICIO)
    .sort(([, a], [, b]) => b.series - a.series);
  for (const [i, linha] of grandes) {
    const musculo = linha.entrada.m;
    if (musculo === 'outros') continue;
    const tiradas = Math.min(linha.series - MIN_SERIES_POR_EXERCICIO, MIN_SERIES_POR_EXERCICIO);
    somar(sessao, linha.entrada, -tiradas);
    const nova = escolher(sessao, opcoesDoMusculo(musculo, montagem, porId), 1, MIN_SERIES_POR_EXERCICIO, montagem);
    if (nova === undefined) {
      somar(sessao, linha.entrada, tiradas);
      continue;
    }
    sessao.linhas[i] = { entrada: linha.entrada, series: linha.series - tiradas };
    incluir(sessao, nova);
    return true;
  }
  return false;
}

/** Mais um exercício de 2 séries, no músculo da sessão com mais folga na semana. */
function somarExercicio(
  sessoes: readonly Sessao[],
  sessao: Sessao,
  montagem: Montagem,
  porId: ReadonlyMap<string, EntradaCatalogo>,
): boolean {
  // Até onde o preenchimento pode levar o volume da semana: o topo da faixa do músculo.
  const topo = (m: GrupoMuscular): number => {
    const { nivel, meta_semanal, mvr } = montagem.prio(m);
    return Math.max(METAS[nivel].maximo ?? mvr ?? METAS.desenvolvimento.maximo ?? meta_semanal, meta_semanal);
  };
  const ocupado = (m: GrupoMuscular): number => (contadoNaSemana(sessoes, m) + MIN_SERIES_POR_EXERCICIO) / topo(m);
  const comFolga = MUSCULOS_DA_SESSAO[sessao.tipo].filter((m) => ocupado(m) <= 1).sort((a, b) => ocupado(a) - ocupado(b));
  for (const musculo of comFolga) {
    const linha = escolher(sessao, opcoesDoMusculo(musculo, montagem, porId), 0, MIN_SERIES_POR_EXERCICIO, montagem);
    if (linha !== undefined) {
      incluir(sessao, linha);
      return true;
    }
  }
  return false;
}

/** Com muitos dias, nenhuma sessão fica com menos de 4 exercícios (se couber). */
function preencher(sessoes: readonly Sessao[], montagem: Montagem, porId: ReadonlyMap<string, EntradaCatalogo>): void {
  if (sessoes.length < DIAS_COM_MINIMO) return;
  for (const sessao of sessoes) {
    while (sessao.linhas.length < MIN_EXERCICIOS_POR_SESSAO) {
      if (!dividir(sessao, montagem, porId) && !somarExercicio(sessoes, sessao, montagem, porId)) break;
    }
  }
}

/** Há sessão com menos exercícios que o mínimo: vale sugerir menos dias. */
export function temTreinoCurto(treinos: readonly TreinoPlano[]): boolean {
  return treinos.length >= DIAS_COM_MINIMO && treinos.some((t) => t.linhas.length < MIN_EXERCICIOS_POR_SESSAO);
}

export interface FaltaNoPlano {
  readonly musculo: GrupoMuscular;
  readonly series: number;
  readonly meta: number;
}

/** Os músculos que o plano deixou abaixo da meta da prioridade. */
export function abaixoDaMeta(
  treinos: readonly TreinoPlano[],
  enfases: readonly GrupoMuscular[],
  prioridades?: readonly DadosPrioridade[],
): FaltaNoPlano[] {
  const volume = volumeDoPlano(treinos);
  return [...prioridadesDoPlano(enfases, prioridades).values()].flatMap(({ musculo, meta_semanal: meta }) => {
    const series = volume.get(musculo) ?? 0;
    return series < meta ? [{ musculo, series, meta }] : [];
  });
}

export function montarPlano(pedido: PedidoPlano, catalogo: readonly EntradaCatalogo[]): TreinoPlano[] {
  // Segunda primeiro, domingo por último.
  const dias = [...new Set(pedido.dias_semana)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const divisao = divisaoDosDias(dias.length);
  const sessoes: Sessao[] = dias.map((dia, i) => ({
    dia,
    tipo: divisao[i] ?? 'corpo',
    linhas: [],
    contado: new Map(),
    series: 0,
  }));
  const porId = new Map(catalogo.map((e) => [e.i, e]));
  const montagem = resolver(pedido);
  distribuir(sessoes, montagem, porId);
  preencher(sessoes, montagem, porId);

  // No treino: o foco primeiro, depois os grandes e, por último, os complementares.
  const naOrdem: readonly string[] = [...porPrioridade(montagem, 'foco'), ...PRINCIPAIS, ...COMPLEMENTARES];
  const posicao = (l: LinhaPlano): number => naOrdem.indexOf(l.entrada.m);
  const vezes = new Map<TipoSessao, number>();
  return sessoes.map((sessao) => {
    const vez = vezes.get(sessao.tipo) ?? 0;
    vezes.set(sessao.tipo, vez + 1);
    return {
      nome: `${NOME_DA_SESSAO[sessao.tipo]} ${String.fromCharCode(65 + vez)}`,
      tipo: sessao.tipo,
      dia: sessao.dia,
      linhas: [...sessao.linhas].sort((a, b) => posicao(a) - posicao(b)),
    };
  });
}

/** Séries contadas por músculo na semana (principal 1, secundário meia). */
export function volumeDoPlano(treinos: readonly TreinoPlano[]): ReadonlyMap<GrupoMuscular, number> {
  const volume = new Map<GrupoMuscular, number>();
  for (const treino of treinos) {
    for (const { entrada, series } of treino.linhas) {
      for (const [m, peso] of pesos(entrada)) volume.set(m, (volume.get(m) ?? 0) + peso * series);
    }
  }
  return volume;
}
