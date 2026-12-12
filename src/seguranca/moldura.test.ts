import { describe, expect, it } from 'vitest';
import { estaEmMoldura } from './moldura';

describe('estaEmMoldura', () => {
  it('é falso na janela principal', () => {
    expect(estaEmMoldura(window)).toBe(false);
    const janela = {};
    expect(estaEmMoldura({ top: janela, self: janela })).toBe(false);
  });

  it('é verdadeiro dentro de um iframe (top diferente de self)', () => {
    expect(estaEmMoldura({ top: {}, self: {} })).toBe(true);
  });

  it('trata top nulo (janela desanexada) como moldura', () => {
    expect(estaEmMoldura({ top: null, self: {} })).toBe(true);
  });
});
