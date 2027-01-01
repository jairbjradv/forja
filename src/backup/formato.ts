/**
 * Formato do arquivo de backup e limites do importador.
 *
 * O arquivo é um JSON:
 *   { "formato": "forja-backup", "versao": 1, "exportado_em": "...Z",
 *     "tabelas": { "exercicio": [...], ..., "config": [...] } }
 *
 * `versao` é a versão do FORMATO do backup (independente da versão do banco).
 * Ao mudar o formato, aumente VERSAO_BACKUP e registre em MIGRACOES_BACKUP
 * (validar.ts) como converter a versão anterior: backups antigos continuam
 * sendo lidos.
 */
import { MAX_REGISTROS, tokensPorRegistro } from '../dados/esquema';
import { TABELAS, type ConteudoTabelas } from '../dados/tipos';

export const FORMATO_BACKUP = 'forja-backup';
export const VERSAO_BACKUP = 3;

export interface ArquivoBackup {
  readonly formato: typeof FORMATO_BACKUP;
  readonly versao: number;
  readonly exportado_em: string;
  readonly tabelas: ConteudoTabelas;
}

/** Os limites por tabela são do banco (dados/esquema.ts); o backup usa os mesmos. */
export { MAX_REGISTROS };

/**
 * Arquivo maior que isto é recusado antes de ser lido (48 MiB). Cabe todas as
 * tabelas cheias com registros de tamanho típico (há teste disso).
 */
export const TAMANHO_MAXIMO_BYTES = 48 * 1024 * 1024;

/** Itens máximos de uma lista dentro de um registro e campos máximos de um objeto. */
export const ITENS_MAXIMOS_ANINHADOS = 16;

/** Maior tabela: tamanho máximo de uma lista de registros (nível 3 do arquivo). */
export const MAIOR_TABELA = Math.max(...Object.values(MAX_REGISTROS));

/**
 * Aninhamento máximo de objetos/listas. O formato usa 6 níveis
 * (raiz → tabelas → lista → perfil → lista de ênfases → item); a folga cobre
 * formatos antigos. Conferido no texto, antes do JSON.parse.
 */
export const PROFUNDIDADE_MAXIMA = 8;

/**
 * Teto de tokens estruturais (`{`, `[`, `,` fora de strings) de um backup
 * válido: o máximo de registros de cada tabela vezes o teto por registro, mais
 * folga para a raiz. Conferido no texto, antes do JSON.parse: impede que um
 * arquivo de poucos MB vire milhões de objetos na memória.
 */
export const TOKENS_MAXIMOS =
  64 + TABELAS.reduce((soma, tabela) => soma + MAX_REGISTROS[tabela] * (tokensPorRegistro(tabela) + 1), 0);
