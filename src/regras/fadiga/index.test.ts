import { describe, expect, it } from 'vitest';
import * as fadiga from './index';

describe('src/regras/fadiga/index', () => {
  it('reexporta a API pública', () => {
    expect(Object.keys(fadiga).sort()).toEqual(
      [
        'MAX_GRUPOS_EM_FOCO', 'METAS', 'RIR_NO_DELOAD', 'SUGESTAO_DELOAD', 'ajusteDoDia', 'alertaDesempenho',
        'aplicarSinal', 'avaliarAlertas', 'avaliarVolume', 'avisarFocoDemais', 'calibracaoInicial', 'dadosParaNivel',
        'deloadEmAndamento', 'e1rm', 'ehPrimeiroTreinoDaSemana', 'meiaVidaDe', 'montarHistorico', 'painelSemanal',
        'pesoDaSerie', 'prioridadeDe', 'quedaNoExercicio', 'recuperacaoDeTodos', 'recuperacaoDoMusculo',
        'resumoNoTreino', 'seriesNoDeload', 'sinalDaSessao', 'situacaoDaMeta',
      ].sort(),
    );
  });
});
