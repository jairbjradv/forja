import { describe, expect, it } from 'vitest';
import { analisarBackup } from '../backup/validar';
import { substituirTudo } from '../backup/importar';
import { AGORA, backupBruto, bancoDeTeste } from '../test/dados';
import { aguardar, concluir } from './banco';
import {
  DESCANSO_PADRAO_S,
  FOLGA_FUTURO_MS,
  STORE_ESTADO_LOCAL,
  gravarDescansoS,
  gravarTimer,
  lerDescansoS,
  lerTimer,
  limparTimer,
} from './estadoLocal';

const TIMER = { iniciado_em_ms: Date.UTC(2026, 11, 12, 12), duracao_ms: 90_000 };

/** Grava direto na store, sem passar pela validação (simula dado corrompido). */
async function gravarCru(db: IDBDatabase, chave: string, valor: unknown): Promise<void> {
  const tx = db.transaction(STORE_ESTADO_LOCAL, 'readwrite');
  const fim = concluir(tx);
  tx.objectStore(STORE_ESTADO_LOCAL).put({ chave, valor });
  await fim;
}

describe('timer de descanso', () => {
  it('sem nada gravado devolve null', async () => {
    const db = await bancoDeTeste();
    expect(await lerTimer(db)).toBeNull();
    db.close();
  });

  it('grava, lê, substitui e limpa', async () => {
    const db = await bancoDeTeste();
    await gravarTimer(db, TIMER);
    expect(await lerTimer(db)).toEqual(TIMER);
    const outro = { iniciado_em_ms: TIMER.iniciado_em_ms + 5000, duracao_ms: 120_000 };
    await gravarTimer(db, outro);
    expect(await lerTimer(db)).toEqual(outro);
    await limparTimer(db);
    expect(await lerTimer(db)).toBeNull();
    db.close();
  });

  it('descarta um timer que começou no futuro (além de 1 min de folga), com relógio injetável', async () => {
    const db = await bancoDeTeste();
    await gravarTimer(db, TIMER);
    expect(await lerTimer(db, TIMER.iniciado_em_ms)).toEqual(TIMER);
    // relógio levemente atrás (até 1 min): ainda vale
    expect(await lerTimer(db, TIMER.iniciado_em_ms - FOLGA_FUTURO_MS)).toEqual(TIMER);
    // relógio muito atrás: o timer "do futuro" é tratado como inexistente
    expect(await lerTimer(db, TIMER.iniciado_em_ms - FOLGA_FUTURO_MS - 1)).toBeNull();
    db.close();
  });

  it('recusa timer inválido ao gravar e não grava nada', async () => {
    const db = await bancoDeTeste();
    await expect(gravarTimer(db, { iniciado_em_ms: Number.NaN, duracao_ms: 1000 })).rejects.toThrow(RangeError);
    await expect(gravarTimer(db, { iniciado_em_ms: TIMER.iniciado_em_ms, duracao_ms: -1 })).rejects.toThrow(RangeError);
    await expect(gravarTimer(db, { iniciado_em_ms: 5, duracao_ms: 1000 })).rejects.toThrow(RangeError);
    expect(await lerTimer(db)).toBeNull();
    db.close();
  });

  it.each([
    ['texto', 'timer'],
    ['lista', [1, 2]],
    ['sem campo', { iniciado_em_ms: TIMER.iniciado_em_ms }],
    ['campo em texto', { iniciado_em_ms: '123', duracao_ms: 1000 }],
    ['início impossível', { iniciado_em_ms: 12, duracao_ms: 1000 }],
    ['início no infinito', { iniciado_em_ms: Infinity, duracao_ms: 1000 }],
    ['duração negativa', { iniciado_em_ms: TIMER.iniciado_em_ms, duracao_ms: -5 }],
    ['duração absurda', { iniciado_em_ms: TIMER.iniciado_em_ms, duracao_ms: 1e12 }],
  ])('leitura de valor corrompido (%s) devolve null em vez de lançar', async (_nome, valor) => {
    const db = await bancoDeTeste();
    await gravarCru(db, 'timer', valor);
    expect(await lerTimer(db)).toBeNull();
    db.close();
  });

  it('descarta campos desconhecidos do que foi lido', async () => {
    const db = await bancoDeTeste();
    await gravarCru(db, 'timer', { ...TIMER, extra: 'x' });
    expect(await lerTimer(db)).toEqual(TIMER);
    db.close();
  });
});

describe('duração do descanso', () => {
  it('padrão 90 s quando nada foi gravado', async () => {
    const db = await bancoDeTeste();
    expect(DESCANSO_PADRAO_S).toBe(90);
    expect(await lerDescansoS(db)).toBe(90);
    db.close();
  });

  it('grava e lê valores de 15 a 600 s', async () => {
    const db = await bancoDeTeste();
    await gravarDescansoS(db, 120);
    expect(await lerDescansoS(db)).toBe(120);
    await gravarDescansoS(db, 15);
    expect(await lerDescansoS(db)).toBe(15);
    await gravarDescansoS(db, 600);
    expect(await lerDescansoS(db)).toBe(600);
    db.close();
  });

  it.each([14, 601, 90.5, Number.NaN, Infinity])('recusa %s ao gravar', async (valor) => {
    const db = await bancoDeTeste();
    await expect(gravarDescansoS(db, valor)).rejects.toThrow(RangeError);
    expect(await lerDescansoS(db)).toBe(90);
    db.close();
  });

  it.each([['texto', '120'], ['fora da faixa', 5000], ['fracionário', 100.5], ['nulo', null]])(
    'valor corrompido (%s) volta ao padrão',
    async (_nome, valor) => {
      const db = await bancoDeTeste();
      await gravarCru(db, 'descanso_s', valor);
      expect(await lerDescansoS(db)).toBe(90);
      db.close();
    },
  );
});

describe('store estado_local', () => {
  it('sobrevive a "Substituir tudo" do backup (é do aparelho, não do backup)', async () => {
    const db = await bancoDeTeste();
    await gravarTimer(db, TIMER);
    await gravarDescansoS(db, 120);
    await substituirTudo(db, analisarBackup(JSON.stringify(backupBruto()), AGORA));
    expect(await lerTimer(db)).toEqual(TIMER);
    expect(await lerDescansoS(db)).toBe(120);
    db.close();
  });

  it('existe, tem chave "chave" e não é uma tabela de backup', async () => {
    const db = await bancoDeTeste();
    const tx = db.transaction(STORE_ESTADO_LOCAL, 'readonly');
    expect(tx.objectStore(STORE_ESTADO_LOCAL).keyPath).toBe('chave');
    expect(await aguardar(tx.objectStore(STORE_ESTADO_LOCAL).count())).toBe(0);
    db.close();
  });
});
