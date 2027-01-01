// O perfil no banco e no backup: migração 4 e compatibilidade com os formatos 1 e 2.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { abrirBanco } from '../dados/banco';
import { ID_PERFIL } from '../dados/esquema';
import { MIGRACOES, VERSAO_ESQUEMA } from '../dados/migracoes';
import { listarAtivos, obter } from '../dados/repositorio';
import { AGORA, amostra, backupBruto, bancoDeTeste, primeiro } from '../test/dados';
import { juntar } from './importar';
import { analisarBackup } from './validar';

function formato(versao: 1 | 2) {
  const bruto = backupBruto() as { versao: number; tabelas: Record<string, unknown> };
  bruto.versao = versao;
  delete bruto.tabelas.perfil;
  return analisarBackup(JSON.stringify(bruto), AGORA);
}

describe('perfil no banco', () => {
  it('a migração 4 cria a store sem tocar no que havia', async () => {
    const fabrica = new IDBFactory();
    const opcoes = { fabrica, agora: () => AGORA };
    const antigo = await abrirBanco({ ...opcoes, migracoes: MIGRACOES.slice(0, 3) });
    expect([...antigo.objectStoreNames]).not.toContain('perfil');
    await new Promise<void>((resolver) => {
      const tx = antigo.transaction('treino', 'readwrite');
      tx.objectStore('treino').put(primeiro(amostra().treino));
      tx.oncomplete = () => {
        resolver();
      };
    });
    antigo.close();

    const novo = await abrirBanco(opcoes);
    expect(VERSAO_ESQUEMA).toBe(4);
    expect([...novo.objectStoreNames]).toContain('perfil');
    expect(await listarAtivos(novo, 'treino')).toEqual(amostra().treino);
    novo.close();
  });
});

describe('perfil no backup', () => {
  it('o formato atual leva o perfil', () => {
    expect(analisarBackup(JSON.stringify(backupBruto()), AGORA).tabelas.perfil).toEqual(amostra().perfil);
  });

  it.each([1, 2] as const)('backup do formato %s entra sem perfil', (versao) => {
    expect(formato(versao).tabelas.perfil).toEqual([]);
  });

  it('Juntar um backup antigo não apaga o perfil deste aparelho', async () => {
    const db = await bancoDeTeste();
    await juntar(db, analisarBackup(JSON.stringify(backupBruto()), AGORA), AGORA);
    const antes = await obter(db, 'perfil', ID_PERFIL);
    await juntar(db, formato(2), AGORA);
    expect(await obter(db, 'perfil', ID_PERFIL)).toEqual(antes);
  });

  it.each([
    ['outro id', { id: '00000000-0000-4000-8000-000000000099' }],
    ['um dia só', { dias_semana: [1] }],
    ['4 ênfases', { enfases: ['peito', 'costas', 'gluteos', 'biceps'] }],
    ['nível 4', { nivel_plano: 4 }],
  ])('recusa perfil com %s', (_nome, estrago) => {
    const bruto = backupBruto() as { tabelas: { perfil: Record<string, unknown>[] } };
    bruto.tabelas.perfil = [{ ...bruto.tabelas.perfil[0], ...estrago }];
    expect(() => analisarBackup(JSON.stringify(bruto), AGORA)).toThrow();
  });
});
