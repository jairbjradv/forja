import { describe, expect, it } from 'vitest';
import { amostra, AGORA, primeiro } from '../test/dados';
import {
  ErroValidacao,
  TOLERANCIA_FUTURO_MS,
  criarContexto,
  data,
  dataLocal,
  ehObjetoSimples,
  identificador,
  instante,
  inteiro,
  lista,
  numero,
  texto,
  uuid,
  validarRegistro,
  idDoMusculo,
  idApontado,
  MAX_REGISTROS,
  ehTabelaPorMusculo,
  tokensPorRegistro,
} from './esquema';
import { GRUPOS_MUSCULARES, TABELAS } from './tipos';

const ctx = criarContexto(AGORA);
const falha = (fn: () => unknown, trecho: RegExp | string) => {
  expect(fn).toThrow(ErroValidacao);
  expect(fn).toThrow(trecho);
};

describe('validadores', () => {
  it('uuid: só o formato canônico (minúsculo, versão e variante válidas)', () => {
    expect(uuid('3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b', 'x', ctx)).toBe('3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b');
    for (const ruim of [
      '3F2B8C1E-9A4D-4E6F-8B2A-1C3D5E7F9A0B',
      '3f2b8c1e9a4d4e6f8b2a1c3d5e7f9a0b',
      '{3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b}',
      '3f2b8c1e-9a4d-0e6f-8b2a-1c3d5e7f9a0b',
      '3f2b8c1e-9a4d-4e6f-cb2a-1c3d5e7f9a0b',
      ' 3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b',
      '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b\n',
      42,
      null,
    ]) {
      falha(() => uuid(ruim, 'campo', ctx), 'campo: identificador (UUID) inválido');
    }
  });

  it('numero: finito e dentro da faixa (1e400 vira Infinity e é recusado)', () => {
    const n = numero(0, 10);
    expect(n(2.5, 'x', ctx)).toBe(2.5);
    falha(() => n(JSON.parse('1e400'), 'x', ctx), 'esperado um número');
    falha(() => n(Number.NaN, 'x', ctx), 'esperado um número');
    falha(() => n('5', 'x', ctx), 'esperado um número');
    falha(() => n(-0.1, 'x', ctx), 'fora da faixa 0 a 10');
    falha(() => n(10.01, 'x', ctx), 'fora da faixa');
  });

  it('numero: -0 vira 0', () => {
    expect(Object.is(numero(-1, 1)(-0, 'x', ctx), 0)).toBe(true);
    expect(Object.is(inteiro(0, 5)(JSON.parse('-0'), 'x', ctx), 0)).toBe(true);
  });

  it('inteiro: recusa fração', () => {
    expect(inteiro(0, 5)(3, 'x', ctx)).toBe(3);
    falha(() => inteiro(0, 5)(2.5, 'x', ctx), 'esperado um número inteiro');
  });

  it('texto: tamanho, controle e espaços nas pontas', () => {
    const t = texto(5);
    expect(t('Supin', 'x', ctx)).toBe('Supin');
    falha(() => t('', 'x', ctx), 'de 1 a 5');
    falha(() => t('123456', 'x', ctx), 'de 1 a 5');
    falha(() => t('a\u0000b', 'x', ctx), 'caracteres inválidos');
    falha(() => t(' ab', 'x', ctx), 'caracteres inválidos');
    falha(() => t(['a'], 'x', ctx), 'esperado um texto');
  });

  it('texto: recusa C1, largura zero, bidi e UTF-16 mal formado', () => {
    const t = texto(20);
    for (const ruim of ['a\u0085b', 'a\u009fb', 'a\u200bb', 'a\u200fb', 'a\u202eb', 'a\u2066b', 'a\u2060b', '\ufeffa']) {
      falha(() => t(ruim, 'x', ctx), 'caracteres inválidos');
    }
    falha(() => t('a\ud800b', 'x', ctx), 'texto mal formado');
    falha(() => t('a\udc00', 'x', ctx), 'texto mal formado');
    expect(t('Supino 💪', 'x', ctx)).toBe('Supino 💪'); // par de surrogates válido
  });

  it('texto: recusa por classe Unicode (Cc, Cf, Co, Zl, Zp), não-caracteres e brancos que parecem letra', () => {
    const t = texto(20);
    const ruins = [
      '\u00ad', // hífen suave (Cf)
      '\u061c', // marca de letra árabe (Cf)
      '\u180e', // separador de vogal mongol (Cf)
      '\u{e0041}', // tag (Cf)
      '\ufff9', // âncora de anotação (Cf)
      '\uffff', // não-caractere
      '\ufffe', // não-caractere
      '\ufdd0', // não-caractere (faixa FDD0–FDEF)
      '\ufdef',
      '\u{1fffe}', // não-caractere de outro plano
      '\u{10ffff}', // último ponto de código (não-caractere)
      '\ue000', // uso privado (Co)
      '\u2028', // separador de linha (Zl)
      '\u2029', // separador de parágrafo (Zp)
      '\u115f',
      '\u1160',
      '\u3164',
      '\uffa0', // preenchedores do hangul
      '\u2800', // braille vazio
    ];
    for (const c of ruins) falha(() => t(`a${c}b`, 'x', ctx), 'caracteres inválidos');
    expect(t('Agachamento\u00a0livre', 'x', ctx)).toBe('Agachamento\u00a0livre'); // espaço sem quebra é texto normal
  });

  it('texto: aceita não atribuídos (Cn) da versão Unicode do aparelho', () => {
    // U+0378 e U+1FAFF não estão atribuídos (até o Unicode 16): um aparelho
    // mais novo pode ter emoji ali, e o backup dele tem que abrir aqui.
    expect(texto(20)('a\u0378b', 'x', ctx)).toBe('a\u0378b');
    expect(texto(20)('a\u{1faff}b', 'x', ctx)).toBe('a\u{1faff}b');
  });

  it('texto: aceita emoji composto com ZWJ e bandeira de subdivisão', () => {
    const t = texto(40);
    const aceitos = [
      '\u{1f3cb}\ufe0f\u200d\u2642\ufe0f Supino', // 🏋️‍♂️ Supino
      '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}', // 👨‍👩‍👧 família
      '\u{1f469}\u{1f3fd}\u200d\u{1f4bb}', // 👩🏽‍💻 profissão com tom de pele
      '\u{1f9d1}\u{1f3fd}\u200d\u{1f4bb}', // 🧑🏽‍💻
      '\u{1f3f3}\ufe0f\u200d\u{1f308}', // 🏳️‍🌈
      '\u2764\ufe0f Costas', // ❤️ com seletor de emoji
      '\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}', // 🏴 Escócia
      'Treino \u{1f3f4}\u{e0067}\u{e0062}\u{e0077}\u{e006c}\u{e0073}\u{e007f} e \u{1f9d1}\u200d\u{1f91d}\u200d\u{1f9d1}',
    ];
    for (const bom of aceitos) expect(t(bom, 'x', ctx)).toBe(bom);
  });

  it('texto: recusa ZWJ e tags fora das sequências de emoji', () => {
    const tags = (ascii: string) => ascii.replace(/./g, (c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0)));
    const t = texto(40);
    const ruins = [
      'a\u200db', // ZWJ entre letras
      '\u200d', // ZWJ solto
      'Supino\u200d', // ZWJ no fim
      '\u{1f4aa}\u200d', // ZWJ depois de emoji, sem outro depois
      '\u200d\u{1f4aa}', // ZWJ antes de emoji, sem outro antes
      'a\u200d\u{1f4aa}', // letra antes do ZWJ
      '\u{1f468}\u200d\u200d\u{1f469}', // dois ZWJ seguidos
      'a\u{e0067}b', // tag solta
      '\u{e007f}', // fim de tag solto
      '\u{1f3f4}\u{e0067}\u{e0062}', // bandeira sem o fim U+E007F
      '\u{1f3f4}\u{e007f}', // bandeira sem tags
      '\u{1f4aa}\u{e0067}\u{e007f}', // tags depois de outro emoji
      // Texto escondido em tags dentro de uma "bandeira": maiúsculas, espaço ou comprido demais.
      `\u{1f3f4}${tags('IGNORE ALL')}\u{e007f}`,
      `\u{1f3f4}${tags('ignoreall')}\u{e007f}`,
      `\u{1f3f4}${tags('gb')}\u{e007f}`, // curta demais
      `\u{1f3f4}${tags('gb-sct')}\u{e007f}`, // hífen não é tag de bandeira
    ];
    for (const ruim of ruins) falha(() => t(ruim, 'x', ctx), 'caracteres inválidos');
  });

  it('texto: recusa ignoráveis por padrão fora de emoji (seletores, CGJ, mongol, khmer)', () => {
    const t = texto(20);
    const ruins = [
      'a\ufe0fb', // seletor de emoji depois de letra
      'a\ufe00b', // seletor de variação
      'a\u{e0100}b', // seletor de variação suplementar
      'a\u034fb', // CGJ (é marca, não Cf)
      'a\u180bb', // seletor de variação mongol
      'a\u17b4b', // vogal khmer invisível
      '\u{1f4aa}\ufe0f\ufe0f', // seletor repetido
      '\u{1f4aa}\u{1f3fd}\ufe0f', // seletor depois do tom de pele, não do pictograma
    ];
    for (const ruim of ruins) falha(() => t(ruim, 'x', ctx), 'caracteres inválidos');
  });

  it('texto: no máximo 4 marcas combinantes seguidas', () => {
    const marcas = (n: number) => 'x' + // x não tem forma composta: a NFC não junta as marcas
       '\u0300\u0301\u0302\u0303\u0304\u0305'.slice(0, n);
    expect(texto(20)(marcas(4), 'x', ctx)).toBe(marcas(4).normalize('NFC'));
    falha(() => texto(20)(marcas(5), 'x', ctx), 'caracteres inválidos');
  });

  it('texto: normaliza em NFC e mede o tamanho depois', () => {
    const decomposto = 'Rosca dire\u0301ta'; // e + acento combinante
    expect(texto(20)(decomposto, 'x', ctx)).toBe('Rosca diréta');
    expect(texto(1)('e\u0301', 'x', ctx)).toBe('é');
    falha(() => texto(5)('x'.repeat(21), 'x', ctx), 'de 1 a 5');
  });

  it('identificador: minúsculas, dígitos e _', () => {
    expect(identificador('aumentar_serie', 'x', ctx)).toBe('aumentar_serie');
    falha(() => identificador('Aumentar', 'x', ctx), 'identificador inválido');
    falha(() => identificador('a'.repeat(41), 'x', ctx), 'identificador inválido');
  });

  it('instante: ISO UTC real, normalizado, entre 2000 e agora + tolerância', () => {
    expect(instante('2026-12-01T10:00:00Z', 'x', ctx)).toBe('2026-12-01T10:00:00.000Z');
    expect(instante('2024-02-29T23:59:59.999Z', 'x', ctx)).toBe('2024-02-29T23:59:59.999Z');
    falha(() => instante('2026-02-30T10:00:00.000Z', 'x', ctx), 'inexistentes');
    falha(() => instante('2025-02-29T10:00:00.000Z', 'x', ctx), 'inexistentes');
    falha(() => instante('2026-12-01T24:00:00.000Z', 'x', ctx), 'inexistentes');
    falha(() => instante('2026-12-01T10:60:00.000Z', 'x', ctx), 'inexistentes');
    falha(() => instante('2026-12-01T10:00:00+03:00', 'x', ctx), 'ISO 8601');
    falha(() => instante('2026-12-01 10:00:00Z', 'x', ctx), 'ISO 8601');
    falha(() => instante(1_700_000_000_000, 'x', ctx), 'ISO 8601');
    falha(() => instante('1999-12-31T23:59:59.999Z', 'x', ctx), 'anterior a 2000');
    const limite = new Date(AGORA.getTime() + TOLERANCIA_FUTURO_MS);
    expect(instante(limite.toISOString(), 'x', ctx)).toBe(limite.toISOString());
    falha(() => instante(new Date(limite.getTime() + 1).toISOString(), 'x', ctx), 'no futuro');
    falha(() => instante('9999-12-31T00:00:00.000Z', 'x', ctx), 'no futuro');
  });

  it('data: AAAA-MM-DD existente, entre 2000 e hoje + tolerância', () => {
    expect(data('2024-02-29', 'x', ctx)).toBe('2024-02-29');
    falha(() => data('2026-02-30', 'x', ctx), 'data inexistente');
    falha(() => data('2026-13-01', 'x', ctx), 'data inexistente');
    falha(() => data('2026-1-01', 'x', ctx), 'AAAA-MM-DD');
    falha(() => data('1999-12-31', 'x', ctx), 'anterior a 2000');
    falha(() => data('2027-01-01', 'x', ctx), 'no futuro');
    falha(() => data(20261210, 'x', ctx), 'AAAA-MM-DD');
  });

  it('lista: tipo, tamanho e repetição', () => {
    const l = lista(inteiro(0, 9), { minimo: 1, maximo: 3, unica: true });
    expect(l([1, 2], 'x', ctx)).toEqual([1, 2]);
    falha(() => l({ length: 1 }, 'x', ctx), 'esperada uma lista');
    falha(() => l([], 'x', ctx), 'de 1 a 3 itens');
    falha(() => l([1, 2, 3, 4], 'x', ctx), 'de 1 a 3 itens');
    falha(() => l([1, 1], 'x', ctx), 'itens repetidos');
    falha(() => l([1, 'a'], 'x', ctx), 'x[1]: esperado um número');
  });

  it('ehObjetoSimples: só objetos literais', () => {
    expect(ehObjetoSimples({})).toBe(true);
    expect(ehObjetoSimples(Object.create(null))).toBe(true);
    expect(ehObjetoSimples([])).toBe(false);
    expect(ehObjetoSimples(null)).toBe(false);
    expect(ehObjetoSimples(new Date())).toBe(false);
    expect(ehObjetoSimples('a')).toBe(false);
  });

  it('dataLocal usa o fuso do aparelho', () => {
    expect(dataLocal(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('um registro por músculo', () => {
  it('id fixo, canônico e diferente por tabela e por músculo', () => {
    const ids = new Set<string>();
    for (const musculo of GRUPOS_MUSCULARES) {
      for (const tabela of ['musculo_prioridade', 'calibracao_musculo'] as const) {
        const valor = idDoMusculo(tabela, musculo);
        expect(uuid(valor, 'x', ctx)).toBe(valor);
        ids.add(valor);
      }
    }
    expect(ids.size).toBe(GRUPOS_MUSCULARES.length * 2);
    expect(MAX_REGISTROS.musculo_prioridade).toBe(GRUPOS_MUSCULARES.length);
    expect(MAX_REGISTROS.calibracao_musculo).toBe(GRUPOS_MUSCULARES.length);
  });

  it('ids fixos LITERAIS: não podem mudar nunca (backups e outros aparelhos dependem deles)', () => {
    expect(idDoMusculo('musculo_prioridade', 'peito')).toBe('00000000-0000-8000-8000-100000000001');
    expect(idDoMusculo('musculo_prioridade', 'costas')).toBe('00000000-0000-8000-8000-100000000002');
    expect(idDoMusculo('musculo_prioridade', 'quadriceps')).toBe('00000000-0000-8000-8000-100000000010');
    expect(idDoMusculo('musculo_prioridade', 'abdutores')).toBe('00000000-0000-8000-8000-100000000015');
    expect(idDoMusculo('calibracao_musculo', 'peito')).toBe('00000000-0000-8000-8000-200000000001');
    expect(idDoMusculo('calibracao_musculo', 'gluteos')).toBe('00000000-0000-8000-8000-200000000012');
    expect(GRUPOS_MUSCULARES.slice(0, 15)).toEqual([
      'peito', 'costas', 'trapezio', 'ombros', 'biceps', 'triceps', 'antebraco', 'abdomen',
      'lombar', 'quadriceps', 'posteriores', 'gluteos', 'panturrilha', 'adutores', 'abdutores',
    ]);
  });

  it('idApontado lê o campo da referência, ou vazio', () => {
    const referencia = { tabela: 'serie', campo: 'sessao_id', alvo: 'sessao' } as const;
    expect(idApontado({ sessao_id: 'abc' }, referencia)).toBe('abc');
    expect(idApontado({ sessao_id: 5 }, referencia)).toBe('');
    expect(idApontado({}, referencia)).toBe('');
    expect(ehTabelaPorMusculo('musculo_prioridade')).toBe(true);
    expect(ehTabelaPorMusculo('serie')).toBe(false);
  });
});

describe('tokensPorRegistro', () => {
  it('conta um token por campo mais os itens máximos das listas', () => {
    expect(tokensPorRegistro('serie')).toBe(10);
    expect(tokensPorRegistro('treino')).toBe(5 + 7);
  });
});

describe('validarRegistro', () => {
  it('aceita um registro válido de cada tabela e devolve um objeto novo', () => {
    const conteudo = amostra();
    for (const tabela of TABELAS) {
      for (const registro of conteudo[tabela]) {
        const limpo = validarRegistro(tabela, registro, tabela, ctx);
        expect(limpo).toEqual(registro);
        expect(limpo).not.toBe(registro);
      }
    }
  });

  it('recusa campo desconhecido sem ecoar o nome dele', () => {
    const registro = { ...primeiro(amostra().treino), ['x'.repeat(10_000)]: 1 };
    let mensagem = '';
    try {
      validarRegistro('treino', registro, 'treino[0]', ctx);
    } catch (erro) {
      mensagem = (erro as Error).message;
    }
    expect(mensagem).toBe('treino[0]: campo desconhecido');
  });

  it('recusa campo ausente, tipo trocado e não-objeto', () => {
    const semNome: Record<string, unknown> = { ...primeiro(amostra().treino) };
    delete semNome.nome;
    falha(() => validarRegistro('treino', semNome, 't', ctx), 't.nome: campo obrigatório ausente');
    falha(() => validarRegistro('treino', { ...primeiro(amostra().treino), nome: 5 }, 't', ctx), 't.nome: esperado um texto');
    falha(() => validarRegistro('treino', [primeiro(amostra().treino)], 't', ctx), 't: esperado um objeto');
    falha(() => validarRegistro('treino', null, 't', ctx), 't: esperado um objeto');
  });

  it('recusa chaves perigosas, inclusive __proto__ vindo do JSON', () => {
    for (const chave of ['__proto__', 'constructor', 'prototype']) {
      const json = JSON.stringify(primeiro(amostra().treino)).replace('{', `{"${chave}":{"poluido":true},`);
      falha(() => validarRegistro('treino', JSON.parse(json), 't', ctx), 'chave proibida');
    }
    expect(({} as Record<string, unknown>).poluido).toBeUndefined();
  });

  it('recusa enum fora da lista e músculo repetido', () => {
    const ex = primeiro(amostra().exercicio);
    falha(() => validarRegistro('exercicio', { ...ex, equipamento: 'trator' }, 'e', ctx), 'e.equipamento: valor não permitido');
    falha(
      () => validarRegistro('exercicio', { ...ex, musculos_principais: ['peito', 'peito'] }, 'e', ctx),
      'itens repetidos',
    );
    falha(() => validarRegistro('exercicio', { ...ex, musculos_principais: [] }, 'e', ctx), 'de 1 a 16 itens');
    const serie = primeiro(amostra().serie);
    falha(() => validarRegistro('serie', { ...serie, tipo: 'VALIDA' }, 's', ctx), 'valor não permitido');
    falha(() => validarRegistro('serie', { ...serie, rir: 2.5 }, 's', ctx), 'inteiro');
    const sessao = primeiro(amostra().sessao);
    falha(() => validarRegistro('sessao', { ...sessao, sono: 6 }, 's', ctx), 'valor não permitido');
    falha(() => validarRegistro('sessao', { ...sessao, sono: '4' }, 's', ctx), 'valor não permitido');
  });
});
