/**
 * Validação estrita dos registros, campo a campo.
 *
 * Usada em dois lugares:
 * - no importador de backup (o arquivo é entrada NÃO confiável);
 * - no repositório, antes de gravar, para o banco nunca guardar algo que um
 *   backup depois não conseguiria importar.
 *
 * Regras gerais:
 * - o objeto de saída é NOVO e montado só com os campos conhecidos, na ordem do
 *   esquema (nada do objeto de entrada é reaproveitado);
 * - campo desconhecido, campo ausente e chaves perigosas (`__proto__`,
 *   `constructor`, `prototype`) são rejeitados;
 * - mensagens em português, com o caminho do campo e nunca o conteúdo recebido;
 * - depois dos campos, valem as regras entre campos do mesmo registro (REGRAS).
 */
import {
  EQUIPAMENTOS,
  ESTABILIDADES,
  GRUPOS_MUSCULARES,
  MUSCULOS_EXERCICIO,
  NIVEIS_EXPERIENCIA,
  NIVEIS_PLANO,
  NIVEIS_PRIORIDADE,
  PREFERENCIAS_EQUIPAMENTO,
  SINAIS_CALIBRACAO,
  TIPOS_SERIE,
  type AntesDaEnfase,
  type GrupoMuscular,
  type NomeTabela,
  type RegistroBase,
  type Tabelas,
} from './tipos';

/** Erro de validação, com mensagem pronta para mostrar à pessoa. */
export class ErroValidacao extends Error {
  override readonly name = 'ErroValidacao';
}

/** Datas no futuro são aceitas até esta folga (relógios de celulares diferentes). */
export const TOLERANCIA_FUTURO_MS = 24 * 60 * 60 * 1000;

/** Nenhuma data do app é anterior a isto. */
const INSTANTE_MINIMO_MS = Date.UTC(2000, 0, 1);
const DATA_MINIMA = '2000-01-01';

const CHAVES_PERIGOSAS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const RE_INSTANTE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{3}))?Z$/;
const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_IDENTIFICADOR = /^[a-z][a-z0-9_]{0,39}$/;
/**
 * Caracteres recusados em texto livre, por classe Unicode: controle (Cc),
 * formatação invisível como largura zero, bidi, hífen suave e tags (Cf), uso
 * privado (Co), separadores de linha e parágrafo (Zl, Zp), e os "brancos" que
 * parecem letra (preenchedores do hangul e braille vazio). Os não atribuídos
 * (Cn) NÃO entram: dependem da versão Unicode do navegador, e um texto com
 * emoji novo, gravado num aparelho atualizado, seria recusado num antigo.
 * Exceções do Cf, tratadas antes (ver `semSequenciasDeEmoji`): o ZWJ dentro de
 * emoji composto e as tags da bandeira de subdivisão.
 */
const RE_INVISIVEIS = /[\p{Cc}\p{Cf}\p{Co}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0\u2800]/u;
/** Não-caracteres fixos do Unicode: U+FDD0–U+FDEF e U+xFFFE/U+xFFFF de todos os planos. */
const RE_NAO_CARACTERES =
  /[\uFDD0-\uFDEF\uFFFE\uFFFF\u{1FFFE}\u{1FFFF}\u{2FFFE}\u{2FFFF}\u{3FFFE}\u{3FFFF}\u{4FFFE}\u{4FFFF}\u{5FFFE}\u{5FFFF}\u{6FFFE}\u{6FFFF}\u{7FFFE}\u{7FFFF}\u{8FFFE}\u{8FFFF}\u{9FFFE}\u{9FFFF}\u{AFFFE}\u{AFFFF}\u{BFFFE}\u{BFFFF}\u{CFFFE}\u{CFFFF}\u{DFFFE}\u{DFFFF}\u{EFFFE}\u{EFFFF}\u{FFFFE}\u{FFFFF}\u{10FFFE}\u{10FFFF}]/u;
/**
 * ZWJ (U+200D) de emoji composto: depois de um pictograma (com seletor de
 * variação U+FE0F e modificadores de tom opcionais) e antes de outro.
 * Ex.: 🏋️‍♂️, 👨‍👩‍👧, 👩🏽‍💻. O pictograma seguinte fica de fora do casamento
 * (lookahead), para encadear vários ZWJ.
 */
const RE_ZWJ_DE_EMOJI = /(\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])*)\u200D(?=\p{Extended_Pictographic})/gu;
/**
 * Bandeira de subdivisão: 🏴, de 4 a 6 tags de dígito ou letra minúscula (país
 * + subdivisão, ex.: "gbsct" da Escócia) e o fim U+E007F. Nada de texto livre
 * escondido em tags.
 */
const RE_BANDEIRA_SUBDIVISAO = /\u{1F3F4}[\u{E0030}-\u{E0039}\u{E0061}-\u{E007A}]{4,6}\u{E007F}/gu;
/** Seletor de emoji U+FE0F, só logo depois de um pictograma. */
const RE_SELETOR_DE_EMOJI = /(\p{Extended_Pictographic})\uFE0F/gu;
/**
 * Ignoráveis por padrão (invisíveis em qualquer fonte) que sobram depois de
 * tirar as sequências de emoji: seletores de variação após letra, CGJ U+034F,
 * seletores mongóis, U+17B4... Pega também o que não é Cf.
 */
const RE_IGNORAVEIS = /\p{Default_Ignorable_Code_Point}/u;

/**
 * O texto sem os invisíveis legítimos de emoji (tags da bandeira, ZWJ entre
 * pictogramas e U+FE0F depois de pictograma), para conferir o resto.
 */
function semSequenciasDeEmoji(texto: string): string {
  return texto
    .replace(RE_BANDEIRA_SUBDIVISAO, '\u{1F3F4}')
    .replace(RE_ZWJ_DE_EMOJI, '$1')
    .replace(RE_SELETOR_DE_EMOJI, '$1');
}

/** Mais de 4 marcas combinantes seguidas (texto "zalgo"). */
const RE_MARCAS_DEMAIS = /\p{M}{5}/u;
/** Com a flag u, só um surrogate SOLTO (UTF-16 mal formado) casa com \p{Cs}. */
const RE_MAL_FORMADO = /\p{Cs}/u;

/** Contexto de uma validação: até quando uma data é aceita. */
export interface Contexto {
  readonly limiteFuturoMs: number;
  readonly limiteData: string;
}

export function criarContexto(agora: Date): Contexto {
  const limite = new Date(agora.getTime() + TOLERANCIA_FUTURO_MS);
  return { limiteFuturoMs: limite.getTime(), limiteData: dataLocal(limite) };
}

/** Data local AAAA-MM-DD (fuso do aparelho). */
export function dataLocal(data: Date): string {
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${String(data.getFullYear())}-${mes}-${dia}`;
}

/** `maxItens` (só nas listas) serve para estimar o tamanho máximo de um registro. */
export type Validador<T> = ((valor: unknown, caminho: string, ctx: Contexto) => T) & { readonly maxItens?: number };

/** Um validador por campo, obrigatório para todos os campos do tipo. */
export type Esquema<T> = { readonly [K in keyof T]-?: Validador<T[K]> };

function falhar(caminho: string, motivo: string): never {
  throw new ErroValidacao(`${caminho}: ${motivo}`);
}

/** Objeto literal comum (o que o JSON.parse produz), sem arrays nem classes. */
export function ehObjetoSimples(valor: unknown): valor is Record<string, unknown> {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) return false;
  const prototipo: unknown = Object.getPrototypeOf(valor);
  return prototipo === Object.prototype || prototipo === null;
}

/**
 * Confere as chaves de um objeto contra uma lista permitida. Chaves perigosas
 * têm mensagem própria; chaves desconhecidas não são ecoadas.
 */
export function conferirChaves(valor: Record<string, unknown>, permitidas: object, caminho: string): void {
  for (const chave of Object.keys(valor)) {
    if (CHAVES_PERIGOSAS.has(chave)) falhar(caminho, 'chave proibida no arquivo');
    if (!Object.hasOwn(permitidas, chave)) falhar(caminho, 'campo desconhecido');
  }
}

export function validarObjeto<T>(valor: unknown, esquema: Esquema<T>, caminho: string, ctx: Contexto): T {
  if (!ehObjetoSimples(valor)) falhar(caminho, 'esperado um objeto');
  conferirChaves(valor, esquema, caminho);
  const saida: Record<string, unknown> = {};
  for (const [campo, validar] of Object.entries<Validador<unknown>>(esquema)) {
    if (!Object.hasOwn(valor, campo)) falhar(`${caminho}.${campo}`, 'campo obrigatório ausente');
    saida[campo] = validar(valor[campo], `${caminho}.${campo}`, ctx);
  }
  return saida as T;
}

// ---------------------------------------------------------------- validadores

export const booleano: Validador<boolean> = (valor, caminho) =>
  typeof valor === 'boolean' ? valor : falhar(caminho, 'esperado verdadeiro ou falso');

export function ouNulo<T>(validar: Validador<T>): Validador<T | null> {
  return (valor, caminho, ctx) => (valor === null ? null : validar(valor, caminho, ctx));
}

export const uuid: Validador<string> = (valor, caminho) =>
  typeof valor === 'string' && RE_UUID.test(valor) ? valor : falhar(caminho, 'identificador (UUID) inválido');

export function numero(minimo: number, maximo: number): Validador<number> {
  return (valor, caminho) => {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) falhar(caminho, 'esperado um número');
    if (valor < minimo || valor > maximo) falhar(caminho, `fora da faixa ${String(minimo)} a ${String(maximo)}`);
    return valor === 0 ? 0 : valor; // -0 vira 0
  };
}

export function inteiro(minimo: number, maximo: number): Validador<number> {
  const faixa = numero(minimo, maximo);
  return (valor, caminho, ctx) => {
    const n = faixa(valor, caminho, ctx);
    return Number.isInteger(n) ? n : falhar(caminho, 'esperado um número inteiro');
  };
}

export function enumeracao<T extends string | number>(opcoes: readonly T[]): Validador<T> {
  return (valor, caminho) =>
    (opcoes as readonly unknown[]).includes(valor) ? (valor as T) : falhar(caminho, 'valor não permitido');
}

/**
 * Texto livre: UTF-16 bem formado, normalizado em NFC, sem caracteres
 * invisíveis ou de controle e sem espaços nas pontas.
 */
export function texto(maximo: number): Validador<string> {
  const tamanho = `texto deve ter de 1 a ${String(maximo)} caracteres`;
  return (valor, caminho) => {
    if (typeof valor !== 'string') falhar(caminho, 'esperado um texto');
    // Corte barato antes de normalizar (a NFC nunca encolhe um texto a menos de 1/4).
    if (valor.length > maximo * 4) falhar(caminho, tamanho);
    if (RE_MAL_FORMADO.test(valor)) falhar(caminho, 'texto mal formado');
    const nfc = valor.normalize('NFC');
    if (nfc.length === 0 || nfc.length > maximo) falhar(caminho, tamanho);
    const resto = semSequenciasDeEmoji(nfc);
    if (
      RE_INVISIVEIS.test(resto) ||
      RE_IGNORAVEIS.test(resto) ||
      RE_NAO_CARACTERES.test(nfc) ||
      RE_MARCAS_DEMAIS.test(nfc) ||
      nfc.trim() !== nfc
    ) {
      falhar(caminho, 'texto com caracteres inválidos');
    }
    return nfc;
  };
}

/**
 * Texto livre de várias linhas: cada linha segue as regras de `texto` (linhas
 * vazias no meio são aceitas); o total tem de 1 a `maximo` caracteres.
 */
export function textoLongo(maximo: number): Validador<string> {
  const linha = texto(maximo);
  const tamanho = `texto deve ter de 1 a ${String(maximo)} caracteres`;
  return (valor, caminho, ctx) => {
    if (typeof valor !== 'string') falhar(caminho, 'esperado um texto');
    if (valor.length > maximo * 4) falhar(caminho, tamanho);
    const linhas = valor.split('\n').map((l) => (l === '' ? l : linha(l, caminho, ctx)));
    const junto = linhas.join('\n');
    if (junto.length === 0 || junto.length > maximo) falhar(caminho, tamanho);
    if (junto.trim() !== junto) falhar(caminho, 'texto com caracteres inválidos');
    return junto;
  };
}

/** Identificador curto em minúsculas (ex.: tipo de sugestão). */
export const identificador: Validador<string> = (valor, caminho) =>
  typeof valor === 'string' && RE_IDENTIFICADOR.test(valor) ? valor : falhar(caminho, 'identificador inválido');

/**
 * Instante ISO 8601 em UTC com Z, de verdade (sem 30/02, sem 25h), entre 2000 e
 * agora + tolerância. Devolve o formato normalizado de `toISOString()`, para que
 * comparar textos seja o mesmo que comparar instantes.
 */
export const instante: Validador<string> = (valor, caminho, ctx) => {
  const partes = typeof valor === 'string' ? RE_INSTANTE.exec(valor) : null;
  if (partes === null) falhar(caminho, 'data e hora inválidas (use ISO 8601 em UTC)');
  const [ano = 0, mes = 0, dia = 0, hora = 0, minuto = 0, segundo = 0] = partes.slice(1, 7).map(Number);
  const ms = Date.UTC(ano, mes - 1, dia, hora, minuto, segundo, Number(partes[7] ?? 0));
  const d = new Date(ms);
  const confere =
    d.getUTCFullYear() === ano &&
    d.getUTCMonth() + 1 === mes &&
    d.getUTCDate() === dia &&
    d.getUTCHours() === hora &&
    d.getUTCMinutes() === minuto &&
    d.getUTCSeconds() === segundo;
  if (!confere) falhar(caminho, 'data e hora inexistentes');
  if (ms < INSTANTE_MINIMO_MS) falhar(caminho, 'data anterior a 2000');
  if (ms > ctx.limiteFuturoMs) falhar(caminho, 'data no futuro');
  return d.toISOString();
};

/** Data AAAA-MM-DD existente no calendário, entre 2000 e hoje + tolerância. */
export const data: Validador<string> = (valor, caminho, ctx) => {
  const partes = typeof valor === 'string' ? RE_DATA.exec(valor) : null;
  if (partes === null) falhar(caminho, 'data inválida (use AAAA-MM-DD)');
  const [ano = 0, mes = 0, dia = 0] = partes.slice(1).map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() + 1 !== mes || d.getUTCDate() !== dia) {
    falhar(caminho, 'data inexistente');
  }
  const valida = partes[0];
  if (valida < DATA_MINIMA) falhar(caminho, 'data anterior a 2000');
  if (valida > ctx.limiteData) falhar(caminho, 'data no futuro');
  return valida;
};

/** Lista de tamanho limitado, opcionalmente sem repetição. */
export function lista<T>(
  validarItem: Validador<T>,
  { minimo = 0, maximo, unica = false }: { minimo?: number; maximo: number; unica?: boolean },
): Validador<T[]> {
  const validar: Validador<T[]> = (valor, caminho, ctx) => {
    if (!Array.isArray(valor)) falhar(caminho, 'esperada uma lista');
    if (valor.length < minimo || valor.length > maximo) {
      falhar(caminho, `lista deve ter de ${String(minimo)} a ${String(maximo)} itens`);
    }
    const itens = valor.map((item, i) => validarItem(item, `${caminho}[${String(i)}]`, ctx));
    if (unica && new Set(itens).size !== itens.length) falhar(caminho, 'itens repetidos');
    return itens;
  };
  return Object.assign(validar, { maxItens: maximo });
}

// ---------------------------------------------------------------- esquemas

const nota = enumeracao([1, 2, 3, 4, 5] as const);
const grupo = enumeracao(GRUPOS_MUSCULARES);
const musculos = (minimo: number) =>
  lista(enumeracao(MUSCULOS_EXERCICIO), { minimo, maximo: MUSCULOS_EXERCICIO.length, unica: true });

const base: Esquema<RegistroBase> = { id: uuid, atualizado_em: instante, excluido: booleano };

/** Tamanho máximo de nomes (exercício, treino). */
export const MAX_NOME = 80;
/** Tamanho máximo de uma observação (treino ou exercício no treino). */
export const MAX_OBSERVACAO = 1000;
export const MAX_REPS_PLANO = 500;
/** Id fixo do único registro de perfil: dois aparelhos casam o mesmo no "Juntar". */
export const ID_PERFIL = '00000000-0000-8000-8000-400000000001';
/** Músculos que podem estar em Foco pelo perfil. */
export const MAX_ENFASES = 3;
export const MIN_DIAS_PERFIL = 2;
/** Limites do descanso, em segundos (os mesmos dos Ajustes). */
export const DESCANSO_MIN_S = 15;
export const DESCANSO_MAX_S = 600;

const antesDaEnfase: Validador<AntesDaEnfase> = (valor, caminho, ctx) =>
  validarObjeto<AntesDaEnfase>(
    valor,
    { musculo: grupo, nivel: ouNulo(enumeracao(NIVEIS_PRIORIDADE)), meta_semanal: ouNulo(inteiro(0, 60)) },
    caminho,
    ctx,
  );

/** Uma lista curta de objetos: cada item pesa 4 no teto de tokens do arquivo. */
const listaAntesDasEnfases: Validador<AntesDaEnfase[]> = Object.assign(
  lista(antesDaEnfase, { maximo: MAX_ENFASES }),
  { maxItens: MAX_ENFASES * 4 },
);

export const ESQUEMAS: { readonly [T in NomeTabela]: Esquema<Tabelas[T]> } = {
  exercicio: {
    ...base,
    catalogo_id: ouNulo(texto(64)),
    nome: texto(MAX_NOME),
    equipamento: enumeracao(EQUIPAMENTOS),
    estabilidade: enumeracao(ESTABILIDADES),
    incremento_kg: numero(0.25, 50),
    musculos_principais: musculos(1),
    musculos_secundarios: musculos(0),
  },
  musculo_prioridade: {
    ...base,
    musculo: grupo,
    nivel: enumeracao(NIVEIS_PRIORIDADE),
    meta_semanal: inteiro(0, 60),
    mvr: ouNulo(inteiro(0, 60)),
    teto_sessao: inteiro(1, 30),
  },
  treino: {
    ...base,
    nome: texto(MAX_NOME),
    dias_semana: lista(enumeracao([0, 1, 2, 3, 4, 5, 6] as const), { maximo: 7, unica: true }),
    observacao: ouNulo(textoLongo(MAX_OBSERVACAO)),
  },
  treino_exercicio: {
    ...base,
    treino_id: uuid,
    exercicio_id: uuid,
    ordem: inteiro(0, 999),
    series_planejadas: inteiro(0, 20),
    reps_min: ouNulo(inteiro(1, MAX_REPS_PLANO)),
    reps_max: ouNulo(inteiro(1, MAX_REPS_PLANO)),
    descanso_s: ouNulo(inteiro(DESCANSO_MIN_S, DESCANSO_MAX_S)),
    alternativa_id: ouNulo(uuid),
    observacao: ouNulo(textoLongo(MAX_OBSERVACAO)),
  },
  sessao: {
    ...base,
    treino_id: uuid,
    inicio: instante,
    fim: ouNulo(instante),
    sono: ouNulo(nota),
    energia: ouNulo(nota),
    estresse: ouNulo(nota),
    dor_articular: ouNulo(nota),
    reduzir_5: booleano,
    pulou_checkin: booleano,
    so_cansaco: ouNulo(booleano),
  },
  dor_checkin: {
    ...base,
    sessao_id: uuid,
    musculo: grupo,
    nota,
  },
  serie: {
    ...base,
    sessao_id: uuid,
    exercicio_id: uuid,
    tipo: enumeracao(TIPOS_SERIE),
    peso_kg: numero(0, 1000),
    reps: inteiro(0, 500),
    rir: ouNulo(inteiro(0, 10)),
    feita_em: instante,
  },
  peso_corporal: {
    ...base,
    data,
    kg: numero(20, 400),
  },
  medida: {
    ...base,
    data,
    tipo: texto(40),
    valor: numero(0, 1000),
  },
  calibracao_musculo: {
    ...base,
    musculo: grupo,
    meia_vida_h: numero(1, 1000),
    ultimo_ajuste_em: ouNulo(instante),
    sinais_pendentes: lista(enumeracao(SINAIS_CALIBRACAO), { maximo: 10 }),
  },
  sugestao: {
    ...base,
    sessao_id: uuid,
    musculo: ouNulo(grupo),
    tipo: identificador,
    aceita: ouNulo(booleano),
  },
  perfil: {
    ...base,
    nivel: enumeracao(NIVEIS_EXPERIENCIA),
    enfases: lista(grupo, { maximo: MAX_ENFASES, unica: true }),
    dias_semana: lista(enumeracao([0, 1, 2, 3, 4, 5, 6] as const), { minimo: MIN_DIAS_PERFIL, maximo: 7, unica: true }),
    equipamento: enumeracao(PREFERENCIAS_EQUIPAMENTO),
    nivel_plano: enumeracao(NIVEIS_PLANO),
    inicio_nivel: instante,
    adiado_em: ouNulo(instante),
    treinos_do_plano: lista(uuid, { maximo: 7, unica: true }),
    antes_das_enfases: listaAntesDasEnfases,
  },
  config: {
    ...base,
    ultimo_backup_em: ouNulo(instante),
    lembrete_dias: inteiro(1, 365),
    lembrete_atualizado_em: instante,
    versao_esquema: inteiro(1, 1000),
  },
};

// ---------------------------------------------------------------- um registro por músculo

/** Tabelas com no máximo um registro por grupo muscular. */
export type TabelaPorMusculo = 'musculo_prioridade' | 'calibracao_musculo';

const PREFIXO_POR_MUSCULO: Readonly<Record<TabelaPorMusculo, string>> = {
  musculo_prioridade: '1',
  calibracao_musculo: '2',
};

/**
 * Id FIXO do registro de um músculo (UUID versão 8, montado a partir da tabela e
 * do músculo). Dois aparelhos que criam a prioridade do peito geram o mesmo id,
 * então o "Juntar" casa os dois registros e nunca sobram dois ativos.
 */
export function idDoMusculo(tabela: TabelaPorMusculo, musculo: GrupoMuscular): string {
  const ordem = String(GRUPOS_MUSCULARES.indexOf(musculo) + 1).padStart(11, '0');
  return `00000000-0000-8000-8000-${PREFIXO_POR_MUSCULO[tabela]}${ordem}`;
}

export function ehTabelaPorMusculo(tabela: NomeTabela): tabela is TabelaPorMusculo {
  return Object.hasOwn(PREFIXO_POR_MUSCULO, tabela);
}

// ---------------------------------------------------------------- regras entre campos

type Regra<R> = (registro: R, caminho: string) => void;

function idFixoDoMusculo(tabela: TabelaPorMusculo): Regra<{ readonly id: string; readonly musculo: GrupoMuscular }> {
  return (r, caminho) => {
    if (r.id !== idDoMusculo(tabela, r.musculo)) falhar(`${caminho}.id`, 'deve ser o id fixo do músculo');
  };
}

const REGRAS: { readonly [T in NomeTabela]?: Regra<Tabelas[T]> } = {
  exercicio: (r, caminho) => {
    if (r.musculos_secundarios.some((m) => r.musculos_principais.includes(m))) {
      falhar(`${caminho}.musculos_secundarios`, 'músculo repetido entre principais e secundários');
    }
  },
  sessao: (r, caminho) => {
    if (r.fim !== null && r.fim < r.inicio) falhar(`${caminho}.fim`, 'fim antes do início');
  },
  treino_exercicio: (r, caminho) => {
    if ((r.reps_min === null) !== (r.reps_max === null)) {
      falhar(`${caminho}.reps_max`, 'a faixa precisa de mínimo e máximo');
    }
    if (r.reps_min !== null && r.reps_max !== null && r.reps_min > r.reps_max) {
      falhar(`${caminho}.reps_max`, 'máximo menor que o mínimo');
    }
    if (r.alternativa_id === r.exercicio_id) falhar(`${caminho}.alternativa_id`, 'igual ao próprio exercício');
  },
  musculo_prioridade: idFixoDoMusculo('musculo_prioridade'),
  calibracao_musculo: idFixoDoMusculo('calibracao_musculo'),
  perfil: (r, caminho) => {
    if (r.id !== ID_PERFIL) falhar(`${caminho}.id`, 'deve ser o id fixo do perfil');
    const antes = r.antes_das_enfases;
    if (new Set(antes.map((a) => a.musculo)).size !== antes.length) falhar(`${caminho}.antes_das_enfases`, 'itens repetidos');
  },
};

/**
 * Teto de "tokens estruturais" (`{`, `[`, `,`) de um registro: um por campo
 * mais os itens máximos das listas. Usado para limitar o arquivo antes do parse.
 */
export function tokensPorRegistro(tabela: NomeTabela): number {
  const validadores = Object.values<Validador<unknown>>(ESQUEMAS[tabela]);
  return validadores.reduce((soma, v) => soma + (v.maxItens ?? 0), validadores.length);
}

/** Valida um registro de uma tabela e devolve uma cópia limpa. */
export function validarRegistro<T extends NomeTabela>(
  tabela: T,
  valor: unknown,
  caminho: string,
  ctx: Contexto,
): Tabelas[T] {
  const registro = validarObjeto(valor, ESQUEMAS[tabela] as Esquema<Tabelas[T]>, caminho, ctx);
  REGRAS[tabela]?.(registro, caminho);
  return registro;
}

/** Campos de um registro que guardam o id de outro registro. */
type CampoId<R> = { [K in keyof R]: K extends `${string}_id` ? K : never }[keyof R];

/** Referência entre tabelas: `campo` de `tabela` aponta para um id de `alvo`. */
export interface Referencia {
  readonly tabela: NomeTabela;
  readonly campo: string;
  readonly alvo: NomeTabela;
}

function referencia<T extends NomeTabela>(tabela: T, campo: CampoId<Tabelas[T]> & string, alvo: NomeTabela): Referencia {
  return { tabela, campo, alvo };
}

export const REFERENCIAS: readonly Referencia[] = [
  referencia('treino_exercicio', 'treino_id', 'treino'),
  referencia('treino_exercicio', 'exercicio_id', 'exercicio'),
  referencia('treino_exercicio', 'alternativa_id', 'exercicio'),
  referencia('sessao', 'treino_id', 'treino'),
  referencia('dor_checkin', 'sessao_id', 'sessao'),
  referencia('serie', 'sessao_id', 'sessao'),
  referencia('serie', 'exercicio_id', 'exercicio'),
  referencia('sugestao', 'sessao_id', 'sessao'),
];

/** Referência opcional que está vazia (ex.: sem exercício alternativo): não há o que conferir. */
export function semReferencia(registro: object, { campo }: Referencia): boolean {
  return Object.hasOwn(registro, campo) && Reflect.get(registro, campo) === null;
}

/** O id para o qual o registro aponta pela referência ('' se não houver). */
export function idApontado(registro: object, { campo }: Referencia): string {
  const valor: unknown = Object.hasOwn(registro, campo) ? Reflect.get(registro, campo) : undefined;
  return typeof valor === 'string' ? valor : '';
}

// ---------------------------------------------------------------- limites

/**
 * Máximo de registros por tabela, CONTANDO os excluídos (exclusão é lógica).
 * Folga para muitos anos: ex.: 6 treinos por semana com 25 séries são 7.800
 * séries por ano, 10 anos em 80 mil. Vale no repositório (não deixa gravar além)
 * e no backup (não exporta nem importa além); ver também TAMANHO_MAXIMO_BYTES.
 * Limpar excluídos antigos para liberar espaço fica para uma etapa futura.
 */
export const MAX_REGISTROS: Readonly<Record<NomeTabela, number>> = {
  exercicio: 2_000,
  musculo_prioridade: GRUPOS_MUSCULARES.length, // um por grupo muscular (id fixo)
  treino: 200,
  treino_exercicio: 2_000,
  sessao: 8_000,
  dor_checkin: 32_000,
  serie: 80_000,
  peso_corporal: 10_000,
  medida: 10_000,
  calibracao_musculo: GRUPOS_MUSCULARES.length, // um por grupo muscular (id fixo)
  sugestao: 32_000,
  perfil: 1,
  config: 1,
};
