import { describe, expect, it } from 'vitest';
import { GRUPOS_MUSCULARES, type AntesDaEnfase, type GrupoMuscular, type NivelPrioridade } from '../../dados/tipos';
import { METAS, prioridadeDe, type DadosPrioridade } from '../fadiga';
import { aplicarEnfases, prioridadePadrao, prioridadesDoPlano } from './prioridades';

const gravada = (musculo: GrupoMuscular, nivel: NivelPrioridade, meta_semanal = METAS[nivel].minimo): DadosPrioridade => ({
  musculo,
  nivel,
  meta_semanal,
  mvr: 14,
  teto_sessao: 5,
});

const de = (lista: readonly DadosPrioridade[], musculo: GrupoMuscular) => lista.find((p) => p.musculo === musculo);

describe('prioridadePadrao', () => {
  it('é a de regras/fadiga nos principais e Manutenção nos complementares', () => {
    expect(prioridadePadrao('peito')).toEqual(prioridadeDe('peito', []));
    expect(prioridadePadrao('panturrilha')).toMatchObject({ nivel: 'manutencao', meta_semanal: METAS.manutencao.minimo });
  });
});

describe('prioridadesDoPlano', () => {
  it('vale a gravada, com a ênfase em Foco por cima e sem perder MVR e teto', () => {
    const mapa = prioridadesDoPlano(['costas'], [gravada('costas', 'manutencao'), gravada('peito', 'foco')]);
    expect(mapa.get('costas')).toMatchObject({ nivel: 'foco', meta_semanal: METAS.foco.minimo, mvr: 14, teto_sessao: 5 });
    expect(mapa.get('peito')).toEqual(gravada('peito', 'foco'));
    expect(mapa.size).toBe(GRUPOS_MUSCULARES.length);
  });

  it('registro excluído não conta', () => {
    const mapa = prioridadesDoPlano([], [{ ...gravada('peito', 'foco'), excluido: true }]);
    expect(mapa.get('peito')?.nivel).toBe('desenvolvimento');
  });
});

describe('aplicarEnfases', () => {
  it('marcar guarda como estava; desmarcar devolve, com a meta que tinha', () => {
    const registros = [gravada('peito', 'manutencao', 4)];
    const marcada = aplicarEnfases(['peito', 'biceps'], registros, []);
    expect(marcada.mudancas.map((m) => [m.musculo, m.nivel])).toEqual([
      ['peito', 'foco'],
      ['biceps', 'foco'],
    ]);
    expect(marcada.antes).toEqual([
      { musculo: 'peito', nivel: 'manutencao', meta_semanal: 4 },
      { musculo: 'biceps', nivel: null, meta_semanal: null },
    ]);

    const desmarcada = aplicarEnfases([], marcada.mudancas, marcada.antes);
    expect(de(desmarcada.mudancas, 'peito')).toMatchObject({ nivel: 'manutencao', meta_semanal: 4, mvr: 14 });
    expect(de(desmarcada.mudancas, 'biceps')).toMatchObject({ nivel: 'desenvolvimento', meta_semanal: 8 });
    expect(desmarcada.antes).toEqual([]);
  });

  it('um Foco que já era da pessoa não é desfeito ao desmarcar', () => {
    const registros = [gravada('peito', 'foco')];
    const marcada = aplicarEnfases(['peito'], registros, []);
    expect([marcada.mudancas, marcada.antes]).toEqual([[], []]);
    const desmarcada = aplicarEnfases([], registros, marcada.antes);
    expect(desmarcada.mudancas).toEqual([]);
    expect(de(desmarcada.efetivas, 'peito')?.nivel).toBe('foco');
  });

  it('a ênfase mantida continua lembrando como estava', () => {
    const antes: AntesDaEnfase[] = [{ musculo: 'peito', nivel: null, meta_semanal: null }];
    expect(aplicarEnfases(['peito'], [gravada('peito', 'foco')], antes).antes).toEqual(antes);
  });

  it('se a pessoa mudou o músculo na tela de prioridade, a escolha nova fica', () => {
    const antes: AntesDaEnfase[] = [{ musculo: 'peito', nivel: null, meta_semanal: null }];
    const resultado = aplicarEnfases([], [gravada('peito', 'manutencao')], antes);
    expect(resultado.mudancas).toEqual([]);
    expect(resultado.antes).toEqual([]);
  });
});
