import { describe, expect, it } from 'vitest';
import { escolhaParaReduzir5 } from './energia';
import {
  pesoSugerido,
  reduzirCincoPorCento,
  type EntradaPesoSugerido,
  type SerieParaPeso,
  type SessaoParaPeso,
} from './pesoSugerido';

// ---------------------------------------------------------------------------
// Montagem dos dados de teste
// ---------------------------------------------------------------------------

const SUPINO = 'ex-supino';
const REMADA = 'ex-remada';

/** Dia D de dezembro de 2026, às 10h UTC, mais `min` minutos. */
function quando(dia: number, min = 0): string {
  return new Date(Date.UTC(2026, 11, dia, 10, min)).toISOString();
}

function sessao(id: string, dia: number, reduzir_5 = false, excluido = false): SessaoParaPeso {
  return { id, inicio: quando(dia), reduzir_5, excluido };
}

/**
 * Série válida do supino. O id sai dos próprios argumentos (sem contador
 * compartilhado), então cada teste monta sempre os mesmos dados.
 */
function serie(
  sessao_id: string,
  dia: number,
  min: number,
  peso_kg: number,
  reps: number,
  extra: Partial<SerieParaPeso> = {},
): SerieParaPeso {
  const { id: idPedido, ...resto } = extra;
  const base: Omit<SerieParaPeso, 'id'> = {
    sessao_id,
    exercicio_id: SUPINO,
    tipo: 'valida',
    peso_kg,
    reps,
    feita_em: quando(dia, min),
    excluido: false,
    ...resto,
  };
  const id = idPedido ?? `${base.sessao_id}|${base.exercicio_id}|${base.tipo}|${base.feita_em}|${String(base.peso_kg)}`;
  return { id, ...base };
}

/** Sessão de hoje (dia 20). */
function atual(reduzir_5 = false): SessaoParaPeso {
  return sessao('hoje', 20, reduzir_5);
}

function entrada(
  sessoes: readonly SessaoParaPeso[],
  series: readonly SerieParaPeso[],
  sessao_atual: SessaoParaPeso = atual(),
  incremento_kg = 2.5,
): EntradaPesoSugerido {
  return { exercicio_id: SUPINO, sessao_atual, sessoes, series, incremento_kg };
}

/** Embaralha de forma determinística (inverte e gira): nada de aleatório. */
function embaralhar<T>(lista: readonly T[]): T[] {
  const invertida = [...lista].reverse();
  const meio = Math.floor(invertida.length / 2);
  return [...invertida.slice(meio), ...invertida.slice(0, meio)];
}

/** Congela o objeto e tudo dentro dele (para provar que nada é alterado). */
function congelarFundo<T>(valor: T): T {
  if (typeof valor === 'object' && valor !== null) {
    for (const filho of Object.values(valor)) congelarFundo(filho);
    Object.freeze(valor);
  }
  return valor;
}

// ---------------------------------------------------------------------------
// As regras do ESCOPO 4.1 (a regra 2 está em energia.test.ts)
// ---------------------------------------------------------------------------

describe('ESCOPO 4.1 — peso sugerido na série válida', () => {
  it('regra 1: a referência é a última série válida do exercício (peso e repetições)', () => {
    const sessoes = [sessao('a', 10)];
    const series = [serie('a', 10, 0, 60, 10), serie('a', 10, 5, 62.5, 8)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 62.5, reps: 8 });
  });

  it('regra 3: com Reduzir, as válidas de hoje vêm com −5% arredondado ao incremento; reps iguais', () => {
    const sessoes = [sessao('a', 10)];
    const series = [serie('a', 10, 0, 60, 10)];
    const hoje = sessao('hoje', 20, escolhaParaReduzir5(2, 'reduzir'));
    // 60 × 0,95 = 57 → múltiplo de 2,5 mais próximo = 57,5
    expect(pesoSugerido(entrada(sessoes, series, hoje))).toEqual({ peso_kg: 57.5, reps: 10 });
    // halter, incremento 2 kg: 57 → 56
    expect(pesoSugerido(entrada(sessoes, series, hoje, 2))).toEqual({ peso_kg: 56, reps: 10 });
  });

  it('regra 3: com Reduzir, TODAS as válidas de hoje partem da referência histórica −5% (sem desconto composto, havendo sessão normal no histórico)', () => {
    const hoje = atual(true);
    const sessoes = [sessao('a', 10), hoje];
    const series = [
      serie('a', 10, 0, 60, 10),
      serie('hoje', 20, 5, 55, 9), // a pessoa fez outra carga hoje
      serie('hoje', 20, 9, 50, 12),
    ];
    expect(pesoSugerido(entrada(sessoes, series, hoje))).toEqual({ peso_kg: 57.5, reps: 10 });
    // mesmo subindo a carga no meio do treino, a próxima volta a "referência −5%"
    const subiu = [...series, serie('hoje', 20, 14, 65, 6)];
    expect(pesoSugerido(entrada(sessoes, subiu, hoje))).toEqual({ peso_kg: 57.5, reps: 10 });
  });

  it('regra 4: próximo treino com energia normal usa o treino ANTERIOR ao de energia baixa com Reduzir', () => {
    const sessoes = [sessao('a', 10), sessao('b', 13, true)];
    const series = [serie('a', 10, 0, 60, 10), serie('b', 13, 0, 57.5, 10)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
  });

  it('regra 5: dois treinos seguidos com Reduzir usam o último treino com energia normal', () => {
    const sessoes = [sessao('a', 10), sessao('b', 13, true), sessao('c', 16, true)];
    const series = [serie('a', 10, 0, 60, 10), serie('b', 13, 0, 57.5, 10), serie('c', 16, 0, 55, 10)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
    // e um terceiro Reduzir seguido parte dos 60 (não de 55): o desconto não se acumula
    expect(pesoSugerido(entrada(sessoes, series, atual(true)))).toEqual({ peso_kg: 57.5, reps: 10 });
  });

  it('regra 6: treino com energia baixa e Manter conta como referência normal', () => {
    const manter = sessao('b', 13, escolhaParaReduzir5(1, 'manter'));
    const sessoes = [sessao('a', 10), manter];
    const series = [serie('a', 10, 0, 60, 10), serie('b', 13, 0, 62.5, 9)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 62.5, reps: 9 });
  });
});

// ---------------------------------------------------------------------------
// Demais casos do peso sugerido
// ---------------------------------------------------------------------------

describe('ESCOPO 4.1 — pesoSugerido, demais casos', () => {
  it('sem histórico → null', () => {
    expect(pesoSugerido(entrada([], []))).toBeNull();
    expect(pesoSugerido(entrada([], [], atual(true)))).toBeNull();
  });

  it('aquecimento e preparo nunca viram referência, mesmo feitos depois da válida', () => {
    const sessoes = [sessao('a', 10)];
    const series = [
      serie('a', 10, 0, 60, 10),
      serie('a', 10, 5, 30, 15, { tipo: 'aquecimento' }),
      serie('a', 10, 6, 45, 5, { tipo: 'preparo' }),
    ];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
  });

  it('só aquecimento e preparo no histórico → null', () => {
    const sessoes = [sessao('a', 10)];
    const series = [serie('a', 10, 0, 30, 15, { tipo: 'aquecimento' }), serie('a', 10, 1, 45, 5, { tipo: 'preparo' })];
    expect(pesoSugerido(entrada(sessoes, series))).toBeNull();
  });

  it('série excluída é ignorada', () => {
    const sessoes = [sessao('a', 10)];
    const series = [serie('a', 10, 0, 60, 10), serie('a', 10, 5, 100, 1, { excluido: true })];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
  });

  it('sessão excluída é ignorada junto com as séries dela', () => {
    const sessoes = [sessao('a', 10), sessao('b', 13, false, true)];
    const series = [serie('a', 10, 0, 60, 10), serie('b', 13, 0, 100, 1)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
  });

  it('série de sessão que não está na lista é ignorada', () => {
    const sessoes = [sessao('a', 10)];
    const series = [serie('a', 10, 0, 60, 10), serie('sumiu', 15, 0, 100, 1)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
  });

  it('outro exercicio_id não interfere', () => {
    const sessoes = [sessao('a', 10), sessao('b', 13)];
    const series = [
      serie('a', 10, 0, 60, 10),
      serie('a', 10, 9, 80, 12, { exercicio_id: REMADA }),
      serie('b', 13, 0, 90, 8, { exercicio_id: REMADA }),
    ];
    // a sessão b só tem remada: a referência do supino continua na sessão a
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
    expect(pesoSugerido({ ...entrada(sessoes, series), exercicio_id: REMADA })).toEqual({ peso_kg: 90, reps: 8 });
  });

  it('sessão normal mais recente sem o exercício: vale a anterior que tem', () => {
    const sessoes = [sessao('a', 10), sessao('b', 13), sessao('c', 16, true)];
    const series = [serie('a', 10, 0, 60, 10), serie('c', 16, 0, 57.5, 10)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
  });

  describe('sem sessão normal com o exercício: vale a última válida da sessão Reduzir mais recente (decisão do dono)', () => {
    it('sessão atual normal: usa peso e reps como registrados, sem desfazer o desconto', () => {
      const sessoes = [sessao('b', 13, true)];
      const series = [serie('b', 13, 0, 57.5, 10), serie('b', 13, 5, 57.5, 9)];
      expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 57.5, reps: 9 });
    });

    it('sessão atual Reduzir: o −5% da regra 3 incide sobre a carga já reduzida (57,5 → 55)', () => {
      const sessoes = [sessao('b', 13, true)];
      const series = [serie('b', 13, 0, 57.5, 10)];
      // 57,5 × 0,95 = 54,625 → múltiplo de 2,5 mais próximo = 55
      expect(pesoSugerido(entrada(sessoes, series, atual(true)))).toEqual({ peso_kg: 55, reps: 10 });
    });

    it('sessão normal com o exercício ganha de sessão Reduzir mais recente', () => {
      const sessoes = [sessao('a', 10), sessao('b', 13, true), sessao('c', 16, true)];
      const series = [serie('a', 10, 0, 60, 10), serie('b', 13, 0, 57.5, 10), serie('c', 16, 0, 55, 10)];
      expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
      expect(pesoSugerido(entrada(embaralhar(sessoes), embaralhar(series)))).toEqual({ peso_kg: 60, reps: 10 });
    });

    it('entre várias sessões Reduzir, vale a mais recente com válida do exercício', () => {
      const sessoes = [sessao('b', 13, true), sessao('c', 16, true), sessao('d', 18, true)];
      const series = [
        serie('b', 13, 0, 57.5, 10),
        serie('c', 16, 0, 55, 10),
        serie('d', 18, 0, 90, 8, { exercicio_id: REMADA }), // d não tem supino
      ];
      expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 55, reps: 10 });
      expect(pesoSugerido(entrada([...sessoes].reverse(), [...series].reverse()))).toEqual({ peso_kg: 55, reps: 10 });
    });

    it('nas sessões Reduzir, excluída, aquecimento, preparo e outro exercício são ignorados', () => {
      const sessoes = [sessao('b', 13, true), sessao('c', 16, true, true)];
      const series = [
        serie('b', 13, 0, 57.5, 10),
        serie('b', 13, 2, 100, 1, { excluido: true }),
        serie('b', 13, 3, 30, 15, { tipo: 'aquecimento' }),
        serie('b', 13, 4, 45, 5, { tipo: 'preparo' }),
        serie('b', 13, 5, 80, 12, { exercicio_id: REMADA }),
        serie('c', 16, 0, 100, 1), // sessão Reduzir excluída
      ];
      expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 57.5, reps: 10 });
    });

    it('sessões Reduzir com o mesmo início: desempata pelo maior id, em qualquer ordem de entrada', () => {
      const sessoes = [sessao('b', 13, true), sessao('c', 13, true)];
      const series = [serie('b', 13, 0, 57.5, 10), serie('c', 13, 0, 55, 10)];
      expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 55, reps: 10 });
      expect(pesoSugerido(entrada([...sessoes].reverse(), [...series].reverse()))).toEqual({ peso_kg: 55, reps: 10 });
    });

    it('sessões Reduzir só com aquecimento/preparo → null', () => {
      const sessoes = [sessao('b', 13, true)];
      const series = [serie('b', 13, 0, 30, 15, { tipo: 'aquecimento' })];
      expect(pesoSugerido(entrada(sessoes, series))).toBeNull();
    });
  });

  it('sessões futuras ficam de fora', () => {
    const sessoes = [sessao('a', 10), sessao('futura', 25)];
    const series = [serie('a', 10, 0, 60, 10), serie('futura', 25, 0, 100, 1)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
  });

  it('sessão com o mesmo início da atual fica de fora (não é anterior)', () => {
    const sessoes = [sessao('a', 10), sessao('gemea', 20)];
    const series = [serie('a', 10, 0, 60, 10), serie('gemea', 20, 0, 100, 1)];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
  });

  it('a sessão atual na lista de sessões não vira histórico', () => {
    const hoje = atual(true);
    const sessoes = [sessao('a', 10), hoje];
    const series = [serie('a', 10, 0, 60, 10)];
    expect(pesoSugerido(entrada(sessoes, series, hoje))).toEqual({ peso_kg: 57.5, reps: 10 });
  });

  it('sessão normal com válida já feita hoje: sugere a última válida de hoje', () => {
    const hoje = atual();
    const sessoes = [sessao('a', 10), hoje];
    const series = [
      serie('a', 10, 0, 60, 10),
      serie('hoje', 20, 1, 30, 12, { tipo: 'aquecimento' }),
      serie('hoje', 20, 5, 62.5, 9),
      serie('hoje', 20, 9, 62.5, 8),
    ];
    expect(pesoSugerido(entrada(sessoes, series, hoje))).toEqual({ peso_kg: 62.5, reps: 8 });
  });

  it('sessão normal hoje só com aquecimento ou válida excluída: vale o histórico', () => {
    const hoje = atual();
    const sessoes = [sessao('a', 10), hoje];
    const series = [
      serie('a', 10, 0, 60, 10),
      serie('hoje', 20, 1, 30, 12, { tipo: 'aquecimento' }),
      serie('hoje', 20, 5, 100, 1, { excluido: true }),
    ];
    expect(pesoSugerido(entrada(sessoes, series, hoje))).toEqual({ peso_kg: 60, reps: 10 });
  });

  it('Reduzir hoje sem nenhuma referência histórica, mas com válida hoje → última de hoje, sem desconto', () => {
    const hoje = atual(true);
    const series = [serie('hoje', 20, 5, 55, 9), serie('hoje', 20, 9, 55, 8)];
    expect(pesoSugerido(entrada([hoje], series, hoje))).toEqual({ peso_kg: 55, reps: 8 });
  });

  it('Reduzir hoje sem histórico e sem válida hoje → null', () => {
    const hoje = atual(true);
    const series = [serie('hoje', 20, 1, 30, 12, { tipo: 'aquecimento' })];
    expect(pesoSugerido(entrada([hoje], series, hoje))).toBeNull();
  });

  it('ordem de entrada embaralhada não muda o resultado', () => {
    const sessoes = [sessao('a', 10), sessao('b', 13), sessao('c', 16, true), sessao('d', 18)];
    const series = [
      serie('a', 10, 0, 50, 10),
      serie('b', 13, 0, 55, 10),
      serie('b', 13, 4, 57.5, 9),
      serie('c', 16, 0, 52.5, 10),
      serie('d', 18, 0, 60, 8),
      serie('d', 18, 3, 62.5, 6),
      serie('d', 18, 7, 20, 20, { tipo: 'preparo' }),
    ];
    const esperado = { peso_kg: 62.5, reps: 6 };
    expect(pesoSugerido(entrada(sessoes, series))).toEqual(esperado);
    expect(pesoSugerido(entrada(embaralhar(sessoes), embaralhar(series)))).toEqual(esperado);
    expect(pesoSugerido(entrada([...sessoes].reverse(), [...series].reverse()))).toEqual(esperado);
  });

  it('desempate: mesmo feita_em → vence o maior id (estável, não depende da ordem)', () => {
    const sessoes = [sessao('a', 10)];
    const x = serie('a', 10, 5, 60, 10, { id: 'serie-x' });
    const y = serie('a', 10, 5, 62.5, 8, { id: 'serie-y' });
    expect(pesoSugerido(entrada(sessoes, [x, y]))).toEqual({ peso_kg: 62.5, reps: 8 });
    expect(pesoSugerido(entrada(sessoes, [y, x]))).toEqual({ peso_kg: 62.5, reps: 8 });
  });

  it('desempate: sessões com o mesmo início → vence o maior id', () => {
    const s1 = sessao('sessao-1', 10);
    const s2 = sessao('sessao-2', 10);
    const series = [serie('sessao-1', 10, 30, 60, 10), serie('sessao-2', 10, 0, 62.5, 8)];
    expect(pesoSugerido(entrada([s1, s2], series))).toEqual({ peso_kg: 62.5, reps: 8 });
    expect(pesoSugerido(entrada([s2, s1], [...series].reverse()))).toEqual({ peso_kg: 62.5, reps: 8 });
  });

  it('compara instantes, não texto: horário com offset −03:00 contra Z', () => {
    // 08:00−03:00 = 11:00Z, DEPOIS de 10:00Z, embora "08" < "10" como texto
    const comOffset: SessaoParaPeso = { id: 'a', inicio: '2026-12-10T08:00:00.000-03:00', reduzir_5: false, excluido: false };
    const emZ: SessaoParaPeso = { id: 'b', inicio: '2026-12-10T10:00:00.000Z', reduzir_5: false, excluido: false };
    const sessoes = [comOffset, emZ];
    const series = [
      serie('a', 10, 0, 60, 10, { feita_em: '2026-12-10T08:30:00.000-03:00' }),
      serie('b', 10, 0, 50, 10, { feita_em: '2026-12-10T10:30:00.000Z' }),
    ];
    expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
    // dentro da mesma sessão: 09:00−03:00 (12:00Z) vem depois de 11:00Z
    const mesmaSessao = [
      serie('b', 10, 0, 70, 6, { feita_em: '2026-12-10T09:00:00.000-03:00' }),
      serie('b', 10, 0, 65, 8, { feita_em: '2026-12-10T11:00:00.000Z' }),
    ];
    expect(pesoSugerido(entrada([emZ], mesmaSessao))).toEqual({ peso_kg: 70, reps: 6 });
  });

  it('não altera as entradas (objetos congelados em profundidade)', () => {
    const hoje = atual(true);
    const dados = congelarFundo(
      entrada([sessao('a', 10), sessao('b', 13, true), hoje], [serie('a', 10, 0, 60, 10), serie('b', 13, 0, 57.5, 10)], hoje),
    );
    expect(pesoSugerido(dados)).toEqual({ peso_kg: 57.5, reps: 10 });
    expect(dados.sessoes.map((s) => s.id)).toEqual(['a', 'b', 'hoje']);
  });

  it('peso corporal (0 kg) com Reduzir continua 0', () => {
    const sessoes = [sessao('a', 10)];
    const series = [serie('a', 10, 0, 0, 12)];
    expect(pesoSugerido(entrada(sessoes, series, atual(true)))).toEqual({ peso_kg: 0, reps: 12 });
  });

  it.each([0, -2.5, NaN, Infinity])('recusa incremento_kg = %s', (incremento) => {
    expect(() => pesoSugerido(entrada([], [], atual(), incremento))).toThrow(RangeError);
  });

  it('recusa peso inválido na referência ao reduzir', () => {
    const sessoes = [sessao('a', 10)];
    const series = [serie('a', 10, 0, -5, 10)];
    expect(() => pesoSugerido(entrada(sessoes, series, atual(true)))).toThrow(RangeError);
  });

  describe('datas inválidas lançam RangeError em qualquer ordem de entrada', () => {
    const boa = serie('a', 10, 0, 60, 10);
    const ruim = serie('a', 10, 5, 62.5, 8, { feita_em: 'não é data' });

    it('feita_em inválido numa série válida do exercício', () => {
      const sessoes = [sessao('a', 10)];
      expect(() => pesoSugerido(entrada(sessoes, [boa, ruim]))).toThrow(RangeError);
      expect(() => pesoSugerido(entrada(sessoes, [ruim, boa]))).toThrow(RangeError);
    });

    it('inicio inválido numa sessão não excluída', () => {
      const quebrada: SessaoParaPeso = { id: 'x', inicio: '2026-13-40', reduzir_5: false, excluido: false };
      expect(() => pesoSugerido(entrada([sessao('a', 10), quebrada], [boa]))).toThrow(RangeError);
      expect(() => pesoSugerido(entrada([quebrada, sessao('a', 10)], [boa]))).toThrow(RangeError);
    });

    it('inicio inválido na sessão atual', () => {
      const hoje: SessaoParaPeso = { id: 'hoje', inicio: '', reduzir_5: false, excluido: false };
      expect(() => pesoSugerido(entrada([sessao('a', 10)], [boa], hoje))).toThrow(RangeError);
    });

    it('registros excluídos ou de outro exercício não são validados', () => {
      const sessoes = [sessao('a', 10), { id: 'x', inicio: 'lixo', reduzir_5: false, excluido: true }];
      const series = [
        boa,
        serie('a', 10, 1, 1, 1, { feita_em: 'lixo', excluido: true }),
        serie('a', 10, 2, 1, 1, { feita_em: 'lixo', exercicio_id: REMADA }),
        serie('a', 10, 3, 1, 1, { feita_em: 'lixo', tipo: 'aquecimento' }),
      ];
      expect(pesoSugerido(entrada(sessoes, series))).toEqual({ peso_kg: 60, reps: 10 });
    });
  });
});

// ---------------------------------------------------------------------------
// Reduzir 5%
// ---------------------------------------------------------------------------

describe('ESCOPO 4.1 regra 3 — reduzirCincoPorCento', () => {
  it.each<[number, number, number]>([
    [60, 2.5, 57.5], // 57 → 57,5
    [100, 2.5, 95],
    [50, 2.5, 47.5],
    [25, 2.5, 22.5], // 23,75 = empate entre 22,5 e 25 → para baixo
    [75, 2.5, 70], // 71,25 = empate entre 70 e 72,5 → para baixo
    [20, 2, 18], // halter: 19 = empate entre 18 e 20 → para baixo
    [30, 2, 28], // 28,5 → 28
    [24, 2, 22], // 22,8 → 22
    [60, 1, 57],
    [40, 1.25, 37.5], // 38 → 37,5
    [33, 0.5, 31.5], // 31,35 → 31,5
    [10, 0.1, 9.5], // sem 9,500000001
    [3, 0.1, 2.8], // 2,85 = empate → 2,8 (e não 2,8000000000000003)
    [0, 2.5, 0],
  ])('%s kg, passo %s → %s kg', (peso, incremento, esperado) => {
    expect(reduzirCincoPorCento(peso, incremento)).toBe(esperado);
  });

  it.each<[number, number, number]>([
    [22.5, 2.5, 22.5], // 9 passos: 5% < meio passo → carga mantida
    [25, 2.5, 22.5], // 10 passos: 5% = meio passo, empate para baixo → reduz
    [18, 2, 18], // 9 passos de halter → mantida
    [20, 2, 18], // 10 passos de halter → reduz
    [10, 2.5, 10], // 9,5 volta para 10
  ])('fronteira dos 10 passos: %s kg, passo %s → %s kg', (peso, incremento, esperado) => {
    expect(reduzirCincoPorCento(peso, incremento)).toBe(esperado);
  });

  it.each<[number, number, number]>([
    [4, 2.5, 4], // 3,8 → 5 passaria do peso: fica 4
    [2, 2.5, 2], // 1,9 → 2,5 passaria do peso: fica 2
    [1.4, 2.5, 1.4], // 1,33 → 2,5 passaria do peso: fica 1,4
  ])('peso fora da grade abaixo de 10 passos nunca sobe: %s kg, passo %s → %s', (peso, incremento, esperado) => {
    expect(reduzirCincoPorCento(peso, incremento)).toBe(esperado);
  });

  it.each<[number, number]>([
    [1.3, 2.5], // 1,235 → 0: não zera, fica 1,3
    [1, 2.5],
    [0.5, 2],
  ])('carga positiva nunca vira 0: %s kg, passo %s → o próprio peso', (peso, incremento) => {
    expect(reduzirCincoPorCento(peso, incremento)).toBe(peso);
  });

  it('varredura: resultado entre 0 e o peso, positivo se o peso é positivo, no múltiplo mais próximo de 95%', () => {
    for (const incremento of [0.5, 1, 1.25, 2, 2.5, 5]) {
      for (let decimos = 0; decimos <= 3000; decimos += 5) {
        const peso = decimos / 10;
        const r = reduzirCincoPorCento(peso, incremento);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(peso);
        if (peso > 0) expect(r).toBeGreaterThan(0);
        if (r < peso) {
          const passos = r / incremento;
          expect(Math.abs(passos - Math.round(passos))).toBeLessThan(1e-9);
          expect(Math.abs(r - peso * 0.95)).toBeLessThanOrEqual(incremento / 2 + 1e-9);
        }
        // na grade, a carga só fica igual abaixo de 10 passos
        const naGrade = Math.abs(peso / incremento - Math.round(peso / incremento)) < 1e-9;
        if (naGrade && peso > 0) expect(r === peso).toBe(peso < 10 * incremento - 1e-9);
      }
    }
  });

  it.each([-1, NaN, Infinity, -Infinity])('recusa peso_kg = %s', (peso) => {
    expect(() => reduzirCincoPorCento(peso, 2.5)).toThrow(RangeError);
  });

  it.each([0, -2.5, NaN, Infinity])('recusa incremento_kg = %s', (incremento) => {
    expect(() => reduzirCincoPorCento(60, incremento)).toThrow(RangeError);
  });
});
