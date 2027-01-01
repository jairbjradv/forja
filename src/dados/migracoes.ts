/**
 * Migrações do banco no aparelho (IndexedDB).
 *
 * Cada migração leva o banco da versão `versao - 1` para `versao` e roda dentro
 * do `onupgradeneeded` (transação `versionchange`). A versão do esquema é a da
 * última migração; ela também fica gravada em `config.versao_esquema`.
 *
 * Regra para migrações novas: nunca alterar uma migração já publicada; sempre
 * acrescentar outra no fim. Por isso a migração 1 lista as tabelas por extenso
 * em vez de usar `TABELAS` (que muda quando surgir tabela nova).
 */

export interface Migracao {
  readonly versao: number;
  readonly descricao: string;
  aplicar(db: IDBDatabase, tx: IDBTransaction): void;
}

/**
 * Campos que a versão 3 do banco (formato 2 do backup) acrescentou, todos vazios.
 * Lista por extenso: não muda quando surgirem campos novos.
 */
export const CAMPOS_NOVOS_V2 = {
  treino: { observacao: null },
  treino_exercicio: { reps_min: null, reps_max: null, descanso_s: null, alternativa_id: null, observacao: null },
} as const;

export const MIGRACOES: readonly Migracao[] = [
  {
    versao: 1,
    descricao: 'cria uma store por tabela, com chave id',
    aplicar(db) {
      for (const tabela of [
        'exercicio',
        'musculo_prioridade',
        'treino',
        'treino_exercicio',
        'sessao',
        'dor_checkin',
        'serie',
        'peso_corporal',
        'medida',
        'calibracao_musculo',
        'sugestao',
        'config',
      ]) {
        db.createObjectStore(tabela, { keyPath: 'id' });
      }
    },
  },
  {
    versao: 2,
    descricao: 'cria a store estado_local (timer e preferências do aparelho; fora do backup)',
    aplicar(db) {
      // Fica de fora de `TABELAS`: não vai ao backup nem é apagada ao importar.
      db.createObjectStore('estado_local', { keyPath: 'chave' });
    },
  },
  {
    versao: 3,
    descricao: 'acrescenta observações do treino e o plano de cada exercício (vazios)',
    aplicar(_db, tx) {
      for (const [tabela, vazios] of Object.entries(CAMPOS_NOVOS_V2)) {
        const pedido = tx.objectStore(tabela).openCursor();
        pedido.onsuccess = () => {
          const cursor = pedido.result;
          if (cursor === null) return;
          cursor.update({ ...vazios, ...(cursor.value as object) });
          cursor.continue();
        };
      }
    },
  },
  {
    versao: 4,
    descricao: 'cria a store do perfil (boas-vindas e nível do treino montado)',
    aplicar(db) {
      db.createObjectStore('perfil', { keyPath: 'id' });
    },
  },
];

/** Confere que as migrações vão de 1 a N sem buracos e devolve N. */
export function versaoFinal(migracoes: readonly Migracao[]): number {
  migracoes.forEach((migracao, i) => {
    if (migracao.versao !== i + 1) {
      throw new Error(`Migrações fora de ordem: esperada a versão ${String(i + 1)}`);
    }
  });
  if (migracoes.length === 0) throw new Error('Nenhuma migração registrada');
  return migracoes.length;
}

/** Migrações a aplicar para sair de `de` e chegar em `para`. */
export function migracoesPendentes(migracoes: readonly Migracao[], de: number, para: number): readonly Migracao[] {
  return migracoes.filter((m) => m.versao > de && m.versao <= para);
}

export const VERSAO_ESQUEMA = versaoFinal(MIGRACOES);
