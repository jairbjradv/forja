import { describe, expect, it } from 'vitest';
import { criar, excluir } from '../../dados/repositorio';
import { bancoDeTeste } from '../../test/dados';
import { SEGUNDA } from '../../test/ui';
import { DataJaRegistrada, lerMedidas, lerPeso, salvarMedida, salvarPeso } from './dados';

describe('peso corporal', () => {
  it('registra, corrige e devolve em ordem de data, sem os excluídos', async () => {
    const db = await bancoDeTeste(SEGUNDA);
    const b = await salvarPeso(db, { data: '2026-12-10', kg: 81 }, SEGUNDA);
    const a = await salvarPeso(db, { data: '2026-12-01', kg: 83 }, SEGUNDA);
    await salvarPeso(db, { id: b.id, data: '2026-12-11', kg: 80.5 }, SEGUNDA);
    expect((await lerPeso(db)).map((r) => [r.data, r.kg])).toEqual([
      ['2026-12-01', 83],
      ['2026-12-11', 80.5],
    ]);
    await excluir(db, 'peso_corporal', a.id, SEGUNDA);
    expect((await lerPeso(db)).map((r) => r.id)).toEqual([b.id]);
  });

  it('só um peso por data, mas corrigir o próprio registro e reusar data excluída vale', async () => {
    const db = await bancoDeTeste(SEGUNDA);
    const a = await salvarPeso(db, { data: '2026-12-10', kg: 81 }, SEGUNDA);
    const b = await salvarPeso(db, { data: '2026-12-11', kg: 82 }, SEGUNDA);
    await expect(salvarPeso(db, { data: '2026-12-10', kg: 79 }, SEGUNDA)).rejects.toThrow(DataJaRegistrada);
    await expect(salvarPeso(db, { id: b.id, data: '2026-12-10', kg: 82 }, SEGUNDA)).rejects.toThrow(DataJaRegistrada);
    await salvarPeso(db, { id: a.id, data: '2026-12-10', kg: 80 }, SEGUNDA);
    await excluir(db, 'peso_corporal', a.id, SEGUNDA);
    await salvarPeso(db, { data: '2026-12-10', kg: 79 }, SEGUNDA);
    expect((await lerPeso(db)).map((r) => r.kg)).toEqual([79, 82]);
  });
});

describe('registros repetidos vindos do "Juntar"', () => {
  it('dá para corrigir o valor de um deles sem mudar a data', async () => {
    const db = await bancoDeTeste(SEGUNDA);
    const a = await criar(db, 'peso_corporal', { data: '2026-12-10', kg: 81 }, SEGUNDA);
    await criar(db, 'peso_corporal', { data: '2026-12-10', kg: 82 }, SEGUNDA);
    await expect(salvarPeso(db, { id: a.id, data: '2026-12-10', kg: 80 }, SEGUNDA)).resolves.toMatchObject({ kg: 80 });
    const m = await criar(db, 'medida', { data: '2026-12-10', tipo: 'Cintura', valor: 90 }, SEGUNDA);
    await criar(db, 'medida', { data: '2026-12-10', tipo: 'cintura', valor: 91 }, SEGUNDA);
    await expect(
      salvarMedida(db, { id: m.id, data: '2026-12-10', tipo: 'Cintura', valor: 89 }, SEGUNDA),
    ).resolves.toMatchObject({ valor: 89 });
  });
});

describe('medidas', () => {
  it('um registro por tipo e data; o tipo repetido mantém a escrita já usada', async () => {
    const db = await bancoDeTeste(SEGUNDA);
    await salvarMedida(db, { data: '2026-12-10', tipo: 'Braço direito', valor: 34 }, SEGUNDA);
    await salvarMedida(db, { data: '2026-12-10', tipo: 'Cintura', valor: 90 }, SEGUNDA);
    const novo = await salvarMedida(db, { data: '2026-12-11', tipo: 'braco direito', valor: 35 }, SEGUNDA);
    expect(novo.tipo).toBe('Braço direito');
    await expect(salvarMedida(db, { data: '2026-12-10', tipo: 'CINTURA', valor: 91 }, SEGUNDA)).rejects.toThrow(
      DataJaRegistrada,
    );
    expect(await lerMedidas(db)).toHaveLength(3);
  });

  it('a correção aceita o nome como foi digitado', async () => {
    const db = await bancoDeTeste(SEGUNDA);
    await salvarMedida(db, { data: '2026-12-09', tipo: 'braco', valor: 33 }, SEGUNDA);
    const b = await salvarMedida(db, { data: '2026-12-10', tipo: 'braco', valor: 34 }, SEGUNDA);
    const corrigido = await salvarMedida(db, { id: b.id, data: '2026-12-10', tipo: 'Braço', valor: 34 }, SEGUNDA);
    expect(corrigido.tipo).toBe('Braço');
  });
});
