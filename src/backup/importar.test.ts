import { describe, expect, it, vi } from 'vitest';
import { AGORA, amostra, backupBruto, bancoDeTeste, id, primeiro } from '../test/dados';
import { aguardar, emTransacao } from '../dados/banco';
import { ErroValidacao, MAX_REGISTROS } from '../dados/esquema';
import { ErroIntegridade, atualizar, atualizarConfig, criar, excluir, lerConfig, listarAtivos, obter } from '../dados/repositorio';
import type { ConteudoTabelas, RegistroBase, Serie, Treino } from '../dados/tipos';
import { montarBackup } from './exportar';
import { TAMANHO_MAXIMO_BYTES } from './formato';
import { compararVersoes, juntar, lerArquivo, substituirTudo } from './importar';
import { analisarBackup, type BackupValidado } from './validar';

const backupDe = (tabelas: ConteudoTabelas = amostra()): BackupValidado => ({
  versao_original: 1,
  exportado_em: AGORA.toISOString(),
  tabelas,
});

const semConfig = (tabelas: ConteudoTabelas): Partial<ConteudoTabelas> => {
  const copia: Partial<ConteudoTabelas> = { ...tabelas };
  delete copia.config;
  return copia;
};

function aguardarContagem(db: IDBDatabase, tabela: 'treino'): Promise<number> {
  return emTransacao(db, tabela, 'readonly', (tx) => aguardar(tx.objectStore(tabela).count()));
}

async function conteudo(db: IDBDatabase): Promise<ConteudoTabelas> {
  return (await montarBackup(db, AGORA)).tabelas;
}

describe('lerArquivo', () => {
  it('lê o texto de um arquivo normal', async () => {
    expect(await lerArquivo(new File(['{"a":1}'], 'b.json'))).toBe('{"a":1}');
  });

  it('recusa arquivo grande demais ANTES de ler', async () => {
    const text = vi.fn(() => Promise.resolve(''));
    const falso = { size: TAMANHO_MAXIMO_BYTES + 1, text } as unknown as Blob;
    await expect(lerArquivo(falso)).rejects.toThrow(/grande demais/);
    expect(text).not.toHaveBeenCalled();
  });

  it('recusa arquivo vazio', async () => {
    await expect(lerArquivo(new File([], 'b.json'))).rejects.toThrow('O arquivo está vazio.');
  });

  it('confere o tamanho de novo no texto lido', async () => {
    const falso = { size: 10, text: () => Promise.resolve(' '.repeat(TAMANHO_MAXIMO_BYTES + 1)) } as unknown as Blob;
    await expect(lerArquivo(falso)).rejects.toThrow(ErroValidacao);
  });
});

describe('compararVersoes', () => {
  const base = primeiro(amostra().treino);
  it('mais recente vence', () => {
    const novo = { ...base, atualizado_em: '2026-12-02T00:00:00.000Z' };
    expect(compararVersoes(novo, base)).toBeGreaterThan(0);
    expect(compararVersoes(base, novo)).toBeLessThan(0);
  });

  it('empate: exclusão vence; depois, a serialização maior; idênticos = 0', () => {
    const excluido = { ...base, excluido: true };
    expect(compararVersoes(excluido, base)).toBeGreaterThan(0);
    expect(compararVersoes(base, excluido)).toBeLessThan(0);
    const b = { ...base, nome: 'Upper B' };
    expect(compararVersoes(b, base)).toBeGreaterThan(0);
    expect(compararVersoes(base, b)).toBeLessThan(0);
    // A ordem dos campos não muda o resultado.
    const reordenado = Object.fromEntries(Object.entries(base).reverse()) as unknown as RegistroBase;
    expect(compararVersoes(reordenado, base)).toBe(0);
  });
});

describe('Substituir tudo', () => {
  it('apaga o que havia e carrega o backup, mantendo a config deste aparelho', async () => {
    const db = await bancoDeTeste();
    const antigo = await criar(db, 'treino', { nome: 'Antigo', dias_semana: [], observacao: null }, AGORA);
    const configAntes = await lerConfig(db);

    const gravados = await substituirTudo(db, backupDe(), AGORA);

    expect(gravados).toBe(13);
    expect(await obter(db, 'treino', antigo.id)).toBeUndefined();
    expect(semConfig(await conteudo(db))).toEqual(semConfig(amostra()));
    const config = await lerConfig(db);
    expect(config).toMatchObject({
      id: configAntes.id,
      versao_esquema: configAntes.versao_esquema,
      ultimo_backup_em: configAntes.ultimo_backup_em,
      lembrete_dias: 10,
    });
    db.close();
  });

  it('não mexe na config se o lembrete do arquivo for igual ou não vier config', async () => {
    const db = await bancoDeTeste();
    const antes = await lerConfig(db);
    const tabelas = amostra();
    tabelas.config = [
      { ...primeiro(tabelas.config), lembrete_dias: antes.lembrete_dias, lembrete_atualizado_em: antes.lembrete_atualizado_em },
    ];
    await substituirTudo(db, backupDe(tabelas), AGORA);
    expect(await lerConfig(db)).toEqual(antes);
    await substituirTudo(db, backupDe({ ...amostra(), config: [] }), AGORA);
    expect(await lerConfig(db)).toEqual(antes);
    db.close();
  });

  it('datas de edição no futuro (relógio adiantado no outro aparelho) viram agora', async () => {
    const db = await bancoDeTeste();
    const futuro = '2026-12-13T06:00:00.000Z'; // dentro da tolerância de 24 h
    const tabelas = amostra();
    tabelas.treino = [{ ...primeiro(tabelas.treino), atualizado_em: futuro }];
    tabelas.config = [{ ...primeiro(tabelas.config), lembrete_atualizado_em: futuro }];
    await substituirTudo(db, backupDe(tabelas), AGORA);
    expect(await obter(db, 'treino', id(3))).toMatchObject({ atualizado_em: AGORA.toISOString() });
    expect((await lerConfig(db)).lembrete_atualizado_em).toBe(AGORA.toISOString());
    db.close();
  });

  it('é atômico: um erro no meio não deixa nada pela metade', async () => {
    const db = await bancoDeTeste();
    await substituirTudo(db, backupDe(), AGORA);
    const antes = await conteudo(db);
    const quebrado = amostra();
    quebrado.serie = [{ sem: 'id' } as unknown as Serie];
    await expect(substituirTudo(db, backupDe(quebrado), AGORA)).rejects.toBeDefined();
    expect(await conteudo(db)).toEqual(antes);
    db.close();
  });

  it('falha clara se o aparelho não tiver config', async () => {
    const db = await bancoDeTeste();
    await emTransacao(db, 'config', 'readwrite', (tx) => aguardar(tx.objectStore('config').clear()));
    await expect(substituirTudo(db, backupDe(), AGORA)).rejects.toThrow('Configuração do aparelho não encontrada');
    db.close();
  });
});

describe('Juntar', () => {
  it('soma o que só existe em um dos lados', async () => {
    const db = await bancoDeTeste();
    const local = await criar(db, 'treino', { nome: 'Só aqui', dias_semana: [], observacao: null }, AGORA);
    const gravados = await juntar(db, backupDe());
    expect(gravados).toBe(13);
    const treinos = await listarAtivos(db, 'treino');
    expect(treinos).toHaveLength(2);
    expect(treinos).toContainEqual(local);
    db.close();
  });

  it('por id, vale o atualizado_em mais recente, nos dois sentidos', async () => {
    const db = await bancoDeTeste();
    await substituirTudo(db, backupDe(), AGORA);
    // Local mais novo no treino; arquivo mais novo no exercício.
    await atualizar(db, 'treino', id(3), { nome: 'Editado aqui' }, AGORA);
    const tabelas = amostra();
    tabelas.treino = [{ ...primeiro(tabelas.treino), nome: 'Editado lá', atualizado_em: '2026-12-05T00:00:00.000Z' }];
    tabelas.exercicio = [{ ...primeiro(tabelas.exercicio), nome: 'Supino inclinado', atualizado_em: '2026-12-05T00:00:00.000Z' }];

    const gravados = await juntar(db, backupDe(tabelas));
    expect(gravados).toBe(1);
    expect(await obter(db, 'treino', id(3))).toMatchObject({ nome: 'Editado aqui' });
    expect(await obter(db, 'exercicio', id(1))).toMatchObject({ nome: 'Supino inclinado' });
    db.close();
  });

  it('propaga exclusões e não ressuscita o que foi excluído aqui', async () => {
    const db = await bancoDeTeste();
    await substituirTudo(db, backupDe(), AGORA);
    await excluir(db, 'peso_corporal', id(8), AGORA);
    const tabelas = amostra();
    tabelas.medida = [{ ...primeiro(tabelas.medida), excluido: true, atualizado_em: '2026-12-05T00:00:00.000Z' }];
    await juntar(db, backupDe(tabelas));
    expect(await obter(db, 'peso_corporal', id(8))).toMatchObject({ excluido: true });
    expect(await obter(db, 'medida', id(9))).toMatchObject({ excluido: true });
    db.close();
  });

  it('empate é determinístico: juntar A em B e B em A dá o mesmo resultado', async () => {
    const a = amostra();
    const b = amostra();
    b.treino = [{ ...primeiro(b.treino), nome: 'Upper B' }]; // mesmo atualizado_em
    b.medida = [{ ...primeiro(b.medida), excluido: true }]; // mesmo atualizado_em

    const dbA = await bancoDeTeste();
    await substituirTudo(dbA, backupDe(a), AGORA);
    await juntar(dbA, backupDe(b));
    const dbB = await bancoDeTeste();
    await substituirTudo(dbB, backupDe(b), AGORA);
    await juntar(dbB, backupDe(a));

    expect(semConfig(await conteudo(dbA))).toEqual(semConfig(await conteudo(dbB)));
    expect(await obter(dbA, 'treino', id(3))).toMatchObject({ nome: 'Upper B' });
    expect(await obter(dbA, 'medida', id(9))).toMatchObject({ excluido: true });
    dbA.close();
    dbB.close();
  });

  it('idempotente: juntar o mesmo backup de novo não grava nada', async () => {
    const db = await bancoDeTeste();
    await juntar(db, backupDe());
    expect(await juntar(db, backupDe())).toBe(0);
    db.close();
  });

  it('config: lembrete do arquivo só se a data DELE for mais recente (empate: menor prazo)', async () => {
    const db = await bancoDeTeste(); // config local criada em AGORA, lembrete 7
    const local = await lerConfig(db);
    const cfg = (lembrete_dias: number, lembrete_atualizado_em: string) => {
      const t = amostra();
      t.config = [{ ...primeiro(t.config), lembrete_dias, lembrete_atualizado_em, atualizado_em: lembrete_atualizado_em }];
      return backupDe(t);
    };
    const depois = new Date(AGORA.getTime() + 60_000);
    await juntar(db, cfg(30, '2026-12-01T00:00:00.000Z'), depois); // mais antiga
    expect(await lerConfig(db)).toEqual(local);
    await juntar(db, cfg(30, local.lembrete_atualizado_em), depois); // empate, prazo maior
    expect(await lerConfig(db)).toEqual(local);
    await juntar(db, cfg(3, local.lembrete_atualizado_em), depois); // empate, prazo menor
    expect(await lerConfig(db)).toMatchObject({ id: local.id, lembrete_dias: 3 });
    await juntar(db, cfg(14, '2026-12-12T12:00:30.000Z'), depois); // mais nova
    expect(await lerConfig(db)).toMatchObject({
      id: local.id,
      lembrete_dias: 14,
      lembrete_atualizado_em: '2026-12-12T12:00:30.000Z',
      versao_esquema: local.versao_esquema,
      ultimo_backup_em: local.ultimo_backup_em,
    });
    await juntar(db, backupDe({ ...amostra(), config: [] }), depois);
    expect((await lerConfig(db)).lembrete_dias).toBe(14);
    db.close();
  });

  it('config: gravar ultimo_backup_em aqui não faz o lembrete daqui vencer', async () => {
    const db = await bancoDeTeste(); // lembrete local 7, definido em AGORA
    const depois = new Date(AGORA.getTime() + 120_000);
    // Backup exportado depois: atualizado_em da config local fica mais novo...
    await atualizarConfig(db, { ultimo_backup_em: depois.toISOString() }, depois);
    // ...mas a preferência do outro aparelho foi escolhida depois da daqui.
    const t = amostra();
    t.config = [{ ...primeiro(t.config), lembrete_dias: 21, lembrete_atualizado_em: '2026-12-12T12:01:00.000Z' }];
    await juntar(db, backupDe(t), depois);
    expect(await lerConfig(db)).toMatchObject({ lembrete_dias: 21, ultimo_backup_em: depois.toISOString() });
    db.close();
  });

  it('data de edição no futuro não vence uma edição de verdade feita depois', async () => {
    const db = await bancoDeTeste();
    await substituirTudo(db, backupDe(), AGORA);
    // Aparelho com relógio 18 h adiantado: a edição dele chega "no futuro" e vira AGORA.
    const adiantado = amostra();
    adiantado.treino = [{ ...primeiro(adiantado.treino), nome: 'Relógio adiantado', atualizado_em: '2026-12-13T06:00:00.000Z' }];
    await juntar(db, backupDe(adiantado), AGORA);
    expect(await obter(db, 'treino', id(3))).toMatchObject({ nome: 'Relógio adiantado', atualizado_em: AGORA.toISOString() });
    // Uma hora depois, outro aparelho (relógio certo) edita: essa edição, mais nova de verdade, vence.
    const umaHora = new Date(AGORA.getTime() + 3_600_000);
    const certo = amostra();
    certo.treino = [{ ...primeiro(certo.treino), nome: 'Edição real', atualizado_em: umaHora.toISOString() }];
    await juntar(db, backupDe(certo), umaHora);
    expect(await obter(db, 'treino', id(3))).toMatchObject({ nome: 'Edição real' });
    db.close();
  });

  it('demais instantes no futuro também viram agora, mantendo fim >= início', async () => {
    const db = await bancoDeTeste();
    const futuro = '2026-12-13T06:00:00.000Z';
    const maisFuturo = '2026-12-13T07:00:00.000Z';
    const t = amostra();
    t.sessao = [{ ...primeiro(t.sessao), inicio: futuro, fim: maisFuturo }];
    t.serie = t.serie.map((s) => ({ ...s, feita_em: futuro }));
    t.calibracao_musculo = [{ ...primeiro(t.calibracao_musculo), ultimo_ajuste_em: futuro }];
    await juntar(db, backupDe(t), AGORA);
    const agora = AGORA.toISOString();
    const sessao = await obter(db, 'sessao', id(5));
    expect(sessao).toMatchObject({ inicio: agora, fim: agora });
    expect(await obter(db, 'serie', id(7))).toMatchObject({ feita_em: agora });
    expect((await listarAtivos(db, 'calibracao_musculo'))[0]).toMatchObject({ ultimo_ajuste_em: agora });
    db.close();
  });

  it('reimportar o mesmo arquivo com datas no futuro não regrava nada', async () => {
    const db = await bancoDeTeste();
    const t = amostra();
    t.treino = [{ ...primeiro(t.treino), atualizado_em: '2026-12-13T06:00:00.000Z' }];
    expect(await juntar(db, backupDe(t), AGORA)).toBe(13);
    // Mais tarde, o mesmo arquivo: a data do arquivo (cortada para o novo agora) é maior, mas o conteúdo é igual.
    expect(await juntar(db, backupDe(t), new Date(AGORA.getTime() + 3_600_000))).toBe(0);
    expect(await obter(db, 'treino', id(3))).toMatchObject({ atualizado_em: AGORA.toISOString() });
    db.close();
  });

  it('reimportar com inicio, fim, feita_em e ultimo_ajuste_em no futuro não regrava nada', async () => {
    const db = await bancoDeTeste();
    const futuro = '2026-12-13T06:00:00.000Z';
    const t = amostra();
    t.sessao = [{ ...primeiro(t.sessao), inicio: futuro, fim: futuro }];
    t.serie = t.serie.map((s) => ({ ...s, feita_em: futuro }));
    t.calibracao_musculo = [{ ...primeiro(t.calibracao_musculo), ultimo_ajuste_em: futuro }];
    expect(await juntar(db, backupDe(t), AGORA)).toBe(13);
    const umaHora = new Date(AGORA.getTime() + 3_600_000);
    expect(await juntar(db, backupDe(t), umaHora)).toBe(0);
    expect(await obter(db, 'sessao', id(5))).toMatchObject({ inicio: AGORA.toISOString() });
    // Uma mudança de verdade em outro campo continua entrando.
    const editado = { ...t, sessao: [{ ...primeiro(t.sessao), sono: 1 as const, atualizado_em: '2026-12-05T00:00:00.000Z' }] };
    expect(await juntar(db, backupDe(editado), umaHora)).toBe(1);
    expect(await obter(db, 'sessao', id(5))).toMatchObject({ sono: 1, inicio: umaHora.toISOString() });
    db.close();
  });

  it('recusa sem gravar nada se alguma tabela passar do limite (existentes + ids novos)', async () => {
    const db = await bancoDeTeste();
    const treino = (n: number): Treino => ({ id: id(n), atualizado_em: '2026-12-01T10:00:00.000Z', excluido: false, nome: `T${String(n)}`, dias_semana: [], observacao: null });
    const locais = Array.from({ length: 150 }, (_, i) => treino(1000 + i));
    await emTransacao(db, 'treino', 'readwrite', async (tx) => {
      for (const t of locais) await aguardar(tx.objectStore('treino').put(t));
    });
    const antes = await conteudo(db);
    // 150 aqui + id(3) + 50 novos = 201: passa do máximo de 200.
    const demais = amostra();
    demais.treino = [...demais.treino, ...Array.from({ length: 50 }, (_, i) => treino(2000 + i))];
    expect(MAX_REGISTROS.treino).toBe(200);
    const recusa = juntar(db, backupDe(demais), AGORA);
    await expect(recusa).rejects.toThrow(ErroIntegridade);
    await expect(recusa).rejects.toThrow(
      'Juntar passaria do limite de registros: Treinos ficaria com 201 (máximo 200). Os excluídos também contam. Nada foi gravado; use Substituir tudo ou importe um backup menor.',
    );
    expect(await conteudo(db)).toEqual(antes);
    // Ids que já existem aqui não contam como novos: 150 + id(3) + 49 = 200 cabe.
    const cabe = amostra();
    cabe.treino = [...cabe.treino, ...locais.slice(0, 100), ...Array.from({ length: 49 }, (_, i) => treino(2000 + i))];
    expect(await juntar(db, backupDe(cabe), AGORA)).toBe(13 + 49);
    expect(await aguardarContagem(db, 'treino')).toBe(200);
    db.close();
  });

  it('dois aparelhos criando a prioridade do mesmo músculo: um registro só', async () => {
    const celularA = await bancoDeTeste();
    const celularB = await bancoDeTeste();
    const dados = { musculo: 'costas', nivel: 'foco', meta_semanal: 10, mvr: null, teto_sessao: 6 } as const;
    await criar(celularA, 'musculo_prioridade', dados, AGORA);
    await criar(celularB, 'musculo_prioridade', { ...dados, nivel: 'manutencao', meta_semanal: 4 }, new Date(AGORA.getTime() + 1000));
    await criar(celularB, 'calibracao_musculo', { musculo: 'costas', meia_vida_h: 30, ultimo_ajuste_em: null, sinais_pendentes: [] }, AGORA);
    await criar(celularA, 'calibracao_musculo', { musculo: 'costas', meia_vida_h: 33, ultimo_ajuste_em: null, sinais_pendentes: [] }, AGORA);

    const doB = analisarBackup(JSON.stringify(await montarBackup(celularB, AGORA)), new Date(AGORA.getTime() + 2000));
    await juntar(celularA, doB, new Date(AGORA.getTime() + 2000));
    const prioridades = await listarAtivos(celularA, 'musculo_prioridade');
    expect(prioridades).toHaveLength(1);
    expect(prioridades[0]).toMatchObject({ musculo: 'costas', nivel: 'manutencao' }); // a edição mais recente
    expect(await listarAtivos(celularA, 'calibracao_musculo')).toHaveLength(1);
    celularA.close();
    celularB.close();
  });

  it('é atômico: um erro no meio não deixa nada pela metade', async () => {
    const db = await bancoDeTeste();
    await substituirTudo(db, backupDe(), AGORA);
    const antes = await conteudo(db);
    const quebrado = amostra();
    quebrado.treino = [{ ...primeiro(quebrado.treino), nome: 'Novo', atualizado_em: '2026-12-05T00:00:00.000Z' }];
    quebrado.serie = [{ sem: 'id' } as unknown as Serie];
    await expect(juntar(db, backupDe(quebrado))).rejects.toBeDefined();
    expect(await conteudo(db)).toEqual(antes);
    db.close();
  });
});

describe('ida e volta: exportar → importar sem perda', () => {
  async function aparelhoComDados(): Promise<IDBDatabase> {
    const db = await bancoDeTeste();
    await substituirTudo(db, backupDe(), AGORA);
    const ex = await criar(db, 'exercicio', {
      catalogo_id: 'cat-123',
      nome: 'Cadeira extensora',
      equipamento: 'maquina',
      estabilidade: 'alta',
      incremento_kg: 5,
      musculos_principais: ['quadriceps'],
      musculos_secundarios: [],
    }, AGORA);
    await criar(db, 'serie', {
      sessao_id: id(5),
      exercicio_id: ex.id,
      tipo: 'valida',
      peso_kg: 62.5,
      reps: 10,
      rir: 1,
      feita_em: '2026-12-11T09:40:00.000Z',
    }, AGORA);
    await excluir(db, 'medida', id(9), AGORA);
    return db;
  }

  async function idaEVolta(origem: IDBDatabase): Promise<BackupValidado> {
    const texto = JSON.stringify(await montarBackup(origem, AGORA));
    return analisarBackup(texto, AGORA);
  }

  it('Substituir tudo reproduz todas as tabelas, inclusive excluídos', async () => {
    const origem = await aparelhoComDados();
    const destino = await bancoDeTeste();
    await substituirTudo(destino, await idaEVolta(origem), AGORA);
    expect(semConfig(await conteudo(destino))).toEqual(semConfig(await conteudo(origem)));
    origem.close();
    destino.close();
  });

  it('Juntar num aparelho vazio reproduz todas as tabelas', async () => {
    const origem = await aparelhoComDados();
    const destino = await bancoDeTeste();
    await juntar(destino, await idaEVolta(origem));
    expect(semConfig(await conteudo(destino))).toEqual(semConfig(await conteudo(origem)));
    origem.close();
    destino.close();
  });

  it('o backup bruto de exemplo também faz a ida e volta', async () => {
    const destino = await bancoDeTeste();
    await substituirTudo(destino, analisarBackup(JSON.stringify(backupBruto()), AGORA), AGORA);
    expect(semConfig(await conteudo(destino))).toEqual(semConfig(amostra()));
    destino.close();
  });
});
