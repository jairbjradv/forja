/**
 * Importar backup: ler o arquivo com limite de tamanho e aplicar um backup já
 * validado (validar.ts) de um de dois jeitos, sempre numa transação única
 * sobre todas as tabelas (ou grava tudo, ou nada):
 *
 * - Substituir tudo: apaga o que há no aparelho e carrega o arquivo.
 * - Juntar: registro a registro, por id, vale o `atualizado_em` mais recente.
 *   Empate: exclusão vence; persistindo, vence o registro cuja serialização
 *   JSON (campos em ordem alfabética) é maior. A regra é a mesma nos dois
 *   aparelhos, então juntar A em B ou B em A dá o mesmo resultado.
 *   Prioridade e calibração têm id fixo por músculo, então casam pelo músculo.
 *   Exceção: os treinos vazios da primeira abertura tirados por "Montar meu
 *   treino" continuam tirados (ver `sementeVazia`).
 *
 * Instantes vindos do arquivo nunca ficam no futuro: `atualizado_em`,
 * `lembrete_atualizado_em`, `inicio`, `fim`, `feita_em`, `ultimo_ajuste_em`,
 * `inicio_nivel` e `adiado_em` maiores que agora viram agora (como o corte é o mesmo, fim >= inicio se
 * mantém). Assim um relógio adiantado no outro aparelho não faz as edições dele
 * vencerem as daqui. Registro com o mesmo conteúdo (ignorando `atualizado_em`
 * e os campos que vieram no futuro e foram trocados) não é regravado:
 * reimportar o mesmo arquivo não muda nada.
 *
 * O Juntar confere ANTES de gravar, na mesma transação, se cada tabela caberia
 * no limite (MAX_REGISTROS: existentes + ids novos do arquivo); se não couber,
 * recusa sem gravar nada.
 *
 * Config: o registro local é mantido (id, versão do esquema e data do último
 * backup são deste aparelho). Do arquivo vem só a preferência `lembrete_dias`,
 * que tem data própria (`lembrete_atualizado_em`): no Substituir, sempre; no
 * Juntar, se a do arquivo for mais recente (empate: fica o menor prazo).
 */
import { aguardar, emTransacao, proximoInstante } from '../dados/banco';
import { ErroValidacao, MAX_REGISTROS } from '../dados/esquema';
import { CAMPOS_NOVOS_V2 } from '../dados/migracoes';
import { ErroIntegridade } from '../dados/repositorio';
import {
  TABELAS,
  type Config,
  type NomeTabela,
  type RegistroBase,
  type Sessao,
  type TabelaDados,
  type Tabelas,
  type Treino,
  type TreinoExercicio,
} from '../dados/tipos';
import { exclusaoFraca, sementeIntocada } from '../semente/treinos';
import { TAMANHO_MAXIMO_BYTES } from './formato';
import { nomeDaTabela } from './resumo';
import { MENSAGEM_TAMANHO, type BackupValidado } from './validar';

/** Tabelas de dados (sem a config, que tem regra própria). */
const TABELAS_DADOS = TABELAS.filter((t): t is TabelaDados => t !== 'config');

/** Lê o arquivo como texto, recusando o grande demais ANTES de ler. */
export async function lerArquivo(arquivo: Blob): Promise<string> {
  if (arquivo.size > TAMANHO_MAXIMO_BYTES) throw new ErroValidacao(MENSAGEM_TAMANHO);
  if (arquivo.size === 0) throw new ErroValidacao('O arquivo está vazio.');
  const texto = await arquivo.text();
  if (texto.length > TAMANHO_MAXIMO_BYTES) throw new ErroValidacao(MENSAGEM_TAMANHO);
  return texto;
}

function canonico(registro: RegistroBase): string {
  return JSON.stringify(registro, Object.keys(registro).sort());
}

/**
 * Compara duas versões do mesmo registro: > 0 se `a` vence, < 0 se `b` vence,
 * 0 se são idênticas. Ver a regra de empate no topo do arquivo.
 */
export function compararVersoes(a: RegistroBase, b: RegistroBase): number {
  if (a.atualizado_em !== b.atualizado_em) return a.atualizado_em > b.atualizado_em ? 1 : -1;
  if (a.excluido !== b.excluido) return a.excluido ? 1 : -1;
  const ca = canonico(a);
  const cb = canonico(b);
  if (ca === cb) return 0;
  return ca > cb ? 1 : -1;
}

/** Instantes normalizados (ISO com Z): comparar texto = comparar datas. */
const ateAgora = (instante: string, agora: string): string => (instante > agora ? agora : instante);

/** Campos de instante de cada tabela, além de `atualizado_em`. */
const INSTANTES: { readonly [T in NomeTabela]?: readonly (keyof Tabelas[T] & string)[] } = {
  sessao: ['inicio', 'fim'],
  serie: ['feita_em'],
  calibracao_musculo: ['ultimo_ajuste_em'],
  perfil: ['inicio_nivel', 'adiado_em'],
  config: ['lembrete_atualizado_em', 'ultimo_backup_em'],
};

export interface Limitado<R> {
  readonly registro: R;
  /** Campos que estavam no futuro e viraram "agora". */
  readonly trocados: readonly string[];
}

/**
 * Troca por `agora` os instantes do registro que estão no futuro (o mesmo corte
 * em todos, então fim >= inicio se mantém). Usado ao importar e ao exportar.
 */
export function limitarAoPresente<R extends RegistroBase>(tabela: NomeTabela, registro: R, agora: string): Limitado<R> {
  const ajustes: Record<string, string> = {};
  for (const campo of ['atualizado_em', ...(INSTANTES[tabela] ?? [])]) {
    const valor: unknown = Reflect.get(registro, campo);
    if (typeof valor === 'string' && valor > agora) ajustes[campo] = agora;
  }
  const trocados = Object.keys(ajustes);
  return { registro: trocados.length === 0 ? registro : { ...registro, ...ajustes }, trocados };
}

/**
 * Mesmo conteúdo, ignorando `atualizado_em` e os campos trocados por "agora"
 * (o valor deles no arquivo era inválido; o daqui já foi cortado antes, num
 * "agora" anterior, então os dois nunca bateriam).
 */
function mesmoConteudo(a: RegistroBase, b: RegistroBase, trocados: readonly string[]): boolean {
  const neutro = Object.fromEntries(['atualizado_em', ...trocados].map((campo) => [campo, '']));
  return canonico({ ...a, ...neutro }) === canonico({ ...b, ...neutro });
}

const milhar = new Intl.NumberFormat('pt-BR');

/** Uma tabela que passaria do limite com o Juntar. */
export interface ExcessoDoJuntar {
  readonly tabela: TabelaDados;
  /** Registros que a tabela teria depois do Juntar (inclusive excluídos). */
  readonly total: number;
  readonly maximo: number;
}

/** Tabelas que passariam de MAX_REGISTROS: existentes + ids do arquivo que não existem aqui. */
async function excessosNaTransacao(tx: IDBTransaction, backup: BackupValidado): Promise<ExcessoDoJuntar[]> {
  const excessos: ExcessoDoJuntar[] = [];
  for (const tabela of TABELAS_DADOS) {
    const chaves = new Set(await aguardar(tx.objectStore(tabela).getAllKeys()));
    const novos = backup.tabelas[tabela].filter((r) => !chaves.has(r.id)).length;
    const total = chaves.size + novos;
    if (total > MAX_REGISTROS[tabela]) excessos.push({ tabela, total, maximo: MAX_REGISTROS[tabela] });
  }
  return excessos;
}

export function mensagemDeExcesso(excessos: readonly ExcessoDoJuntar[]): string {
  const detalhes = excessos
    .map((e) => `${nomeDaTabela(e.tabela)} ficaria com ${milhar.format(e.total)} (máximo ${milhar.format(e.maximo)})`)
    .join('; ');
  return `Juntar passaria do limite de registros: ${detalhes}. Os excluídos também contam. Nada foi gravado; use Substituir tudo ou importe um backup menor.`;
}

async function configLocal(tx: IDBTransaction): Promise<Config> {
  const todas = await aguardar(tx.objectStore('config').getAll() as IDBRequest<Config[]>);
  const local = todas.find((c) => !c.excluido);
  if (local === undefined) throw new Error('Configuração do aparelho não encontrada');
  return local;
}

/** Preferência de lembrete do arquivo, com a data limitada ao presente. */
function lembreteDoArquivo(backup: BackupValidado, agora: string): Pick<Config, 'lembrete_dias' | 'lembrete_atualizado_em'> | undefined {
  const config = backup.tabelas.config.find((c) => !c.excluido);
  return config === undefined
    ? undefined
    : { lembrete_dias: config.lembrete_dias, lembrete_atualizado_em: ateAgora(config.lembrete_atualizado_em, agora) };
}

async function gravarLembrete(
  tx: IDBTransaction,
  local: Config,
  lembrete: Pick<Config, 'lembrete_dias' | 'lembrete_atualizado_em'>,
  agora: Date,
): Promise<void> {
  const config: Config = { ...local, ...lembrete, atualizado_em: proximoInstante(local.atualizado_em, agora) };
  await aguardar(tx.objectStore('config').put(config));
}

/** Apaga tudo e carrega o backup. Devolve quantos registros foram gravados. */
export function substituirTudo(db: IDBDatabase, backup: BackupValidado, agora: Date = new Date()): Promise<number> {
  const agoraIso = agora.toISOString();
  return emTransacao(db, TABELAS, 'readwrite', async (tx) => {
    const local = await configLocal(tx);
    let gravados = 0;
    for (const tabela of TABELAS_DADOS) {
      const store = tx.objectStore(tabela);
      store.clear();
      for (const registro of backup.tabelas[tabela]) {
        store.put(limitarAoPresente(tabela, registro, agoraIso).registro);
        gravados++;
      }
    }
    const lembrete = lembreteDoArquivo(backup, agoraIso);
    if (
      lembrete !== undefined &&
      (lembrete.lembrete_dias !== local.lembrete_dias || lembrete.lembrete_atualizado_em !== local.lembrete_atualizado_em)
    ) {
      await gravarLembrete(tx, local, lembrete, agora);
    }
    return gravados;
  });
}

/**
 * O arquivo do formato 1 não conhece o plano nem as observações: os `null` que a migração pôs
 * não podem apagar o que há aqui. Valem os campos locais.
 */
function manterCamposLocais(tabela: TabelaDados, doArquivo: RegistroBase, atual: RegistroBase): RegistroBase {
  if (tabela !== 'treino' && tabela !== 'treino_exercicio') return doArquivo;
  const locais = Object.fromEntries(Object.keys(CAMPOS_NOVOS_V2[tabela]).map((campo) => [campo, Reflect.get(atual, campo)]));
  const junto: RegistroBase = { ...doArquivo, ...locais };
  // Se o arquivo trocou o exercício da linha justamente pelo alternativo daqui, não há alternativa.
  const alternativa: unknown = Reflect.get(junto, 'alternativa_id');
  return alternativa !== undefined && alternativa !== null && alternativa === Reflect.get(junto, 'exercicio_id')
    ? { ...junto, ...{ alternativa_id: null } }
    : junto;
}

/** O treino tem exercícios ou sessões (não excluídos). */
function emUso(
  treinoId: string,
  linhas: readonly { readonly treino_id: string; readonly excluido: boolean }[],
  sessoes: readonly { readonly treino_id: string; readonly excluido: boolean }[],
): boolean {
  return [...linhas, ...sessoes].some((r) => r.treino_id === treinoId && !r.excluido);
}

/**
 * Os treinos vazios da primeira abertura que "Montar meu treino" tirou daqui ou de lá
 * (exclusão fraca) não seguem a regra do mais novo, que os traria de volta:
 * - 'manter': tirado aqui, e o arquivo só tem a versão vazia e intocada dele;
 * - 'excluir': tirado lá, e o daqui está vazio e intocado.
 * null = vale a regra comum.
 */
async function sementeVazia(
  tx: IDBTransaction,
  backup: BackupValidado,
  doArquivo: Treino,
  atual: Treino,
): Promise<'manter' | 'excluir' | null> {
  const manter = exclusaoFraca(atual) && !doArquivo.excluido && sementeIntocada(doArquivo);
  const excluir = exclusaoFraca(doArquivo) && !atual.excluido && sementeIntocada(atual);
  if (!manter && !excluir) return null;
  if (emUso(atual.id, backup.tabelas.treino_exercicio, backup.tabelas.sessao)) return null;
  if (manter) return 'manter';
  const [linhas, sessoes] = await Promise.all([
    aguardar(tx.objectStore('treino_exercicio').getAll() as IDBRequest<TreinoExercicio[]>),
    aguardar(tx.objectStore('sessao').getAll() as IDBRequest<Sessao[]>),
  ]);
  return emUso(atual.id, linhas, sessoes) ? null : 'excluir';
}

/** Junta o backup ao que há no aparelho. Devolve quantos registros foram gravados. */
export function juntar(db: IDBDatabase, backup: BackupValidado, agora: Date = new Date()): Promise<number> {
  const agoraIso = agora.toISOString();
  return emTransacao(db, TABELAS, 'readwrite', async (tx) => {
    const excessos = await excessosNaTransacao(tx, backup);
    if (excessos.length > 0) throw new ErroIntegridade(mensagemDeExcesso(excessos));
    let gravados = 0;
    for (const tabela of TABELAS_DADOS) {
      const store = tx.objectStore(tabela);
      const existentes = await aguardar(store.getAll() as IDBRequest<RegistroBase[]>);
      const porId = new Map(existentes.map((r) => [r.id, r]));
      for (const doArquivo of backup.tabelas[tabela]) {
        const limitado = limitarAoPresente(tabela, doArquivo, agoraIso);
        const { trocados } = limitado;
        const atual = porId.get(limitado.registro.id);
        const registro =
          atual !== undefined && backup.versao_original < 2
            ? manterCamposLocais(tabela, limitado.registro, atual)
            : limitado.registro;
        const semente =
          tabela === 'treino' && atual !== undefined
            ? await sementeVazia(tx, backup, registro as Treino, atual as Treino)
            : null;
        if (semente === 'manter') continue;
        if (
          atual === undefined ||
          semente === 'excluir' ||
          (!mesmoConteudo(registro, atual, trocados) && compararVersoes(registro, atual) > 0)
        ) {
          store.put(registro);
          gravados++;
        }
      }
    }
    const local = await configLocal(tx);
    const lembrete = lembreteDoArquivo(backup, agoraIso);
    if (lembrete !== undefined) {
      const maisNovo =
        lembrete.lembrete_atualizado_em > local.lembrete_atualizado_em ||
        (lembrete.lembrete_atualizado_em === local.lembrete_atualizado_em &&
          lembrete.lembrete_dias < local.lembrete_dias);
      if (maisNovo) await gravarLembrete(tx, local, lembrete, agora);
    }
    return gravados;
  });
}
