import { TABELAS, type NomeTabela, type TabelaDados } from '../dados/tipos';
import type { BackupValidado } from './validar';

/** Nome de cada tabela de dados para a pessoa, na ordem do resumo (a config não aparece). */
export const ROTULOS: readonly (readonly [TabelaDados, string])[] = [
  ['exercicio', 'Exercícios'],
  ['treino', 'Treinos'],
  ['treino_exercicio', 'Exercícios nos treinos'],
  ['sessao', 'Sessões'],
  ['serie', 'Séries'],
  ['dor_checkin', 'Check-ins de dor'],
  ['peso_corporal', 'Registros de peso'],
  ['medida', 'Medidas'],
  ['musculo_prioridade', 'Prioridades de músculo'],
  ['calibracao_musculo', 'Calibrações'],
  ['sugestao', 'Sugestões'],
  ['perfil', 'Perfil'],
];

const NOMES: ReadonlyMap<string, string> = new Map(ROTULOS);

/** Nome da tabela para a pessoa (o nome interno, se não houver rótulo). */
export function nomeDaTabela(tabela: NomeTabela): string {
  return NOMES.get(tabela) ?? tabela;
}

/** O que a pessoa vê antes de aplicar um backup. */
export interface ResumoBackup {
  readonly exportado_em: string;
  /** Registros não excluídos, por tabela. */
  readonly ativos: Readonly<Record<NomeTabela, number>>;
  /** Início da sessão mais recente (não excluída), ou null. */
  readonly ultimo_treino: string | null;
}

export function resumirBackup(backup: BackupValidado): ResumoBackup {
  const ativos = {} as Record<NomeTabela, number>;
  for (const tabela of TABELAS) {
    ativos[tabela] = backup.tabelas[tabela].filter((r) => !r.excluido).length;
  }
  let ultimo: string | null = null;
  for (const sessao of backup.tabelas.sessao) {
    // Instantes já normalizados pela validação: comparar texto = comparar datas.
    if (!sessao.excluido && (ultimo === null || sessao.inicio > ultimo)) ultimo = sessao.inicio;
  }
  return { exportado_em: backup.exportado_em, ativos, ultimo_treino: ultimo };
}
