import { describe, expect, it } from 'vitest';
import type { Nota } from '../dados/tipos';
import { TEXTO_MANTER, TEXTO_REDUZIR, deveOferecerReducao, escolhaParaReduzir5 } from './energia';

describe('ESCOPO 4.1 regra 2: textos dos botões do check-in de energia', () => {
  it('são "Reduzir 5%" e "Manter"', () => {
    expect(TEXTO_REDUZIR).toBe('Reduzir 5%');
    expect(TEXTO_MANTER).toBe('Manter');
  });
});

describe('ESCOPO 4.1 regra 2: energia 1 ou 2 pergunta "Reduzir 5% ou Manter" (deveOferecerReducao)', () => {
  it.each<[Nota | null, boolean]>([
    [1, true],
    [2, true],
    [3, false],
    [4, false],
    [5, false],
    [null, false], // pulou o check-in ou não respondeu energia
  ])('energia %s → %s', (energia, esperado) => {
    expect(deveOferecerReducao(energia)).toBe(esperado);
  });
});

describe('ESCOPO 4.1 regras 3 e 6: escolhaParaReduzir5 (valor de Sessao.reduzir_5)', () => {
  it.each<[Nota | null, 'reduzir' | 'manter', boolean]>([
    [1, 'reduzir', true],
    [2, 'reduzir', true],
    [1, 'manter', false], // energia baixa + Manter conta como normal (regra 6)
    [2, 'manter', false],
    [3, 'reduzir', false], // energia normal: a pergunta nem aparece, nunca reduz
    [4, 'reduzir', false],
    [5, 'reduzir', false],
    [3, 'manter', false],
    [null, 'reduzir', false], // pulou o check-in
    [null, 'manter', false],
  ])('energia %s + %s → reduzir_5 = %s', (energia, escolha, esperado) => {
    expect(escolhaParaReduzir5(energia, escolha)).toBe(esperado);
  });
});
