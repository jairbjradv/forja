import { describe, expect, it } from 'vitest';
import { MIGRACOES, VERSAO_ESQUEMA, migracoesPendentes, versaoFinal, type Migracao } from './migracoes';

const m = (versao: number): Migracao => ({ versao, descricao: `v${String(versao)}`, aplicar: () => undefined });

describe('registro de migrações', () => {
  it('a versão do esquema é a da última migração', () => {
    expect(VERSAO_ESQUEMA).toBe(MIGRACOES.length);
    expect(versaoFinal([m(1), m(2), m(3)])).toBe(3);
  });

  it('recusa lista vazia, buraco ou ordem trocada', () => {
    expect(() => versaoFinal([])).toThrow('Nenhuma migração');
    expect(() => versaoFinal([m(1), m(3)])).toThrow('esperada a versão 2');
    expect(() => versaoFinal([m(2), m(1)])).toThrow('esperada a versão 1');
  });

  it('pendentes: só as que ficam entre a versão atual e a desejada', () => {
    const todas = [m(1), m(2), m(3), m(4)];
    expect(migracoesPendentes(todas, 0, 4).map((x) => x.versao)).toEqual([1, 2, 3, 4]);
    expect(migracoesPendentes(todas, 2, 4).map((x) => x.versao)).toEqual([3, 4]);
    expect(migracoesPendentes(todas, 4, 4)).toEqual([]);
  });
});
