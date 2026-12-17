import { describe, expect, it } from 'vitest';
import {
  ACRESCIMO_PADRAO_S,
  adicionarTempo,
  fimEmMs,
  iniciarTimer,
  restanteMs,
  restanteSegundos,
  terminou,
  type TimerDescanso,
} from './timer';

/** Instante fixo qualquer (epoch ms); os testes nunca leem o relógio de verdade. */
const T0 = 1_797_000_000_000;
const S = 1000;
const MIN = 60 * S;

describe('ESCOPO 4.2 — iniciarTimer', () => {
  it('guarda início e duração em ms, como JSON puro', () => {
    const timer = iniciarTimer(T0, 90);
    expect(timer).toEqual({ iniciado_em_ms: T0, duracao_ms: 90 * S });
    const restaurado = JSON.parse(JSON.stringify(timer)) as TimerDescanso;
    expect(restaurado).toEqual(timer);
    expect(restanteMs(restaurado, T0 + 10 * S)).toBe(80 * S);
  });

  it('aceita duração 0: já começa terminado', () => {
    const timer = iniciarTimer(T0, 0);
    expect(restanteMs(timer, T0)).toBe(0);
    expect(restanteSegundos(timer, T0)).toBe(0);
    expect(terminou(timer, T0)).toBe(true);
  });

  it('arredonda duração fracionária para ms inteiros', () => {
    expect(iniciarTimer(T0, 1.0004).duracao_ms).toBe(1000);
  });

  it.each([NaN, Infinity, -Infinity])('recusa agora_ms = %s', (agora) => {
    expect(() => iniciarTimer(agora, 60)).toThrow(RangeError);
  });

  it.each([-1, NaN, Infinity])('recusa duracao_s = %s', (duracao) => {
    expect(() => iniciarTimer(T0, duracao)).toThrow(RangeError);
  });
});

describe('ESCOPO 4.2 — restanteMs / restanteSegundos / terminou / fimEmMs (pelo horário de início)', () => {
  const timer = iniciarTimer(T0, 90);

  it('fim = início + duração', () => {
    expect(fimEmMs(timer)).toBe(T0 + 90 * S);
  });

  it.each<[number, number, number, boolean]>([
    [0, 90_000, 90, false],
    [1, 89_999, 90, false], // arredonda para cima: 89,999 s → 90
    [999, 89_001, 90, false],
    [1000, 89_000, 89, false],
    [89_001, 999, 1, false],
    [89_999, 1, 1, false],
    [90_000, 0, 0, true],
    [90_001, 0, 0, true], // nunca negativo
  ])('decorridos %i ms → restam %i ms (%i s), terminou = %s', (decorrido, ms, s, fim) => {
    expect(restanteMs(timer, T0 + decorrido)).toBe(ms);
    expect(restanteSegundos(timer, T0 + decorrido)).toBe(s);
    expect(terminou(timer, T0 + decorrido)).toBe(fim);
  });

  it('app em segundo plano: salto de minutos entre duas leituras dá o valor certo', () => {
    const longo = iniciarTimer(T0, 5 * 60);
    expect(restanteSegundos(longo, T0 + 2 * S)).toBe(298);
    // nenhuma leitura entre T0+2s e T0+3min: o resultado só depende do horário
    expect(restanteSegundos(longo, T0 + 3 * MIN)).toBe(120);
    expect(restanteSegundos(longo, T0 + 10 * MIN)).toBe(0);
    expect(terminou(longo, T0 + 10 * MIN)).toBe(true);
  });

  it('tela bloqueada: ler de novo depois de desbloquear não depende de quantas leituras houve', () => {
    const lido = [0, 1, 2, 3].map((s) => restanteSegundos(timer, T0 + s * S));
    expect(lido).toEqual([90, 89, 88, 87]);
    // a mesma leitura feita uma vez só, sem as anteriores, dá o mesmo valor
    expect(restanteSegundos(timer, T0 + 3 * S)).toBe(87);
    expect(restanteSegundos(timer, T0 + 75 * S)).toBe(15);
  });

  it('relógio que volta para trás: não passa da duração inteira e não fica negativo', () => {
    expect(restanteMs(timer, T0 - 1)).toBe(90 * S);
    expect(restanteMs(timer, T0 - 60 * MIN)).toBe(90 * S);
    expect(restanteSegundos(timer, T0 - 60 * MIN)).toBe(90);
    expect(terminou(timer, T0 - 60 * MIN)).toBe(false);
  });

  it.each([NaN, Infinity])('recusa agora_ms = %s', (agora) => {
    expect(() => restanteMs(timer, agora)).toThrow(RangeError);
    expect(() => restanteSegundos(timer, agora)).toThrow(RangeError);
    expect(() => terminou(timer, agora)).toThrow(RangeError);
  });

  it.each<[string, TimerDescanso]>([
    ['início NaN', { iniciado_em_ms: NaN, duracao_ms: 1000 }],
    ['início infinito', { iniciado_em_ms: Infinity, duracao_ms: 1000 }],
    ['duração negativa', { iniciado_em_ms: T0, duracao_ms: -1 }],
    ['duração NaN', { iniciado_em_ms: T0, duracao_ms: NaN }],
  ])('recusa timer restaurado inválido (%s)', (_nome, invalido) => {
    expect(() => restanteMs(invalido, T0)).toThrow(RangeError);
    expect(() => fimEmMs(invalido)).toThrow(RangeError);
  });
});

describe('ESCOPO 4.2 — adicionarTempo (botão +30 s)', () => {
  it('o acréscimo padrão é 30 s', () => {
    expect(ACRESCIMO_PADRAO_S).toBe(30);
    const timer = adicionarTempo(iniciarTimer(T0, 60), T0 + 10 * S);
    expect(timer).toEqual({ iniciado_em_ms: T0, duracao_ms: 90 * S });
  });

  it('soma 30 s ao fim, mantendo o início', () => {
    const timer = iniciarTimer(T0, 60);
    const mais = adicionarTempo(timer, T0 + 20 * S, 30);
    expect(fimEmMs(mais)).toBe(fimEmMs(timer) + 30 * S);
    expect(restanteSegundos(mais, T0 + 20 * S)).toBe(70);
  });

  it('+30 s várias vezes acumula', () => {
    let timer = iniciarTimer(T0, 60);
    timer = adicionarTempo(timer, T0 + 5 * S);
    timer = adicionarTempo(timer, T0 + 6 * S);
    timer = adicionarTempo(timer, T0 + 7 * S);
    expect(timer.duracao_ms).toBe(150 * S);
    expect(restanteSegundos(timer, T0 + 7 * S)).toBe(143);
  });

  it('não altera o timer recebido', () => {
    const timer = iniciarTimer(T0, 60);
    adicionarTempo(timer, T0);
    expect(timer).toEqual({ iniciado_em_ms: T0, duracao_ms: 60 * S });
  });

  it('timer já terminado recomeça: novo fim = agora + 30 s', () => {
    const timer = iniciarTimer(T0, 60);
    const agora = T0 + 5 * MIN;
    const mais = adicionarTempo(timer, agora);
    expect(mais).toEqual({ iniciado_em_ms: agora, duracao_ms: 30 * S });
    expect(fimEmMs(mais)).toBe(agora + 30 * S);
    expect(restanteSegundos(mais, agora)).toBe(30);
  });

  it('no instante exato do fim também recomeça', () => {
    const timer = iniciarTimer(T0, 60);
    expect(adicionarTempo(timer, T0 + 60 * S)).toEqual({ iniciado_em_ms: T0 + 60 * S, duracao_ms: 30 * S });
  });

  it('duração 0 + 30 s vira um descanso de 30 s a partir de agora', () => {
    const mais = adicionarTempo(iniciarTimer(T0, 0), T0);
    expect(restanteSegundos(mais, T0)).toBe(30);
  });

  it('relógio para trás: o timer não terminou, então só soma ao fim', () => {
    const timer = iniciarTimer(T0, 60);
    const mais = adicionarTempo(timer, T0 - MIN);
    expect(mais).toEqual({ iniciado_em_ms: T0, duracao_ms: 90 * S });
  });

  it.each([0, -30, NaN, Infinity])('recusa segundos = %s', (segundos) => {
    expect(() => adicionarTempo(iniciarTimer(T0, 60), T0, segundos)).toThrow(RangeError);
  });

  it('recusa agora_ms inválido', () => {
    expect(() => adicionarTempo(iniciarTimer(T0, 60), NaN)).toThrow(RangeError);
  });
});
