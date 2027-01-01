import { describe, expect, it } from 'vitest';
import { EQUIPAMENTOS, ESTABILIDADES, GRUPOS_MUSCULARES } from '../dados/tipos';
import {
  EXERCICIOS_EXTRAS,
  MAPA_EQUIPAMENTOS,
  MAPA_MUSCULOS,
  converterCatalogo,
  converterExercicio,
  idDoCatalogo,
} from './converter';

const base = {
  n: 7,
  nome: 'Supino reto com barra',
  nome_en: 'Barbell Bench Press',
  equipamento: 'Barra',
  principal: 'Peito',
  secundarios: ['Ombros', 'Tríceps'],
  origem: 'x',
  ilustracao: 'descrição da pose',
};

describe('idDoCatalogo', () => {
  it('usa f + três dígitos', () => {
    expect([1, 42, 203].map(idDoCatalogo)).toEqual(['f001', 'f042', 'f203']);
  });

  it.each([0, -1, 1.5, 1000, Number.NaN])('recusa %s', (n) => {
    expect(() => idDoCatalogo(n)).toThrow(/inválido/);
  });
});

describe('converterExercicio', () => {
  it('converte e deixa de fora os outros campos da fonte', () => {
    expect(converterExercicio(base, 0)).toEqual({
      i: 'f007',
      p: 'Supino reto com barra',
      e: 'Barbell Bench Press',
      q: 'barra',
      s: 'media',
      m: 'peito',
      x: ['ombros', 'triceps'],
    });
  });

  it('tira duplicados e o que é igual ao principal dos secundários', () => {
    const convertido = converterExercicio({ ...base, secundarios: ['Peito', 'Glúteos', 'Glúteos'] }, 0);
    expect(convertido.x).toEqual(['gluteos']);
  });

  it('em "Outros", elástico tem estabilidade baixa e o resto, média', () => {
    expect(converterExercicio({ ...base, equipamento: 'Outros', nome: 'Adução com elástico' }, 0).s).toBe('baixa');
    expect(converterExercicio({ ...base, equipamento: 'Outros', nome: 'Roda abdominal' }, 0).s).toBe('media');
  });

  it.each([
    ['não é objeto', 'texto', /não é um objeto/],
    ['é lista', [], /não é um objeto/],
    ['sem número', { ...base, n: '7' }, /"n"/],
    ['equipamento desconhecido', { ...base, equipamento: 'Foguete' }, /equipamento desconhecido/],
    ['músculo desconhecido', { ...base, principal: 'Asas' }, /músculo desconhecido/],
    ['secundário desconhecido', { ...base, secundarios: ['Asas'] }, /músculo desconhecido/],
    ['secundário que não é texto', { ...base, secundarios: [1] }, /"secundarios"/],
    ['secundários ausentes', { ...base, secundarios: undefined }, /lista/],
    ['nome vazio', { ...base, nome: ' ' }, /"nome"/],
    ['nome em inglês ausente', { ...base, nome_en: undefined }, /"nome_en"/],
    ['nome com espaço nas pontas', { ...base, nome: ' Supino' }, /espaços nas pontas/],
    ['propriedade herdada', { ...base, principal: 'constructor' }, /músculo desconhecido/],
  ])('falha quando %s', (_nome, bruto, mensagem) => {
    expect(() => converterExercicio(bruto, 0)).toThrow(mensagem);
  });
});

describe('converterCatalogo', () => {
  it('junta os extras e ordena pelo id', () => {
    const catalogo = converterCatalogo([base, { ...base, n: 2, nome: 'Outro' }]);
    expect(catalogo.map((e) => e.i)).toEqual(['f002', 'f007', 'f201', 'f202', 'f203']);
  });

  it('os extras são os três pedidos, com os músculos certos', () => {
    const extras = converterCatalogo([base]).slice(1);
    expect(extras.map((e) => [e.p, e.q, e.m, e.x])).toEqual([
      ['Rosca Bayesian', 'polia', 'biceps', []],
      ['Remada unilateral na máquina', 'maquina', 'costas', ['biceps']],
      ['Puxada articulada unilateral supinada', 'maquina', 'costas', ['biceps']],
    ]);
    expect(EXERCICIOS_EXTRAS).toHaveLength(3);
  });

  it('recusa lista vazia, id repetido e nome repetido', () => {
    expect(() => converterCatalogo([])).toThrow(/array/);
    expect(() => converterCatalogo({})).toThrow(/array/);
    expect(() => converterCatalogo([base, { ...base, nome: 'Outro' }], [])).toThrow(/id repetido/);
    expect(() => converterCatalogo([base, { ...base, n: 8, nome: 'SUPINO RETO COM BARRA' }], [])).toThrow(/nome repetido/);
  });
});

describe('mapeamento', () => {
  it('cobre todos os grupos musculares, um para um', () => {
    expect(Object.values(MAPA_MUSCULOS).sort()).toEqual([...GRUPOS_MUSCULARES].sort());
  });

  it('todo destino de equipamento é válido', () => {
    expect(Object.values(MAPA_EQUIPAMENTOS).map(([q]) => q).sort()).toEqual([...EQUIPAMENTOS].sort());
    for (const [, s] of Object.values(MAPA_EQUIPAMENTOS)) expect(ESTABILIDADES).toContain(s);
  });
});
