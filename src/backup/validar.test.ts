import { describe, expect, it } from 'vitest';
import { AGORA, amostra, backupBruto, id, primeiro } from '../test/dados';
import { ErroValidacao } from '../dados/esquema';
import amostraV1 from './amostras/backup-v1.json?raw';
import {
  ITENS_MAXIMOS_ANINHADOS,
  MAIOR_TABELA,
  MAX_REGISTROS,
  PROFUNDIDADE_MAXIMA,
  TAMANHO_MAXIMO_BYTES,
  TOKENS_MAXIMOS,
  VERSAO_BACKUP,
} from './formato';
import { ESQUEMAS, tokensPorRegistro } from '../dados/esquema';
import { TABELAS } from '../dados/tipos';
import { analisarBackup, conferirEstrutura, migrarBackup, type MigracaoBackup } from './validar';

type Bruto = Record<string, unknown> & { tabelas: Record<string, Record<string, unknown>[]> };

/** Backup válido para estragar; `estragar` recebe a raiz já clonada. */
function com(estragar: (raiz: Bruto) => void): string {
  const raiz = backupBruto() as Bruto;
  estragar(raiz);
  return JSON.stringify(raiz);
}

function erroDe(texto: string): string {
  try {
    analisarBackup(texto, AGORA);
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroValidacao);
    return (erro as Error).message;
  }
  throw new Error('era para ter recusado o backup');
}

const registro = (raiz: Bruto, tabela: string): Record<string, unknown> => primeiro(raiz.tabelas[tabela] ?? []);

describe('analisarBackup: arquivo válido', () => {
  it('lê o backup e devolve as tabelas limpas, inclusive excluídos', () => {
    const backup = analisarBackup(JSON.stringify(backupBruto()), AGORA);
    expect(backup.versao_original).toBe(VERSAO_BACKUP);
    expect(backup.exportado_em).toBe('2026-12-12T11:00:00.000Z');
    expect(backup.tabelas).toEqual(amostra());
    expect(backup.tabelas.serie.some((s) => s.excluido)).toBe(true);
  });

  it('o backup de exemplo do formato 1 continua sendo lido', () => {
    expect(analisarBackup(amostraV1, AGORA).tabelas).toEqual({ ...amostra(), perfil: [] });
  });

  it('colchetes e aspas escapadas dentro de textos não contam como aninhamento', () => {
    const texto = com((r) => {
      registro(r, 'treino').nome = `a"[[[[[[[[[[{{{{{{{{{{\\`;
    });
    expect(primeiro(analisarBackup(texto, AGORA).tabelas.treino).nome).toBe('a"[[[[[[[[[[{{{{{{{{{{\\');
  });

  it('aceita referência para registro excluído', () => {
    const texto = com((r) => {
      registro(r, 'sessao').excluido = true;
    });
    expect(() => analisarBackup(texto, AGORA)).not.toThrow();
  });
});

describe('analisarBackup: malformados', () => {
  it('JSON inválido ou truncado', () => {
    expect(erroDe('')).toBe('O arquivo não é um JSON válido.');
    expect(erroDe('{"formato": "forja-backup",')).toBe('O arquivo não é um JSON válido.');
    expect(erroDe(JSON.stringify(backupBruto()).slice(0, -10))).toBe('O arquivo não é um JSON válido.');
  });

  it('JSON que não é backup do Forja', () => {
    for (const texto of ['[]', '"forja-backup"', 'null', '42', 'true', '{}', '{"formato":"outro","versao":1}']) {
      expect(erroDe(texto)).toBe('O arquivo não é um backup do Forja.');
    }
  });

  it('versão inválida', () => {
    for (const versao of ['"1"', '0', '-1', '1.5', '1e400', 'null']) {
      const texto = JSON.stringify(backupBruto()).replace(`"versao":${String(VERSAO_BACKUP)}`, `"versao":${versao}`);
      expect(erroDe(texto)).toBe('Versão do backup inválida.');
    }
  });

  it('versão mais nova que o app: mensagem clara', () => {
    const texto = com((r) => {
      r.versao = VERSAO_BACKUP + 1;
    });
    expect(erroDe(texto)).toMatch(/versão mais nova do Forja.*Atualize o app/);
  });

  it('raiz com campo desconhecido, sem exportado_em ou com exportado_em no futuro', () => {
    expect(erroDe(com((r) => (r.extra = 1)))).toBe('backup: campo desconhecido');
    expect(erroDe(com((r) => delete r.exportado_em))).toMatch(/^exportado_em: data e hora inválidas/);
    expect(erroDe(com((r) => (r.exportado_em = '2030-01-01T00:00:00.000Z')))).toBe('exportado_em: data no futuro');
    // Dentro da folga de relógio: aceito, mas nunca mostrado no futuro.
    const adiantado = com((r) => (r.exportado_em = '2026-12-13T06:00:00.000Z'));
    expect(analisarBackup(adiantado, AGORA).exportado_em).toBe(AGORA.toISOString());
  });

  it('tabelas: não-objeto, desconhecida, ausente ou que não é lista', () => {
    expect(erroDe(com((r) => ((r as Record<string, unknown>).tabelas = [])))).toBe('tabelas: esperado um objeto');
    expect(erroDe(com((r) => (r.tabelas.catalogo = [])))).toBe('tabelas: campo desconhecido');
    expect(erroDe(com((r) => delete r.tabelas.serie))).toBe('tabelas.serie: tabela ausente');
    expect(erroDe(com((r) => ((r.tabelas as Record<string, unknown>).serie = {})))).toBe('tabelas.serie: esperada uma lista');
  });

  it('tipos trocados nos campos', () => {
    expect(erroDe(com((r) => (registro(r, 'serie').peso_kg = '80')))).toBe('tabelas.serie[0].peso_kg: esperado um número');
    expect(erroDe(com((r) => (registro(r, 'serie').excluido = 'false')))).toBe(
      'tabelas.serie[0].excluido: esperado verdadeiro ou falso',
    );
    expect(erroDe(com((r) => (registro(r, 'treino').dias_semana = '1,4')))).toBe(
      'tabelas.treino[0].dias_semana: esperada uma lista',
    );
    expect(erroDe(com((r) => (r.tabelas.treino = ['x' as unknown as Record<string, unknown>])))).toBe(
      'tabelas.treino[0]: esperado um objeto',
    );
  });

  it('faixas numéricas, inteiros e números gigantes', () => {
    expect(erroDe(com((r) => (registro(r, 'serie').reps = 8.5)))).toBe('tabelas.serie[0].reps: esperado um número inteiro');
    expect(erroDe(com((r) => (registro(r, 'serie').peso_kg = -1)))).toBe('tabelas.serie[0].peso_kg: fora da faixa 0 a 1000');
    const gigante = JSON.stringify(backupBruto()).replace('"reps":8', '"reps":1e400');
    expect(erroDe(gigante)).toBe('tabelas.serie[0].reps: esperado um número');
  });

  it('datas: 30/02, formato errado e futuro além da tolerância', () => {
    expect(erroDe(com((r) => (registro(r, 'sessao').inicio = '2026-02-30T09:00:00.000Z')))).toBe(
      'tabelas.sessao[0].inicio: data e hora inexistentes',
    );
    expect(erroDe(com((r) => (registro(r, 'peso_corporal').data = '10/12/2026')))).toBe(
      'tabelas.peso_corporal[0].data: data inválida (use AAAA-MM-DD)',
    );
    expect(erroDe(com((r) => (registro(r, 'serie').feita_em = '2026-12-14T00:00:00.000Z')))).toBe(
      'tabelas.serie[0].feita_em: data no futuro',
    );
  });

  it('UUID fora do padrão e enum desconhecido', () => {
    expect(erroDe(com((r) => (registro(r, 'treino').id = 'treino-1')))).toBe('tabelas.treino[0].id: identificador (UUID) inválido');
    expect(erroDe(com((r) => (registro(r, 'serie').tipo = 'falha')))).toBe('tabelas.serie[0].tipo: valor não permitido');
  });

  it('um registro por músculo: id fixo e sem duplicata no arquivo', () => {
    expect(erroDe(com((r) => (registro(r, 'musculo_prioridade').id = id(2))))).toBe(
      'tabelas.musculo_prioridade[0].id: deve ser o id fixo do músculo',
    );
    expect(erroDe(com((r) => (registro(r, 'calibracao_musculo').musculo = 'costas')))).toBe(
      'tabelas.calibracao_musculo[0].id: deve ser o id fixo do músculo',
    );
    const duplicado = com((r) => {
      const p = registro(r, 'musculo_prioridade');
      r.tabelas.musculo_prioridade = [p, { ...p, nivel: 'manutencao' }];
    });
    expect(erroDe(duplicado)).toBe('tabelas.musculo_prioridade[1]: id repetido');
  });

  it('regras entre campos: fim antes do início e músculo principal repetido como secundário', () => {
    expect(erroDe(com((r) => (registro(r, 'sessao').fim = '2026-12-11T08:59:59.999Z')))).toBe(
      'tabelas.sessao[0].fim: fim antes do início',
    );
    expect(erroDe(com((r) => (registro(r, 'exercicio').musculos_secundarios = ['triceps', 'peito'])))).toBe(
      'tabelas.exercicio[0].musculos_secundarios: músculo repetido entre principais e secundários',
    );
  });

  it('ids repetidos na mesma tabela', () => {
    expect(erroDe(com((r) => (primeiro((r.tabelas.serie ?? []).slice(1)).id = id(7))))).toBe('tabelas.serie[1]: id repetido');
  });

  it('referências quebradas entre tabelas', () => {
    expect(erroDe(com((r) => (registro(r, 'serie').sessao_id = id(99))))).toBe(
      'tabelas.serie[0].sessao_id: aponta para um registro inexistente em sessao',
    );
    expect(erroDe(com((r) => (registro(r, 'treino_exercicio').exercicio_id = id(99))))).toBe(
      'tabelas.treino_exercicio[0].exercicio_id: aponta para um registro inexistente em exercicio',
    );
    expect(erroDe(com((r) => (r.tabelas.sessao = [])))).toMatch(/aponta para um registro inexistente em sessao/);
  });
});

describe('analisarBackup: gigantes', () => {
  it('texto maior que o limite é recusado antes do parse', () => {
    expect(erroDe(' '.repeat(TAMANHO_MAXIMO_BYTES + 1))).toMatch(/grande demais/);
  });

  it('aninhamento profundo é recusado antes do parse', () => {
    expect(erroDe('['.repeat(1_000_000))).toMatch(/aninhamento profundo demais/);
    expect(() => {
      conferirEstrutura('['.repeat(PROFUNDIDADE_MAXIMA) + ']'.repeat(PROFUNDIDADE_MAXIMA));
    }).not.toThrow();
    expect(() => {
      conferirEstrutura('['.repeat(PROFUNDIDADE_MAXIMA + 1));
    }).toThrow(ErroValidacao);
  });

  it('milhões de itens pequenos espalhados nas tabelas são recusados antes do parse', () => {
    // Cada tabela no limite de tamanho de lista, com registros-lista de 16 itens:
    // o total passa do teto de tokens já na segunda tabela.
    const registroLista = `[${Array.from({ length: ITENS_MAXIMOS_ANINHADOS }, () => '0').join(',')}]`;
    const tabela = `[${Array.from({ length: MAIOR_TABELA }, () => registroLista).join(',')}]`;
    const texto = `{"tabelas":{"a":${tabela},"b":${tabela}}}`;
    expect(erroDe(texto)).toBe('O arquivo tem itens demais para ser um backup do Forja.');
    // Vírgulas dentro de textos não contam.
    expect(() => {
      conferirEstrutura(`["${','.repeat(1000)}"]`, { tokens: 10 });
    }).not.toThrow();
  });

  it('registros demais numa tabela', () => {
    const texto = com((r) => {
      const config = registro(r, 'config');
      r.tabelas.config = [config, { ...config, id: id(50) }];
    });
    expect(erroDe(texto)).toBe(`tabelas.config: registros demais (máximo ${String(MAX_REGISTROS.config)})`);
    const treinos = com((r) => {
      r.tabelas.treino = Array.from({ length: MAX_REGISTROS.treino + 1 }, () => registro(r, 'treino'));
    });
    expect(erroDe(treinos)).toMatch(/^tabelas\.treino: registros demais/);
  });

  it('string enorme é recusada sem ecoar o conteúdo', () => {
    const mensagem = erroDe(com((r) => (registro(r, 'treino').nome = 'x'.repeat(1_000_000))));
    expect(mensagem).toBe('tabelas.treino[0].nome: texto deve ter de 1 a 80 caracteres');
  });

  it('lista enorme dentro de um registro é recusada antes do parse; acima do campo, na validação', () => {
    const enorme = erroDe(com((r) => (registro(r, 'calibracao_musculo').sinais_pendentes = Array.from({ length: 100_000 }, () => 'aumentar'))));
    expect(enorme).toBe('O arquivo tem um objeto ou lista grande demais para ser um backup do Forja.');
    const onze = erroDe(com((r) => (registro(r, 'calibracao_musculo').sinais_pendentes = Array.from({ length: 11 }, () => 'aumentar'))));
    expect(onze).toBe('tabelas.calibracao_musculo[0].sinais_pendentes: lista deve ter de 0 a 10 itens');
  });

  it('objeto com chaves demais e listas grandes fora do lugar das tabelas são recusados antes do parse', () => {
    const grande = 'O arquivo tem um objeto ou lista grande demais para ser um backup do Forja.';
    const chaves = (n: number) => `{${Array.from({ length: n }, (_, i) => `"k${String(i)}":0`).join(',')}}`;
    expect(erroDe(chaves(1_000_000))).toBe(grande);
    expect(erroDe(chaves(ITENS_MAXIMOS_ANINHADOS + 1))).toBe(grande);
    expect(erroDe(chaves(ITENS_MAXIMOS_ANINHADOS))).toBe('O arquivo não é um backup do Forja.');
    const lista = (n: number) => `[${Array.from({ length: n }, () => '0').join(',')}]`;
    expect(erroDe(lista(ITENS_MAXIMOS_ANINHADOS + 1))).toBe(grande); // raiz
    expect(erroDe(`{"tabelas":${lista(ITENS_MAXIMOS_ANINHADOS + 1)}}`)).toBe(grande); // nível 2
    expect(erroDe(`{"tabelas":{"serie":${lista(MAIOR_TABELA + 1)}}}`)).toBe(grande); // tabela além do máximo
    expect(erroDe(`{"tabelas":{"serie":${lista(MAIOR_TABELA)}}}`)).toBe('O arquivo não é um backup do Forja.');
  });

  it('16 campos e 16 itens bastam para todo registro válido', () => {
    for (const tabela of TABELAS) {
      const validadores = Object.values<{ maxItens?: number }>(ESQUEMAS[tabela]);
      expect(validadores.length).toBeLessThanOrEqual(ITENS_MAXIMOS_ANINHADOS);
      for (const v of validadores) expect(v.maxItens ?? 0).toBeLessThanOrEqual(ITENS_MAXIMOS_ANINHADOS);
    }
    expect(Object.keys(backupBruto()).length).toBeLessThanOrEqual(ITENS_MAXIMOS_ANINHADOS);
    expect(TABELAS.length).toBeLessThanOrEqual(ITENS_MAXIMOS_ANINHADOS);
  });
});

describe('limites coerentes entre si', () => {
  /** Tokens estruturais ({ [ ,) de um texto JSON sem strings com esses caracteres. */
  const tokens = (json: string) => (json.match(/[{[,]/g) ?? []).length;

  it('todas as tabelas cheias, com registros típicos, cabem no tamanho máximo do arquivo', () => {
    const exemplo = amostra();
    let bytes = new TextEncoder().encode(JSON.stringify({ ...backupBruto(), tabelas: {} })).length;
    for (const tabela of TABELAS) {
      const registro = JSON.stringify(primeiro<object>(exemplo[tabela]));
      bytes += MAX_REGISTROS[tabela] * (new TextEncoder().encode(registro).length + 1);
    }
    expect(bytes).toBeLessThanOrEqual(TAMANHO_MAXIMO_BYTES);
  });

  it('o teto de tokens comporta qualquer registro válido de cada tabela', () => {
    const exemplo = amostra();
    let total = 0;
    for (const tabela of TABELAS) {
      expect(tokens(JSON.stringify(primeiro<object>(exemplo[tabela])))).toBeLessThanOrEqual(tokensPorRegistro(tabela));
      total += MAX_REGISTROS[tabela] * (tokensPorRegistro(tabela) + 1);
    }
    expect(TOKENS_MAXIMOS).toBeGreaterThanOrEqual(total);
    // E é pequeno o bastante para não virar milhões de objetos.
    expect(TOKENS_MAXIMOS).toBeLessThan(2_000_000);
  });
});

describe('analisarBackup: maliciosos', () => {
  const chaves = ['__proto__', 'constructor', 'prototype'];

  it.each(chaves)('chave %s em qualquer nível é recusada sem poluir protótipos', (chave) => {
    const veneno = `"${chave}":{"poluido":true,"toString":1},`;
    const base = JSON.stringify(backupBruto());
    const variantes = [
      base.replace('{', `{${veneno}`), // raiz
      base.replace('"tabelas":{', `"tabelas":{${veneno}`), // tabelas
      base.replace('"exercicio":[{', `"exercicio":[{${veneno}`), // registro
      base.replace('"musculos_principais":["peito"]', `"musculos_principais":[{${veneno.slice(0, -1)}}]`), // item de lista
    ];
    for (const texto of variantes) {
      expect(erroDe(texto)).toBe('O arquivo contém uma chave proibida e foi recusado.');
    }
    expect(({} as Record<string, unknown>).poluido).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('poluido');
  });

  it('mensagens não ecoam conteúdo do arquivo', () => {
    const marcador = '<img src=x onerror=alert(1)>';
    const textos = [
      com((r) => (r.tabelas[marcador] = [])),
      com((r) => (registro(r, 'treino')[marcador] = 1)),
      com((r) => (registro(r, 'serie').tipo = marcador)),
      com((r) => (r.exportado_em = marcador)),
      `{"formato":"${marcador}"}`,
    ];
    for (const texto of textos) expect(erroDe(texto)).not.toContain(marcador);
  });

  it('o resultado é feito de objetos novos, sem campos além dos conhecidos', () => {
    const backup = analisarBackup(JSON.stringify(backupBruto()), AGORA);
    const treino = primeiro(backup.tabelas.treino);
    expect(Object.getPrototypeOf(treino)).toBe(Object.prototype);
    expect(Object.keys(treino)).toEqual(['id', 'atualizado_em', 'excluido', 'nome', 'dias_semana', 'observacao']);
  });
});

describe('migração de backups antigos', () => {
  /** Formato 1 hipotético em que treino tinha `dias` em vez de `dias_semana`. */
  const antigo = (): string =>
    com((r) => {
      r.versao = 1;
      for (const t of r.tabelas.treino ?? []) {
        t.dias = t.dias_semana;
        delete t.dias_semana;
      }
    });
  const renomear: MigracaoBackup = (raiz) => {
    const tabelas = raiz.tabelas as Bruto['tabelas'];
    return {
      ...raiz,
      tabelas: {
        ...tabelas,
        treino: (tabelas.treino ?? []).map(({ dias, ...resto }) => ({ ...resto, dias_semana: dias })),
      },
    };
  };

  it('converte versão por versão até a atual e valida no formato atual', () => {
    const backup = analisarBackup(antigo(), AGORA, { versaoAtual: 2, migracoes: { 1: renomear } });
    expect(backup.versao_original).toBe(1);
    expect(primeiro(backup.tabelas.treino).dias_semana).toEqual([1, 4]);
  });

  it('sem migração registrada para uma versão: mensagem clara', () => {
    expect(() => analisarBackup(antigo(), AGORA, { versaoAtual: 2, migracoes: {} })).toThrow(
      'Não há como converter backups do formato 1.',
    );
  });

  it('migrarBackup encadeia as migrações e marca a versão', () => {
    const passos: number[] = [];
    const passo =
      (n: number): MigracaoBackup =>
      (raiz) => {
        passos.push(n);
        expect(raiz.versao).toBe(n);
        return { ...raiz };
      };
    const final = migrarBackup({ versao: 1 }, 1, 3, { 1: passo(1), 2: passo(2) });
    expect(passos).toEqual([1, 2]);
    expect(final.versao).toBe(3);
    expect(migrarBackup({ versao: 3 }, 3, 3, {})).toEqual({ versao: 3 });
  });
});
