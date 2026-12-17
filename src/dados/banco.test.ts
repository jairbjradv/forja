import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGORA, bancoDeTeste, id } from '../test/dados';
import {
  ErroBanco,
  LEMBRETE_DIAS_PADRAO,
  MENSAGEM_BLOQUEADO,
  NOME_BANCO,
  abrirBanco,
  aguardar,
  comBanco,
  emTransacao,
  esquecerConexao,
  obterBanco,
  proximoInstante,
} from './banco';
import { MIGRACOES, VERSAO_ESQUEMA, type Migracao } from './migracoes';
import { STORE_ESTADO_LOCAL } from './estadoLocal';
import type { Config } from './tipos';
import { TABELAS } from './tipos';

/** Uma migração a mais que as do app (simula a próxima versão do esquema). */
const PROXIMA = VERSAO_ESQUEMA + 1;
const comProxima = (aplicar: Migracao['aplicar'] = () => undefined): Migracao[] => [
  ...MIGRACOES,
  { versao: PROXIMA, descricao: 'teste', aplicar },
];

async function configs(db: IDBDatabase): Promise<Config[]> {
  return emTransacao(db, 'config', 'readonly', (tx) => aguardar(tx.objectStore('config').getAll() as IDBRequest<Config[]>));
}

describe('abrirBanco', () => {
  it('cria uma store por tabela e a config única com a versão do esquema', async () => {
    const db = await bancoDeTeste();
    expect([...db.objectStoreNames].sort()).toEqual([...TABELAS, STORE_ESTADO_LOCAL].sort());
    expect(db.version).toBe(VERSAO_ESQUEMA);
    const [config, ...resto] = await configs(db);
    expect(resto).toHaveLength(0);
    expect(config).toMatchObject({
      excluido: false,
      ultimo_backup_em: null,
      lembrete_dias: LEMBRETE_DIAS_PADRAO,
      versao_esquema: VERSAO_ESQUEMA,
      atualizado_em: AGORA.toISOString(),
    });
    db.close();
  });

  it('reabrir na mesma versão não recria a config', async () => {
    const fabrica = new IDBFactory();
    const db1 = await abrirBanco({ fabrica, agora: () => AGORA });
    const [antes] = await configs(db1);
    db1.close();
    const db2 = await abrirBanco({ fabrica });
    expect(await configs(db2)).toEqual([antes]);
    db2.close();
  });

  it('aplica só as migrações pendentes e atualiza a versão na config', async () => {
    const fabrica = new IDBFactory();
    const db1 = await abrirBanco({ fabrica, agora: () => AGORA });
    const [antes] = await configs(db1);
    db1.close();

    const proxima = vi.fn<Migracao['aplicar']>((db) => {
      db.createObjectStore('extra', { keyPath: 'id' });
    });
    const depois = new Date(AGORA.getTime() + 1000);
    const db2 = await abrirBanco({ fabrica, migracoes: comProxima(proxima), agora: () => depois });
    expect(proxima).toHaveBeenCalledOnce();
    expect(db2.version).toBe(PROXIMA);
    expect(db2.objectStoreNames.contains('extra')).toBe(true);
    const [config] = await configs(db2);
    expect(config).toMatchObject({ id: antes?.id, versao_esquema: PROXIMA, atualizado_em: depois.toISOString() });
    db2.close();
  });

  it('migração 2: banco da versão 1 ganha a store estado_local e mantém os dados', async () => {
    const fabrica = new IDBFactory();
    const v1 = await abrirBanco({ fabrica, migracoes: MIGRACOES.slice(0, 1), agora: () => AGORA });
    expect(v1.version).toBe(1);
    expect(v1.objectStoreNames.contains(STORE_ESTADO_LOCAL)).toBe(false);
    await emTransacao(v1, 'treino', 'readwrite', (tx) => aguardar(tx.objectStore('treino').put({ id: id(1) })));
    const [antes] = await configs(v1);
    v1.close();

    const v2 = await abrirBanco({ fabrica, agora: () => AGORA });
    expect(v2.version).toBe(VERSAO_ESQUEMA);
    expect(v2.objectStoreNames.contains(STORE_ESTADO_LOCAL)).toBe(true);
    expect(v2.transaction(STORE_ESTADO_LOCAL).objectStore(STORE_ESTADO_LOCAL).keyPath).toBe('chave');
    expect(await emTransacao(v2, 'treino', 'readonly', (tx) => aguardar(tx.objectStore('treino').count()))).toBe(1);
    const [config] = await configs(v2);
    expect(config).toMatchObject({ id: antes?.id, versao_esquema: VERSAO_ESQUEMA });
    v2.close();
  });

  it('migração com erro desfaz o upgrade e rejeita com o erro dela', async () => {
    const fabrica = new IDBFactory();
    const quebrada: Migracao[] = [
      {
        versao: 1,
        descricao: 'quebra',
        aplicar() {
          throw new Error('falhou a migração');
        },
      },
    ];
    await expect(abrirBanco({ fabrica, migracoes: quebrada })).rejects.toThrow('falhou a migração');
    const db = await abrirBanco({ fabrica });
    expect(db.objectStoreNames.length).toBe(TABELAS.length + 1);
    db.close();
  });

  it('rejeita versão menor que a gravada (erro do próprio IndexedDB)', async () => {
    const fabrica = new IDBFactory();
    (await abrirBanco({ fabrica, migracoes: comProxima() })).close();
    await expect(abrirBanco({ fabrica })).rejects.toHaveProperty('name', 'VersionError');
  });

  it('rejeita sem IndexedDB no navegador', async () => {
    await expect(abrirBanco({ fabrica: undefined })).rejects.toThrow(ErroBanco);
    await expect(abrirBanco({ fabrica: undefined })).rejects.toThrow('IndexedDB');
  });

  it('outra aba antiga segurando o banco: erro claro e nenhuma conexão sobrando', async () => {
    const fabrica = new IDBFactory();
    // Conexão "de outra aba" sem tratar versionchange: bloqueia o upgrade.
    const antiga = await new Promise<IDBDatabase>((resolve) => {
      const req = fabrica.open(NOME_BANCO, VERSAO_ESQUEMA);
      req.onupgradeneeded = () => {
        for (const t of TABELAS) req.result.createObjectStore(t, { keyPath: 'id' });
        req.result.createObjectStore(STORE_ESTADO_LOCAL, { keyPath: 'chave' });
      };
      req.onsuccess = () => {
        resolve(req.result);
      };
    });
    const migracoes = comProxima();
    const abrindo = abrirBanco({ fabrica, migracoes });
    await expect(abrindo).rejects.toThrow(MENSAGEM_BLOQUEADO);
    // A outra aba fecha: a abertura conclui por baixo e a conexão é fechada.
    antiga.close();
    await new Promise((r) => setTimeout(r, 20));
    const depois = await abrirBanco({ fabrica, migracoes });
    expect(depois.version).toBe(PROXIMA);
    depois.close();
  });

  it('fecha a conexão quando outra aba pede versão nova', async () => {
    const fabrica = new IDBFactory();
    const db = await abrirBanco({ fabrica });
    const fechar = vi.spyOn(db, 'close');
    const nova = await abrirBanco({ fabrica, migracoes: comProxima() });
    expect(fechar).toHaveBeenCalled();
    nova.close();
  });
});

describe('emTransacao', () => {
  it('grava tudo quando o corpo termina bem', async () => {
    const db = await bancoDeTeste();
    const r = await emTransacao(db, 'treino', 'readwrite', async (tx) => {
      await aguardar(tx.objectStore('treino').put({ id: id(1) }));
      return 'ok';
    });
    expect(r).toBe('ok');
    expect(await emTransacao(db, 'treino', 'readonly', (tx) => aguardar(tx.objectStore('treino').count()))).toBe(1);
    db.close();
  });

  it('desfaz tudo quando o corpo lança erro', async () => {
    const db = await bancoDeTeste();
    await expect(
      emTransacao(db, 'treino', 'readwrite', async (tx) => {
        await aguardar(tx.objectStore('treino').put({ id: id(1) }));
        throw new Error('no meio');
      }),
    ).rejects.toThrow('no meio');
    expect(await emTransacao(db, 'treino', 'readonly', (tx) => aguardar(tx.objectStore('treino').count()))).toBe(0);
    db.close();
  });

  it('repassa erro de requisição (chave duplicada) e não grava nada', async () => {
    const db = await bancoDeTeste();
    await expect(
      emTransacao(db, 'treino', 'readwrite', async (tx) => {
        const store = tx.objectStore('treino');
        await aguardar(store.add({ id: id(1) }));
        await aguardar(store.add({ id: id(1) }));
      }),
    ).rejects.toHaveProperty('name', 'ConstraintError');
    expect(await emTransacao(db, 'treino', 'readonly', (tx) => aguardar(tx.objectStore('treino').count()))).toBe(0);
    db.close();
  });
});

describe('proximoInstante', () => {
  it('usa agora, mas nunca volta no tempo', () => {
    expect(proximoInstante('2026-12-01T00:00:00.000Z', AGORA)).toBe(AGORA.toISOString());
    expect(proximoInstante('2026-12-13T00:00:00.000Z', AGORA)).toBe('2026-12-13T00:00:00.001Z');
  });
});

describe('obterBanco e comBanco', () => {
  afterEach(() => {
    esquecerConexao();
    vi.unstubAllGlobals();
  });

  it('conexão derrubada pelo sistema (close): a próxima chamada reabre', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const db = await obterBanco();
    forceCloseDatabase(db as unknown as typeof IDBDatabase); // tipagem da biblioteca está errada
    await new Promise((r) => setTimeout(r, 0));
    const nova = await obterBanco();
    expect(nova).not.toBe(db);
    expect(nova.version).toBe(VERSAO_ESQUEMA);
  });

  it('comBanco reabre e tenta uma vez mais em InvalidStateError', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const primeira = await obterBanco();
    primeira.close(); // fechada sem o app saber (sem evento)
    const usados: IDBDatabase[] = [];
    const n = await comBanco(async (db) => {
      usados.push(db);
      return emTransacao(db, 'treino', 'readonly', (tx) => aguardar(tx.objectStore('treino').count()));
    });
    expect(n).toBe(0);
    expect(usados).toHaveLength(2);
    expect(usados[0]).toBe(primeira);
    expect(usados[1]).not.toBe(primeira);
  });

  it('comBanco também reabre em UnknownError (WebKit: conexão com o servidor perdida)', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const primeira = await obterBanco();
    const fechar = vi.spyOn(primeira, 'close');
    const perdida = Object.assign(new Error('Connection to Indexed Database server lost'), { name: 'UnknownError' });
    const usados: IDBDatabase[] = [];
    const r = await comBanco((db) => {
      usados.push(db);
      return usados.length === 1 ? Promise.reject(perdida) : Promise.resolve('ok');
    });
    expect(r).toBe('ok');
    expect(fechar).toHaveBeenCalledOnce(); // a conexão antiga foi fechada antes de esquecer
    expect(usados[1]).not.toBe(primeira);
  });

  it('comBanco segue mesmo se fechar a conexão antiga falhar', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const primeira = await obterBanco();
    vi.spyOn(primeira, 'close').mockImplementation(() => {
      throw new Error('já fechada');
    });
    const invalido = Object.assign(new Error('fechada'), { name: 'InvalidStateError' });
    let vezes = 0;
    await expect(comBanco(() => (++vezes === 1 ? Promise.reject(invalido) : Promise.resolve(vezes)))).resolves.toBe(2);
  });

  it('comBanco não repete outros erros nem tenta mais de uma vez', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const acao = vi.fn(() => Promise.reject(new Error('outro')));
    await expect(comBanco(acao)).rejects.toThrow('outro');
    expect(acao).toHaveBeenCalledOnce();
    const invalido = Object.assign(new Error('fechada'), { name: 'InvalidStateError' });
    const sempre = vi.fn(() => Promise.reject(invalido));
    await expect(comBanco(sempre)).rejects.toBe(invalido);
    expect(sempre).toHaveBeenCalledTimes(2);
  });

  it('abre uma vez só e reabre depois de uma troca de versão', async () => {
    const fabrica = new IDBFactory();
    vi.stubGlobal('indexedDB', fabrica);
    const db = await obterBanco();
    expect(await obterBanco()).toBe(db);
    expect(db.name).toBe(NOME_BANCO);
    // Outra aba sobe a versão: a conexão é fechada e a próxima chamada reabre.
    (await abrirBanco({ fabrica, migracoes: comProxima() })).close();
    await expect(obterBanco()).rejects.toHaveProperty('name', 'VersionError');
  });

  it('tenta de novo depois de uma falha', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(obterBanco()).rejects.toThrow('IndexedDB');
    vi.stubGlobal('indexedDB', new IDBFactory());
    const db = await obterBanco();
    expect(db.version).toBe(VERSAO_ESQUEMA);
  });
});
