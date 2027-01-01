/**
 * Leitura e validação de um backup. O arquivo é ENTRADA NÃO CONFIÁVEL:
 *
 * 1. tamanho do texto, profundidade do aninhamento e quantidade de tokens
 *    estruturais conferidos antes do parse;
 * 2. JSON.parse protegido (nunca eval/Function);
 * 3. chaves perigosas (`__proto__`, `constructor`, `prototype`) recusadas em
 *    qualquer nível, antes de qualquer outro código tocar nos dados;
 * 4. formato e versão: versão mais nova que o app é recusada com mensagem clara;
 *    versão antiga passa pelas migrações de backup;
 * 5. validação estrita de cada registro (dados/esquema.ts), quantidade por
 *    tabela, ids repetidos e referências entre tabelas.
 *
 * O resultado é montado só com objetos novos e campos conhecidos.
 */
import {
  ErroValidacao,
  ESQUEMAS,
  REFERENCIAS,
  conferirChaves,
  criarContexto,
  ehObjetoSimples,
  idApontado,
  instante,
  semReferencia,
  validarRegistro,
} from '../dados/esquema';
import { CAMPOS_NOVOS_V2 } from '../dados/migracoes';
import { TABELAS, type ConteudoTabelas, type NomeTabela, type RegistroBase } from '../dados/tipos';
import {
  FORMATO_BACKUP,
  ITENS_MAXIMOS_ANINHADOS,
  MAIOR_TABELA,
  MAX_REGISTROS,
  PROFUNDIDADE_MAXIMA,
  TAMANHO_MAXIMO_BYTES,
  TOKENS_MAXIMOS,
  VERSAO_BACKUP,
} from './formato';

export interface BackupValidado {
  /** Versão do formato em que o arquivo foi gravado (antes das migrações). */
  readonly versao_original: number;
  readonly exportado_em: string;
  readonly tabelas: ConteudoTabelas;
}

/** Converte a raiz do backup da versão N para N + 1 (a chave do mapa é N). */
export type MigracaoBackup = (raiz: Readonly<Record<string, unknown>>) => Record<string, unknown>;

/**
 * Acrescenta os campos novos (vazios) a cada registro da tabela. O arquivo ainda não foi
 * validado: o que não for lista de objetos fica como está, para a validação recusar.
 */
function acrescentarCampos(registros: unknown, vazios: Readonly<Record<string, null>>): unknown {
  if (!Array.isArray(registros)) return registros;
  return registros.map((r: unknown) => (ehObjetoSimples(r) ? { ...vazios, ...r } : r));
}

/** Migrações do formato do backup (a chave é a versão de origem). */
export const MIGRACOES_BACKUP: Readonly<Partial<Record<number, MigracaoBackup>>> = {
  // 1 → 2: observações do treino e o plano de cada exercício (faixa, descanso, alternativa).
  1: (raiz) => {
    const tabelas = raiz.tabelas;
    if (!ehObjetoSimples(tabelas)) return { ...raiz };
    return {
      ...raiz,
      tabelas: {
        ...tabelas,
        treino: acrescentarCampos(tabelas.treino, CAMPOS_NOVOS_V2.treino),
        treino_exercicio: acrescentarCampos(tabelas.treino_exercicio, CAMPOS_NOVOS_V2.treino_exercicio),
      },
    };
  },
  // 2 → 3: tabela do perfil. Vazia: o "Juntar" não tem o que escrever por cima do perfil daqui.
  2: (raiz) => {
    const tabelas = raiz.tabelas;
    if (!ehObjetoSimples(tabelas)) return { ...raiz };
    return { ...raiz, tabelas: { perfil: [], ...tabelas } };
  },
};

const CHAVES_PERIGOSAS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const CAMPOS_RAIZ = { formato: true, versao: true, exportado_em: true, tabelas: true } as const;

function invalido(mensagem: string): never {
  throw new ErroValidacao(mensagem);
}

const mb = (bytes: number) => String(Math.round(bytes / (1024 * 1024)));

/** Mensagem de arquivo grande demais (usada também antes de ler o arquivo). */
export const MENSAGEM_TAMANHO = `Arquivo grande demais para ser um backup do Forja (máximo ${mb(TAMANHO_MAXIMO_BYTES)} MB).`;

/** Nível em que ficam as listas de registros: raiz { → tabelas { → [ . */
const NIVEL_DAS_TABELAS = 3;

/**
 * Uma passada pelo texto, sem montar nada, contando só o que está fora de strings:
 * - aninhamento de `{`/`[` (evita estouro de pilha com JSON profundo);
 * - total de tokens estruturais `{`, `[`, `,` (evita milhões de `{}` pequenos);
 * - itens por objeto/lista em cada nível: objeto com mais de 16 campos, ou lista
 *   com mais de 16 itens fora do lugar das tabelas, é recusado (evita um objeto
 *   com milhões de chaves, caro de montar).
 */
export function conferirEstrutura(
  texto: string,
  { profundidade = PROFUNDIDADE_MAXIMA, tokens = TOKENS_MAXIMOS }: { profundidade?: number; tokens?: number } = {},
): void {
  // Por nível aberto: limite de vírgulas (itens − 1) e vírgulas vistas.
  const limites: number[] = [];
  const virgulas: number[] = [];
  let contagem = 0;
  let emTexto = false;
  let escape = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    if (emTexto) {
      if (escape) escape = false;
      else if (c === 0x5c) escape = true; // \
      else if (c === 0x22) emTexto = false; // "
      continue;
    }
    if (c === 0x22) {
      emTexto = true;
      continue;
    }
    const abre = c === 0x7b || c === 0x5b; // { [
    if (!abre && c !== 0x2c && c !== 0x7d && c !== 0x5d) continue;
    if (c === 0x7d || c === 0x5d) {
      // } ]
      limites.pop();
      virgulas.pop();
      continue;
    }
    contagem++;
    if (contagem > tokens) invalido('O arquivo tem itens demais para ser um backup do Forja.');
    if (abre) {
      if (limites.length >= profundidade) {
        invalido('O arquivo tem aninhamento profundo demais para ser um backup do Forja.');
      }
      const ehTabela = c === 0x5b && limites.length + 1 === NIVEL_DAS_TABELAS;
      limites.push((ehTabela ? MAIOR_TABELA : ITENS_MAXIMOS_ANINHADOS) - 1);
      virgulas.push(0);
    } else if (virgulas.length > 0) {
      // ,
      const nivel = virgulas.length - 1;
      const vistas = (virgulas[nivel] ?? 0) + 1;
      virgulas[nivel] = vistas;
      if (vistas > (limites[nivel] ?? 0)) invalido('O arquivo tem um objeto ou lista grande demais para ser um backup do Forja.');
    }
  }
}

/** Percorre toda a árvore (sem recursão) recusando chaves perigosas. */
function conferirChavesPerigosas(raiz: unknown): void {
  const pendentes: unknown[] = [raiz];
  while (pendentes.length > 0) {
    const valor = pendentes.pop();
    if (Array.isArray(valor)) {
      for (const item of valor) pendentes.push(item);
    } else if (typeof valor === 'object' && valor !== null) {
      for (const [chave, filho] of Object.entries(valor)) {
        if (CHAVES_PERIGOSAS.has(chave)) invalido('O arquivo contém uma chave proibida e foi recusado.');
        pendentes.push(filho);
      }
    }
  }
}

/** Aplica as migrações de `versao` até `alvo`, uma versão por vez. */
export function migrarBackup(
  raiz: Readonly<Record<string, unknown>>,
  versao: number,
  alvo: number = VERSAO_BACKUP,
  migracoes: Readonly<Partial<Record<number, MigracaoBackup>>> = MIGRACOES_BACKUP,
): Record<string, unknown> {
  let atual: Record<string, unknown> = { ...raiz };
  for (let v = versao; v < alvo; v++) {
    const migrar = migracoes[v];
    if (migrar === undefined) invalido(`Não há como converter backups do formato ${String(v)}.`);
    atual = { ...migrar(atual), versao: v + 1 };
  }
  return atual;
}

export interface OpcoesAnalise {
  readonly versaoAtual?: number;
  readonly migracoes?: Readonly<Partial<Record<number, MigracaoBackup>>>;
}

/** Do texto do arquivo a um backup validado, pronto para resumir e aplicar. */
export function analisarBackup(
  texto: string,
  agora: Date,
  { versaoAtual = VERSAO_BACKUP, migracoes = MIGRACOES_BACKUP }: OpcoesAnalise = {},
): BackupValidado {
  if (texto.length > TAMANHO_MAXIMO_BYTES) invalido(MENSAGEM_TAMANHO);
  conferirEstrutura(texto);
  let raiz: unknown;
  try {
    raiz = JSON.parse(texto);
  } catch {
    invalido('O arquivo não é um JSON válido.');
  }
  conferirChavesPerigosas(raiz);
  if (!ehObjetoSimples(raiz) || raiz.formato !== FORMATO_BACKUP) invalido('O arquivo não é um backup do Forja.');

  const versao = raiz.versao;
  if (typeof versao !== 'number' || !Number.isInteger(versao) || versao < 1) {
    invalido('Versão do backup inválida.');
  }
  if (versao > versaoAtual) {
    invalido(
      `Este backup foi feito por uma versão mais nova do Forja (formato ${String(versao)}; ` +
        `este app lê até o ${String(versaoAtual)}). Atualize o app e tente de novo.`,
    );
  }
  const atual = migrarBackup(raiz, versao, versaoAtual, migracoes);
  return { versao_original: versao, ...validarConteudo(atual, agora) };
}

function validarConteudo(raiz: Record<string, unknown>, agora: Date): Omit<BackupValidado, 'versao_original'> {
  const ctx = criarContexto(agora);
  conferirChaves(raiz, CAMPOS_RAIZ, 'backup');
  // Folga de relógio aceita na validação, mas o resumo nunca mostra data no futuro.
  const exportado = instante(raiz.exportado_em, 'exportado_em', ctx);
  const agoraIso = agora.toISOString();
  const exportado_em = exportado > agoraIso ? agoraIso : exportado;

  const brutas = raiz.tabelas;
  if (!ehObjetoSimples(brutas)) invalido('tabelas: esperado um objeto');
  conferirChaves(brutas, ESQUEMAS, 'tabelas');

  const tabelas: Partial<Record<NomeTabela, RegistroBase[]>> = {};
  for (const tabela of TABELAS) {
    if (!Object.hasOwn(brutas, tabela)) invalido(`tabelas.${tabela}: tabela ausente`);
    const registros = brutas[tabela];
    if (!Array.isArray(registros)) invalido(`tabelas.${tabela}: esperada uma lista`);
    if (registros.length > MAX_REGISTROS[tabela]) {
      invalido(`tabelas.${tabela}: registros demais (máximo ${String(MAX_REGISTROS[tabela])})`);
    }
    const ids = new Set<string>();
    tabelas[tabela] = registros.map((item, i) => {
      const caminho = `tabelas.${tabela}[${String(i)}]`;
      const registro = validarRegistro(tabela, item, caminho, ctx);
      if (ids.has(registro.id)) invalido(`${caminho}: id repetido`);
      ids.add(registro.id);
      return registro;
    });
  }
  const conteudo = tabelas as ConteudoTabelas;
  conferirReferencias(conteudo);
  return { exportado_em, tabelas: conteudo };
}

/** Toda referência precisa apontar para um registro do próprio backup (excluído ou não). */
function conferirReferencias(tabelas: ConteudoTabelas): void {
  for (const referencia of REFERENCIAS) {
    const { tabela, campo, alvo } = referencia;
    const existentes = new Set(tabelas[alvo].map((r) => r.id));
    tabelas[tabela].forEach((registro, i) => {
      if (!semReferencia(registro, referencia) && !existentes.has(idApontado(registro, referencia))) {
        invalido(`tabelas.${tabela}[${String(i)}].${campo}: aponta para um registro inexistente em ${alvo}`);
      }
    });
  }
}
