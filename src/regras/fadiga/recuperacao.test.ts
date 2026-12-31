import { describe, expect, it } from 'vitest';
import type { CalibracaoMusculo } from '../../dados/tipos';
import { DIA, HORA, historico, ms, vezes } from './montagem.fixture';
import { MEIA_VIDA_H } from './parametros';
import {
  estadoDaFadiga,
  estimuloFadiga,
  ganhoNovidade,
  horasAtePronto,
  meiaVidaDe,
  nivelDeFadiga,
  recuperacaoDeTodos,
  recuperacaoDoMusculo,
} from './recuperacao';
import { calcularCarga } from './series';

const fadigaDe = (n: number) =>
  calcularCarga(Array.from({ length: n }, () => ({ tipo: 'valida', rir: 1, peso_musculo: 1 })), 6).fadiga;

describe('tempo até Pronto (tabela da seção 3)', () => {
  it.each([
    [4, 38, 24, 19],
    [6, 66, 42, 33],
    [8, 94, 59, 47],
  ])('%i séries úteis → pernas ~%i h, peito/costas ~%i h, braços ~%i h', (n, pernas, tronco, bracos) => {
    const acumulo = estimuloFadiga(fadigaDe(n), 1);
    for (const [meiaVida, esperado] of [[48, pernas], [30, tronco], [24, bracos]] as const) {
      const h = horasAtePronto(acumulo, meiaVida);
      expect(Math.abs(h - esperado)).toBeLessThanOrEqual(0.55);
      expect(nivelDeFadiga(acumulo * 0.5 ** ((h + 0.01) / meiaVida))).toBeLessThan(0.25);
    }
  });
  it('12 séries em pernas → ~130 h', () => {
    expect(Math.round(horasAtePronto(estimuloFadiga(fadigaDe(12), 1), 48))).toBe(130);
  });
  it('já pronto → 0 h', () => {
    expect(horasAtePronto(0, 48)).toBe(0);
    expect(horasAtePronto(0.1, 48)).toBe(0);
  });
});

describe('estados', () => {
  it.each([[0, 'pronto'], [0.2499, 'pronto'], [0.25, 'recuperando'], [0.5, 'recuperando'], [0.5001, 'fatigado']] as const)('%s → %s', (f, e) => {
    expect(estadoDaFadiga(f)).toBe(e);
  });
});

describe('ganho por novidade', () => {
  it('semana igual à média → 1; limites 0,75 e 1,5', () => {
    expect(ganhoNovidade(12, 48)).toBe(1);
    expect(ganhoNovidade(100, 100)).toBe(1.5);
    expect(ganhoNovidade(1, 100)).toBe(0.75);
    expect(ganhoNovidade(14, 48)).toBeCloseTo(18 / 16, 10);
  });
});

describe('meia-vida', () => {
  const calib = (meia_vida_h: number, excluido = false): CalibracaoMusculo => ({
    id: 'c', atualizado_em: '', excluido, musculo: 'peito', meia_vida_h, ultimo_ajuste_em: null, sinais_pendentes: [],
  });
  it('padrão por região', () => {
    expect(MEIA_VIDA_H).toMatchObject({ quadriceps: 48, lombar: 48, peito: 30, costas: 30, biceps: 24, ombros: 24, abdomen: 24 });
  });
  it('usa a calibração, presa entre −30% e +50%', () => {
    expect(meiaVidaDe('peito', [])).toBe(30);
    expect(meiaVidaDe('peito', [calib(33)])).toBe(33);
    expect(meiaVidaDe('peito', [calib(1)])).toBe(21);
    expect(meiaVidaDe('peito', [calib(1000)])).toBe(45);
    expect(meiaVidaDe('peito', [calib(33, true)])).toBe(30);
  });
});

describe('recuperação do músculo a partir do histórico', () => {
  /** 5 semanas de 4 séries na segunda e na quinta: a novidade fica em 1. */
  const regular = Array.from({ length: 5 }, (_, s) => [2, 5].map((d) => ({ inicio: ms(d + 7 * s), series: vezes(4, 'extensora', 50, 10, 1) }))).flat();
  const fim = ms(5 + 28) + 4 * 60_000;

  it('acumula sessões com decaimento pela meia-vida', () => {
    const r = recuperacaoDoMusculo(historico(regular), 'quadriceps', 48, fim);
    // Sessões a cada 3 e 4 dias, cada uma com 0,5; as de novidade alta já decaíram.
    const esperado = 0.5 * (1 + 0.5 ** (72 / 48) + 0.5 ** (168 / 48) + 0.5 ** (240 / 48));
    expect(-Math.log(1 - r.fadiga)).toBeCloseTo(esperado, 1);
    expect(r.estado).toBe('fatigado');
    expect(r.ultima_ms).toBe(fim);
  });
  it('descansar nunca aumenta a fadiga e o tempo previsto leva a Pronto', () => {
    const h = historico(regular);
    const agora = recuperacaoDoMusculo(h, 'quadriceps', 48, fim);
    let anterior = agora.fadiga;
    for (let t = 1; t < 200; t += 7) {
      const { fadiga } = recuperacaoDoMusculo(h, 'quadriceps', 48, fim + t * HORA);
      expect(fadiga).toBeLessThan(anterior);
      anterior = fadiga;
    }
    const pronto = fim + agora.horas_ate_pronto * HORA;
    expect(recuperacaoDoMusculo(h, 'quadriceps', 48, pronto + 60_000).estado).toBe('pronto');
    expect(recuperacaoDoMusculo(h, 'quadriceps', 48, pronto - 60_000).estado).toBe('recuperando');
  });
  it('sem 28 dias de histórico a novidade é 1; sessão futura não conta', () => {
    const h = historico([{ inicio: ms(2), series: vezes(4, 'extensora', 50, 10, 1) }]);
    expect(recuperacaoDoMusculo(h, 'quadriceps', 48, ms(2, 18, 4)).fadiga).toBeCloseTo(1 - Math.exp(-0.5), 10);
    expect(recuperacaoDoMusculo(h, 'quadriceps', 48, ms(1))).toEqual({
      musculo: 'quadriceps', fadiga: 0, estado: 'pronto', horas_ate_pronto: 0, ultima_ms: null,
    });
  });
  it('com 28 dias de histórico a volta de uma pausa cansa mais', () => {
    const volta = (dia: number) => {
      const h = historico([{ inicio: ms(2), series: vezes(1, 'supino', 50, 10, 1) }, { inicio: ms(dia), series: vezes(4, 'extensora', 50, 10, 1) }]);
      return -Math.log(1 - recuperacaoDoMusculo(h, 'quadriceps', 48, ms(dia, 18, 4)).fadiga);
    };
    expect(volta(29)).toBeCloseTo(0.5, 10);
    expect(volta(30)).toBeCloseTo(0.75, 10);
  });
  it('treinar 30 min mais cedo na semana seguinte não dobra a novidade', () => {
    const treinos = [0, 1, 2, 3, 4].map((s) => ({ inicio: ms(2) + s * 7 * DIA - s * 30 * 60_000, series: vezes(4, 'extensora', 50, 10, 1) }));
    const t = ms(30, 16, 4);
    expect(recuperacaoDoMusculo(historico(treinos), 'quadriceps', 48, t).fadiga).toBeCloseTo(1 - Math.exp(-0.5 * (1 + 0.5 ** (168.5 / 48))), 1);
  });
  it('devolve todos os grupos', () => {
    const todos = recuperacaoDeTodos(historico(regular), [], fim);
    expect(todos).toHaveLength(15);
    expect(todos.filter((r) => r.fadiga > 0).map((r) => r.musculo)).toEqual(['quadriceps']);
  });
});
