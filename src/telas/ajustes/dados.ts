import { lerDescansoS } from '../../dados/estadoLocal';
import { contarAtivos, lerConfig } from '../../dados/repositorio';

export interface DadosAjustes {
  readonly sessoes: number;
  readonly series: number;
  readonly ultimoBackupEm: string | null;
  readonly lembreteDias: number;
  readonly descansoS: number;
  readonly agora: Date;
}

export async function lerAjustes(db: IDBDatabase, agora: Date): Promise<DadosAjustes> {
  const [contagem, config, descansoS] = await Promise.all([contarAtivos(db), lerConfig(db), lerDescansoS(db)]);
  return {
    sessoes: contagem.sessao,
    series: contagem.serie,
    ultimoBackupEm: config.ultimo_backup_em,
    lembreteDias: config.lembrete_dias,
    descansoS,
    agora,
  };
}
