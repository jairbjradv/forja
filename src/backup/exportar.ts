/**
 * Exportar backup, em dois toques:
 *
 * 1. `prepararBackup` lê todas as tabelas (inclusive registros excluídos, para
 *    o "Juntar" propagar exclusões) numa transação só de leitura e gera o
 *    arquivo `gym-backup-AAAA-MM-DD.json`; antes de entregar, passa o texto
 *    gerado pelo próprio importador (analisarBackup): nunca sai um backup que
 *    o app recusaria. Instantes no futuro (relógio que esteve adiantado e foi
 *    corrigido) viram a hora da exportação, como na importação, e a conferência
 *    usa o relógio real;
 * 2. `entregarArquivo` abre o menu de compartilhar (Web Share API) chamado
 *    DIRETO no toque, sem esperar nada antes: o Safari do iPhone só abre o menu
 *    durante a "ativação" do toque, que se perde se o banco for lido antes.
 *    Sem Web Share com arquivos, baixa o arquivo.
 *
 * `registrarBackup` grava `config.ultimo_backup_em` depois da entrega.
 */
import { aguardar, emTransacao } from '../dados/banco';
import { ErroValidacao, dataLocal } from '../dados/esquema';
import { atualizarConfig } from '../dados/repositorio';
import { TABELAS, type ConteudoTabelas, type NomeTabela, type RegistroBase } from '../dados/tipos';
import { FORMATO_BACKUP, TAMANHO_MAXIMO_BYTES, VERSAO_BACKUP, type ArquivoBackup } from './formato';
import { limitarAoPresente } from './importar';
import { analisarBackup } from './validar';

/** Tempo até revogar a URL do download (o navegador precisa começar a baixar antes). */
export const REVOGAR_URL_APOS_MS = 60_000;

export type ResultadoEntrega = 'compartilhado' | 'baixado' | 'cancelado';

/** Nome do arquivo com a data LOCAL do aparelho. */
export function nomeArquivo(agora: Date): string {
  return `gym-backup-${dataLocal(agora)}.json`;
}

export async function montarBackup(db: IDBDatabase, agora: Date): Promise<ArquivoBackup> {
  const tabelas = await emTransacao(db, TABELAS, 'readonly', async (tx) => {
    const lidas: Partial<Record<NomeTabela, RegistroBase[]>> = {};
    for (const tabela of TABELAS) {
      lidas[tabela] = await aguardar(tx.objectStore(tabela).getAll() as IDBRequest<RegistroBase[]>);
    }
    return lidas as ConteudoTabelas;
  });
  return { formato: FORMATO_BACKUP, versao: VERSAO_BACKUP, exportado_em: agora.toISOString(), tabelas };
}

function ehCancelamento(erro: unknown): boolean {
  return typeof erro === 'object' && erro !== null && 'name' in erro && erro.name === 'AbortError';
}

/** Download por URL de blob, revogada depois. */
function baixar(arquivo: File): void {
  const url = URL.createObjectURL(arquivo);
  const link = document.createElement('a');
  link.href = url;
  link.download = arquivo.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOGAR_URL_APOS_MS);
}

const dadosDeCompartilhamento = (arquivo: File): ShareData => ({ files: [arquivo], title: arquivo.name });

/** O navegador abre o menu de compartilhar com este arquivo? */
export function podeCompartilhar(arquivo: File): boolean {
  return 'canShare' in navigator && 'share' in navigator && navigator.canShare(dadosDeCompartilhamento(arquivo));
}

/**
 * Abre o menu de compartilhar com o arquivo. Se a pessoa fechar o menu
 * (AbortError), não é erro: devolve 'cancelado'. Sem Web Share com arquivos,
 * ou se o navegador recusar (ex.: NotAllowedError por ter passado tempo
 * demais desde o toque), cai no download.
 */
export async function entregarArquivo(arquivo: File): Promise<ResultadoEntrega> {
  const dados = dadosDeCompartilhamento(arquivo);
  if (podeCompartilhar(arquivo)) {
    try {
      // Primeira coisa assíncrona da função: o share sai ainda dentro do toque.
      await navigator.share(dados);
      return 'compartilhado';
    } catch (erro) {
      if (ehCancelamento(erro)) return 'cancelado';
    }
  }
  baixar(arquivo);
  return 'baixado';
}

/** Backup pronto para entregar. */
export interface BackupPreparado {
  readonly arquivo: File;
  readonly exportado_em: string;
}

/**
 * O conteúdo do arquivo com os instantes no futuro trocados por `exportado_em`,
 * como a importação faz. Assim um relógio que esteve adiantado (e depois foi
 * corrigido) não gera um backup que um aparelho com o relógio certo recusaria.
 */
function limitarBackupAoPresente(backup: ArquivoBackup): ArquivoBackup {
  const tabelas: Partial<Record<NomeTabela, RegistroBase[]>> = {};
  for (const tabela of TABELAS) {
    tabelas[tabela] = backup.tabelas[tabela].map((r) => limitarAoPresente(tabela, r, backup.exportado_em).registro);
  }
  return { ...backup, tabelas: tabelas as ConteudoTabelas };
}

const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');

/**
 * Monta o arquivo de backup e o confere com o próprio importador. Recusa, com
 * mensagem clara, o que o importador recusaria (registros demais, referência
 * quebrada, arquivo grande demais...).
 */
export async function prepararBackup(db: IDBDatabase, agora: Date = new Date()): Promise<BackupPreparado> {
  const backup = limitarBackupAoPresente(await montarBackup(db, agora));
  const texto = JSON.stringify(backup);
  const arquivo = new File([texto], nomeArquivo(agora), { type: 'application/json' });
  if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
    throw new ErroValidacao(
      `O backup ficou grande demais (${mb(arquivo.size)} MB; máximo ${mb(TAMANHO_MAXIMO_BYTES)} MB).`,
    );
  }
  try {
    analisarBackup(texto, agora);
  } catch (erro) {
    if (!(erro instanceof ErroValidacao)) throw erro;
    throw new ErroValidacao(`O backup gerado não passou na conferência (${erro.message}). Nada foi exportado.`);
  }
  return { arquivo, exportado_em: backup.exportado_em };
}

/** Grava a data do backup entregue (a data em que os dados foram lidos). */
export async function registrarBackup(db: IDBDatabase, exportado_em: string, agora: Date = new Date()): Promise<void> {
  await atualizarConfig(db, { ultimo_backup_em: exportado_em }, agora);
}
