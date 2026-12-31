/** Contas da tela Evolução: levantamentos por treino, medidas por tipo, leitura e formatação de valores. */
import { ESQUEMAS, ErroValidacao, criarContexto, dataLocal } from '../../dados/esquema';
import type { Exercicio, Medida, Serie, Sessao } from '../../dados/tipos';
import { chaveDoNome } from '../treino/gerenciar';

/** Um exercício num treino: só as séries válidas com pelo menos uma repetição. */
export interface TreinoDoExercicio {
  readonly sessaoId: string;
  readonly inicio: string;
  /** Data local do começo do treino, AAAA-MM-DD. */
  readonly data: string;
  readonly cargaMaxima: number;
  /** Mais repetições feitas com a carga máxima (sem carga: o máximo de repetições do treino). */
  readonly repsNaCargaMaxima: number;
  /** Soma de carga × repetições. */
  readonly volume: number;
  readonly series: number;
}

export interface EvolucaoDoExercicio {
  readonly exercicio: Exercicio;
  /** Do mais antigo ao mais novo (nunca vazio). */
  readonly treinos: readonly TreinoDoExercicio[];
  /** Só há séries com 0 kg (peso do corpo): o que evolui são as repetições. */
  readonly semCarga: boolean;
  /** A maior carga; no empate, a de mais repetições (e, ainda empatado, a primeira vez). */
  readonly recordeCarga: TreinoDoExercicio;
  /** Primeira vez que o maior volume foi feito. */
  readonly recordeVolume: TreinoDoExercicio;
}

/** Tira a sujeira do ponto flutuante das somas (0,1 + 0,2). */
const arredondar = (n: number): number => Math.round(n * 1000) / 1000;

function resumirTreino(sessao: Sessao, series: readonly Serie[]): TreinoDoExercicio {
  const cargaMaxima = Math.max(...series.map((s) => s.peso_kg));
  return {
    sessaoId: sessao.id,
    inicio: sessao.inicio,
    data: dataLocal(new Date(sessao.inicio)),
    cargaMaxima,
    repsNaCargaMaxima: Math.max(...series.filter((s) => s.peso_kg === cargaMaxima).map((s) => s.reps)),
    volume: arredondar(series.reduce((soma, s) => soma + s.peso_kg * s.reps, 0)),
    series: series.length,
  };
}

/**
 * Evolução de cada exercício já feito, o feito por último primeiro. Exercício
 * excluído continua aqui (o histórico não some); série ou treino excluído não conta.
 */
export function evolucaoPorExercicio(
  exercicios: readonly Exercicio[],
  sessoes: readonly Sessao[],
  series: readonly Serie[],
): EvolucaoDoExercicio[] {
  const sessaoPorId = new Map(sessoes.filter((s) => !s.excluido).map((s) => [s.id, s]));
  const porExercicio = new Map<string, Map<string, Serie[]>>();
  for (const serie of series) {
    if (serie.excluido || serie.tipo !== 'valida' || serie.reps === 0 || !sessaoPorId.has(serie.sessao_id)) continue;
    const treinos = porExercicio.get(serie.exercicio_id) ?? new Map<string, Serie[]>();
    porExercicio.set(serie.exercicio_id, treinos);
    const doTreino = treinos.get(serie.sessao_id) ?? [];
    treinos.set(serie.sessao_id, doTreino);
    doTreino.push(serie);
  }

  const resultado: EvolucaoDoExercicio[] = [];
  for (const exercicio of exercicios) {
    const doExercicio = porExercicio.get(exercicio.id);
    if (doExercicio === undefined) continue;
    const treinos = [...doExercicio]
      .flatMap(([sessaoId, lista]) => {
        const sessao = sessaoPorId.get(sessaoId);
        return sessao === undefined ? [] : [resumirTreino(sessao, lista)];
      })
      .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.sessaoId.localeCompare(b.sessaoId));
    resultado.push({
      exercicio,
      treinos,
      semCarga: treinos.every((t) => t.cargaMaxima === 0),
      recordeCarga: treinos.reduce((melhor, t) =>
        t.cargaMaxima > melhor.cargaMaxima ||
        (t.cargaMaxima === melhor.cargaMaxima && t.repsNaCargaMaxima > melhor.repsNaCargaMaxima)
          ? t
          : melhor,
      ),
      recordeVolume: treinos.reduce((melhor, t) => (t.volume > melhor.volume ? t : melhor)),
    });
  }
  const ultimo = (e: EvolucaoDoExercicio): string => e.treinos.at(-1)?.inicio ?? '';
  return resultado.sort(
    (a, b) => ultimo(b).localeCompare(ultimo(a)) || a.exercicio.nome.localeCompare(b.exercicio.nome, 'pt-BR'),
  );
}

/** Lê "82,5" ou "82.5" (até 2 casas); null se não for um número assim. */
export function lerNumero(texto: string): number | null {
  const limpo = texto.trim();
  return /^\d+([.,]\d{1,2})?$/.test(limpo) ? Number(limpo.replace(',', '.')) : null;
}

/** O que há de errado na data (AAAA-MM-DD) de um registro, ou null. `hoje` também em AAAA-MM-DD. */
export function erroDaData(data: string, hoje: string): string | null {
  if (data === '') return 'Escolha a data.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return 'Data inválida.';
  const instante = new Date(`${data}T00:00:00Z`);
  if (Number.isNaN(instante.getTime()) || instante.toISOString().slice(0, 10) !== data) return 'Data inválida.';
  if (data > hoje) return 'A data não pode ser no futuro.';
  if (data < '2000-01-01') return 'Use uma data de 2000 em diante.';
  return null;
}

export const MAX_TIPO_MEDIDA = 40;

/** Confere o nome de um tipo de medida; devolve o nome pronto ou o texto do erro. */
export function conferirTipo(bruto: string, agora: Date = new Date()): { readonly tipo: string } | { readonly erro: string } {
  const tipo = bruto.replace(/\s+/g, ' ').trim();
  if (tipo === '') return { erro: 'Digite o nome da medida.' };
  if (tipo.length > MAX_TIPO_MEDIDA) return { erro: `O nome da medida pode ter até ${String(MAX_TIPO_MEDIDA)} caracteres.` };
  try {
    return { tipo: ESQUEMAS.medida.tipo(tipo, 'tipo', criarContexto(agora)) };
  } catch (erro) {
    if (erro instanceof ErroValidacao) return { erro: 'O nome tem caracteres que não podem ser usados.' };
    throw erro;
  }
}

/** Dois nomes de medida são o mesmo tipo se só mudam caixa, acento ou espaços. */
export const chaveDoTipo = chaveDoNome;

/** Ordem cronológica (empate: a edição mais antiga primeiro), sem mexer na lista recebida. */
export function porData<T extends { readonly data: string; readonly atualizado_em: string; readonly id: string }>(
  registros: readonly T[],
): T[] {
  return [...registros].sort(
    (a, b) => a.data.localeCompare(b.data) || a.atualizado_em.localeCompare(b.atualizado_em) || a.id.localeCompare(b.id),
  );
}

export interface TipoDeMedida {
  readonly chave: string;
  readonly rotulo: string;
}

/** Os tipos já registrados, em ordem alfabética, escritos como no registro mais recente. */
export function tiposDeMedida(medidas: readonly Medida[]): TipoDeMedida[] {
  const rotulos = new Map<string, string>();
  for (const medida of porData(medidas)) {
    const rotulo = medida.tipo.charAt(0).toLocaleUpperCase('pt-BR') + medida.tipo.slice(1);
    rotulos.set(chaveDoTipo(medida.tipo), rotulo);
  }
  return [...rotulos]
    .map(([chave, rotulo]) => ({ chave, rotulo }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}

export function textoRepeticoes(n: number): string {
  return n === 1 ? '1 repetição' : `${String(n)} repetições`;
}

/** "2026-12-01" vira "01/12/2026" (texto puro: sem fuso no meio). */
export function formatarData(data: string): string {
  return data.split('-').reverse().join('/');
}

export function formatarNumero(n: number): string {
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

/** O que se registra: o peso do corpo ou uma medida. */
export interface Grandeza {
  readonly nome: 'o peso' | 'a medida';
  readonly unidade: 'kg' | 'cm';
  readonly minimo: number;
  readonly maximo: number;
}

/** A faixa é a mesma que o esquema do backup aceita (a medida ainda precisa ser maior que zero). */
export const PESO: Grandeza = { nome: 'o peso', unidade: 'kg', minimo: 20, maximo: 400 };
export const MEDIDA: Grandeza = { nome: 'a medida', unidade: 'cm', minimo: 0.1, maximo: 1000 };

/** O que está digitado no formulário. `tipo` é null no peso corporal. */
export interface Campos {
  readonly data: string;
  readonly valor: string;
  readonly tipo: string | null;
}

export type Conferencia =
  | { readonly dados: { readonly data: string; readonly valor: number; readonly tipo: string | null } }
  | { readonly campo: keyof Campos; readonly erro: string };

export function conferirCampos(campos: Campos, grandeza: Grandeza, hoje: string): Conferencia {
  let tipo: string | null = null;
  if (campos.tipo !== null) {
    const conferido = conferirTipo(campos.tipo);
    if ('erro' in conferido) return { campo: 'tipo', erro: conferido.erro };
    tipo = conferido.tipo;
  }
  const valor = lerNumero(campos.valor);
  if (valor === null || valor < grandeza.minimo || valor > grandeza.maximo) {
    const faixa = `de ${formatarNumero(grandeza.minimo)} a ${formatarNumero(grandeza.maximo)}`;
    return { campo: 'valor', erro: `Digite ${grandeza.nome} em ${grandeza.unidade}, ${faixa} (ex.: 82,5).` };
  }
  const erro = erroDaData(campos.data, hoje);
  return erro === null ? { dados: { data: campos.data, valor, tipo } } : { campo: 'data', erro };
}
