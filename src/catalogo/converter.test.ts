import { describe, expect, it } from 'vitest';
import { EQUIPAMENTOS, ESTABILIDADES, GRUPOS_MUSCULARES, MUSCULOS_EXERCICIO } from '../dados/tipos';
import { converterCatalogo, converterExercicio, MAPA_EQUIPAMENTOS, MAPA_MUSCULOS } from './converter';

const base = {
  id: '1',
  name: 'barbell skier',
  equipment: 'barbell',
  target: 'front delts',
  secondaryMuscles: ['triceps', 'core'],
  instructions: ['Step one.', 'Step two.'],
  textSource: 'exercisedb',
};
const traducao = { name: 'esquiador com barra', instructions: ['Passo um.', 'Passo dois.'] };

describe('converterExercicio', () => {
  it('converte um exercício completo', () => {
    expect(converterExercicio('1', base, traducao)).toEqual({
      entrada: {
        i: '1',
        p: 'esquiador com barra',
        e: 'barbell skier',
        q: 'barra',
        s: 'media',
        m: 'ombros',
        x: ['triceps', 'abdomen'],
        o: 'exercisedb',
      },
      instrucoes: ['pt', ['Passo um.', 'Passo dois.']],
    });
  });

  it('descarta apelido de variante (só id e variantOf)', () => {
    expect(converterExercicio('2', { id: '2', variantOf: '1' }, undefined)).toBeNull();
  });

  it('nunca deixa passar campos extras nem mídia', () => {
    const bruto = { ...base, media: 'x.webp', gifUrl: 'x.mp4', bodyPart: 'shoulders', description: 'd', muscleMap: {} };
    const resultado = converterExercicio('1', bruto, { ...traducao, description: 'd' });
    expect(Object.keys(resultado?.entrada ?? {}).sort()).toEqual(['e', 'i', 'm', 'o', 'p', 'q', 's', 'x']);
    expect(JSON.stringify(resultado)).not.toMatch(/webp|mp4|media\/|gifUrl|description/);
  });

  it('tira duplicados e o que é igual ao principal dos secundários', () => {
    const bruto = { ...base, target: 'abs', secondaryMuscles: ['core', 'obliques', 'glutes', 'glutes', 'cardiovascular system'] };
    expect(converterExercicio('1', bruto, traducao)?.entrada).toMatchObject({ m: 'abdomen', x: ['gluteos'] });
  });

  it('principal fora das metas vira "outros"', () => {
    expect(converterExercicio('1', { ...base, target: 'feet' }, traducao)?.entrada.m).toBe('outros');
  });

  it('cardio vira principal nulo', () => {
    const bruto = { ...base, target: 'cardiovascular system', secondaryMuscles: [] };
    expect(converterExercicio('1', bruto, traducao)?.entrada.m).toBeNull();
  });

  it('equipamento fora da lista vira nulo, com estabilidade nula', () => {
    const resultado = converterExercicio('1', { ...base, equipment: 'roller' }, traducao);
    expect(resultado?.entrada).toMatchObject({ q: null, s: null });
  });

  it('sem instruções em português, usa o inglês e marca o idioma', () => {
    const resultado = converterExercicio('1', base, { name: 'esquiador com barra' });
    expect(resultado?.instrucoes).toEqual(['en', ['Step one.', 'Step two.']]);
  });

  it.each([
    ['equipamento desconhecido', { ...base, equipment: 'jetpack' }, /equipamento desconhecido/],
    ['alvo desconhecido', { ...base, target: 'wings' }, /músculo desconhecido/],
    ['secundário desconhecido', { ...base, secondaryMuscles: ['wings'] }, /músculo desconhecido/],
    ['nome vazio', { ...base, name: ' ' }, /"name"/],
    ['equipamento ausente', { ...base, equipment: undefined }, /"equipment"/],
    ['origem desconhecida', { ...base, textSource: 'outra' }, /textSource/],
    ['instruções inválidas', { ...base, instructions: 'texto' }, /lista de textos/],
    ['passo vazio', { ...base, instructions: ['ok', ''] }, /lista de textos/],
    ['secundários ausentes', { ...base, secondaryMuscles: undefined }, /secondaryMuscles/],
    ['id diferente do arquivo', { ...base, id: '9' }, /difere/],
    ['não é objeto', 'texto', /não é um objeto/],
    ['é lista', [], /não é um objeto/],
    ['nome com espaço nas pontas', { ...base, name: ' barbell skier' }, /espaços nas pontas/],
    ['instruções vazias', { ...base, instructions: [] }, /ao menos um/],
    ['apelido com chave extra', { id: '1', variantOf: '2', name: undefined, extra: 1 }, /só pode ter/],
    ['apelido com variantOf vazio', { id: '1', variantOf: '' }, /"variantOf"/],
    ['apelido com variantOf que não é texto', { id: '1', variantOf: 2 }, /"variantOf"/],
    ['nome que é propriedade herdada', { ...base, target: 'constructor' }, /músculo desconhecido/],
  ])('falha com %s', (_nome, bruto, mensagem) => {
    expect(() => converterExercicio('1', bruto, traducao)).toThrow(mensagem);
  });

  it('falha com id vazio', () => {
    expect(() => converterExercicio('', { ...base, id: '' }, traducao)).toThrow(/sem id/);
  });

  it('falha com tradução de instruções vazia', () => {
    expect(() => converterExercicio('1', base, { name: 'x', instructions: [] })).toThrow(/ao menos um/);
  });

  it('falha sem tradução ou com tradução inválida', () => {
    expect(() => converterExercicio('1', base, undefined)).toThrow(/sem tradução/);
    expect(() => converterExercicio('1', base, { name: '' })).toThrow(/"name"/);
    expect(() => converterExercicio('1', base, { name: 'x', instructions: [1] })).toThrow(/lista de textos/);
  });
});

describe('converterCatalogo', () => {
  it('ordena por id, descarta apelidos e agrupa as instruções por id', () => {
    const arquivos = new Map<string, unknown>([
      ['b', { ...base, id: 'b' }],
      ['c', { id: 'c', variantOf: 'a' }],
      ['a', { ...base, id: 'a' }],
    ]);
    const { catalogo, instrucoes } = converterCatalogo(arquivos, { a: traducao, b: { name: 'b' }, c: { name: 'c' } });
    expect(catalogo.map((e) => e.i)).toEqual(['a', 'b']);
    expect(Object.keys(instrucoes)).toEqual(['a', 'b']);
    expect(instrucoes.b?.[0]).toBe('en');
  });

  it('aceita o id "__proto__" sem perder a entrada nem trocar o protótipo', () => {
    const arquivos = new Map<string, unknown>([['__proto__', { ...base, id: '__proto__' }]]);
    const traducoes: unknown = JSON.parse('{"__proto__":{"name":"x"}}');
    const { catalogo, instrucoes } = converterCatalogo(arquivos, traducoes);
    expect(catalogo.map((e) => e.i)).toEqual(['__proto__']);
    expect(Object.keys(instrucoes)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(instrucoes)).toBeNull();
    expect(JSON.stringify(instrucoes)).toContain('"__proto__":["en"');
  });

  it('falha se faltar tradução de um exercício ou se o pt-BR não for objeto', () => {
    const arquivos = new Map<string, unknown>([['a', { ...base, id: 'a' }]]);
    expect(() => converterCatalogo(arquivos, {})).toThrow(/sem tradução/);
    expect(() => converterCatalogo(arquivos, [])).toThrow(/pt-BR.json/);
  });
});

describe('cobertura do mapeamento', () => {
  const destinosMusculo = new Set(Object.values(MAPA_MUSCULOS));
  const destinosEquipamento = Object.values(MAPA_EQUIPAMENTOS);

  it.each(GRUPOS_MUSCULARES)('algum músculo da fonte vira "%s"', (grupo) => {
    expect(destinosMusculo.has(grupo)).toBe(true);
  });

  it('todo destino de músculo é válido (ou nulo para cardio)', () => {
    for (const destino of destinosMusculo) {
      if (destino !== null) expect(MUSCULOS_EXERCICIO).toContain(destino);
    }
  });

  it('todo destino de equipamento e estabilidade é válido (ou nulo)', () => {
    for (const destino of destinosEquipamento) {
      if (destino === null) continue;
      expect(EQUIPAMENTOS).toContain(destino[0]);
      expect(ESTABILIDADES).toContain(destino[1]);
    }
  });
});

// Tabelas do ESCOPO 4.5, escritas à mão: se o mapeamento mudar, estes testes acusam.
describe('tabelas do ESCOPO 4.5', () => {
  const musculos: readonly (readonly [string, string])[] = [
    ['peito', 'pectorals, chest, upper chest, serratus anterior'],
    ['costas', 'lats, latissimus dorsi, upper back, rhomboids, back'],
    ['trapezio', 'traps, trapezius, levator scapulae'],
    ['ombros', 'front delts, side delts, rear delts, shoulders, rotator cuff'],
    ['biceps', 'biceps, brachialis'],
    ['triceps', 'triceps'],
    ['antebraco', 'forearms, grip muscles, wrist flexors, wrist extensors'],
    ['abdomen', 'abs, abdominals, lower abs, obliques, core'],
    ['lombar', 'spine, lower back'],
    ['quadriceps', 'quads, quadriceps'],
    ['posteriores', 'hamstrings'],
    ['gluteos', 'glutes'],
    ['panturrilha', 'calves, soleus'],
    ['adutores', 'adductors, inner thighs, groin'],
    ['abdutores', 'abductors'],
    ['outros', 'hip flexors, shins, ankles, ankle stabilizers, feet, hands, wrists, sternocleidomastoid'],
  ];

  it.each(musculos)('músculos de "%s"', (destino, fontes) => {
    for (const fonte of fontes.split(', ')) expect(MAPA_MUSCULOS[fonte]).toBe(destino);
  });

  it('cardiovascular system fica fora da contagem (nulo)', () => {
    expect(MAPA_MUSCULOS['cardiovascular system']).toBeNull();
  });

  it('o mapa de músculos não tem valores além dos do ESCOPO', () => {
    const total = musculos.reduce((soma, [, fontes]) => soma + fontes.split(', ').length, 0) + 1;
    expect(Object.keys(MAPA_MUSCULOS)).toHaveLength(total);
  });

  const equipamentos: readonly (readonly [string, string, string])[] = [
    ['maquina', 'alta', 'leverage machine, sled machine, assisted'],
    ['polia', 'alta', 'cable, rope'],
    ['smith', 'alta', 'smith machine'],
    ['barra', 'media', 'barbell, ez barbell, olympic barbell, trap bar'],
    ['halter', 'media', 'dumbbell, kettlebell'],
    ['peso_corporal', 'media', 'body weight, weighted'],
    ['outros', 'baixa', 'band, resistance band, suspension trainer, stability ball, bosu ball'],
    ['outros', 'media', 'weight plate, medicine ball, sandbag, landmine'],
    // Decisão do projeto, fora do ESCOPO.
    ['outros', 'media', 'macebell, tire, hammer'],
  ];

  it.each(equipamentos)('equipamentos %s / %s', (equipamento, estabilidade, fontes) => {
    for (const fonte of fontes.split(', ')) expect(MAPA_EQUIPAMENTOS[fonte]).toEqual([equipamento, estabilidade]);
  });

  it('mobilidade e cardio ficam fora da lista (nulo)', () => {
    const fora = 'roller, massage ball, wheel roller, stationary bike, elliptical machine, upper body ergometer, skierg machine, stepmill machine';
    for (const fonte of fora.split(', ')) expect(MAPA_EQUIPAMENTOS[fonte]).toBeNull();
  });

  it('o mapa de equipamentos não tem valores além dos listados', () => {
    const total = equipamentos.reduce((soma, [, , fontes]) => soma + fontes.split(', ').length, 0) + 8;
    expect(Object.keys(MAPA_EQUIPAMENTOS)).toHaveLength(total);
  });
});
