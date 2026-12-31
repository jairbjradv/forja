import { describe, expect, it } from 'vitest';
import * as regras from './index';

describe('src/regras/index', () => {
  it('reexporta a API pública das regras de treino', () => {
    expect(Object.keys(regras).sort()).toEqual(
      [
        'ACRESCIMO_PADRAO_S',
        'TEXTO_MANTER',
        'TEXTO_REDUZIR',
        'adicionarTempo',
        'deveOferecerReducao',
        'deveSubirCarga',
        'escolhaParaReduzir5',
        'fimEmMs',
        'iniciarTimer',
        'pesoSugerido',
        'reduzirCincoPorCento',
        'restanteMs',
        'restanteSegundos',
        'sugerirEnergia',
        'terminou',
      ].sort(),
    );
  });
});
