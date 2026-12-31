import { describe, expect, it } from 'vitest';
import { analisarBackup } from '../backup/validar';
import { substituirTudo } from '../backup/importar';
import { criar, excluir, listarAtivos } from '../dados/repositorio';
import { AGORA, backupBruto, bancoDeTeste } from '../test/dados';
import { TREINOS_SEMENTE, idTreinoSemente, semearTreinos } from './treinos';

describe('semearTreinos', () => {
  it('na primeira abertura cria Upper A, Lower A, Upper B e Lower B nos dias certos', async () => {
    const db = await bancoDeTeste();
    expect(await semearTreinos(db, AGORA)).toBe(true);
    const treinos = await listarAtivos(db, 'treino');
    expect(treinos.map((t) => [t.nome, [...t.dias_semana]]).sort()).toEqual(
      [
        ['Lower A', [2]],
        ['Lower B', [5]],
        ['Upper A', [1]],
        ['Upper B', [4]],
      ].sort(),
    );
    expect(await listarAtivos(db, 'treino_exercicio')).toEqual([]);
    expect(await listarAtivos(db, 'exercicio')).toEqual([]);
    db.close();
  });

  it('é idempotente: abrir de novo, ou duas aberturas juntas, não duplica', async () => {
    const db = await bancoDeTeste();
    const resultados = await Promise.all([semearTreinos(db, AGORA), semearTreinos(db, AGORA), semearTreinos(db, AGORA)]);
    expect(resultados.filter(Boolean)).toHaveLength(1);
    expect(await semearTreinos(db, AGORA)).toBe(false);
    expect(await listarAtivos(db, 'treino')).toHaveLength(TREINOS_SEMENTE.length);
    db.close();
  });

  it('não mexe em quem já tem treinos', async () => {
    const db = await bancoDeTeste();
    await semearTreinos(db, AGORA);
    await excluir(db, 'treino', idTreinoSemente(0), AGORA);
    expect(await semearTreinos(db, AGORA)).toBe(false);
    expect(await listarAtivos(db, 'treino')).toHaveLength(3);
    db.close();
  });

  it('usa ids fixos, para o Juntar de dois aparelhos casar os mesmos treinos', async () => {
    const a = await bancoDeTeste();
    const b = await bancoDeTeste();
    await semearTreinos(a, AGORA);
    await semearTreinos(b, AGORA);
    const ids = async (db: IDBDatabase) => (await listarAtivos(db, 'treino')).map((t) => t.id).sort();
    expect(await ids(a)).toEqual(await ids(b));
    expect(await ids(a)).toEqual([0, 1, 2, 3].map(idTreinoSemente).sort());
    a.close();
    b.close();
  });

  it('não recria os treinos que a pessoa excluiu (todos), nem na abertura seguinte', async () => {
    const db = await bancoDeTeste();
    await semearTreinos(db, AGORA);
    for (let i = 0; i < 4; i++) await excluir(db, 'treino', idTreinoSemente(i), AGORA);
    expect(await semearTreinos(db, AGORA)).toBe(false);
    expect(await listarAtivos(db, 'treino')).toEqual([]);
    db.close();
  });

  it('não recria depois de "Substituir tudo" com um backup sem treinos ativos', async () => {
    const db = await bancoDeTeste();
    await semearTreinos(db, AGORA);
    const bruto = backupBruto();
    const tabelas = bruto.tabelas as Record<string, { excluido?: boolean }[]>;
    tabelas.treino = (tabelas.treino ?? []).map((t) => ({ ...t, excluido: true }));
    await substituirTudo(db, analisarBackup(JSON.stringify(bruto), AGORA));
    expect(await listarAtivos(db, 'treino')).toEqual([]);
    expect(await semearTreinos(db, AGORA)).toBe(false);
    expect(await listarAtivos(db, 'treino')).toEqual([]);
    db.close();
  });

  it('se já havia treinos antes da semente (ex.: importados), não cria e registra o marcador', async () => {
    const db = await bancoDeTeste();
    await criar(db, 'treino', { nome: 'Meu treino', dias_semana: [3], observacao: null }, AGORA);
    expect(await semearTreinos(db, AGORA)).toBe(false);
    await excluir(db, 'treino', (await listarAtivos(db, 'treino'))[0]?.id ?? '', AGORA);
    expect(await semearTreinos(db, AGORA)).toBe(false);
    expect(await listarAtivos(db, 'treino')).toEqual([]);
    db.close();
  });

  it('com treinos excluídos e sem marcador (app de antes da semente única) também não recria', async () => {
    const db = await bancoDeTeste();
    const t = await criar(db, 'treino', { nome: 'Velho', dias_semana: [], observacao: null }, AGORA);
    await excluir(db, 'treino', t.id, AGORA);
    expect(await semearTreinos(db, AGORA)).toBe(false);
    db.close();
  });
});
