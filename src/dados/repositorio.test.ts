import { describe, expect, it } from 'vitest';
import { AGORA, bancoDeTeste } from '../test/dados';
import { ErroValidacao } from './esquema';
import {
  ErroIntegridade,
  RegistroDuplicado,
  RegistroNaoEncontrado,
  atualizar,
  atualizarConfig,
  contarAtivos,
  criar,
  excluir,
  lerConfig,
  listarAtivos,
  obter,
  pertoDoLimite,
} from './repositorio';
import { aguardar, emTransacao } from './banco';
import { MAX_REGISTROS, idDoMusculo } from './esquema';
import { id } from '../test/dados';

const depois = (ms: number) => new Date(AGORA.getTime() + ms);

describe('repositório', () => {
  it('criar preenche id, atualizado_em e excluido', async () => {
    const db = await bancoDeTeste();
    const treino = await criar(db, 'treino', { nome: 'Lower B', dias_semana: [2, 5], observacao: null }, AGORA);
    expect(treino.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(treino).toMatchObject({ atualizado_em: AGORA.toISOString(), excluido: false, nome: 'Lower B' });
    expect(await obter(db, 'treino', treino.id)).toEqual(treino);
    db.close();
  });

  it('criar valida pelo mesmo esquema do backup (e não grava o inválido)', async () => {
    const db = await bancoDeTeste();
    await expect(criar(db, 'treino', { nome: '', dias_semana: [], observacao: null })).rejects.toThrow(ErroValidacao);
    const comExtra = { nome: 'A', dias_semana: [], extra: 1 } as unknown as { nome: string; dias_semana: [], observacao: null };
    await expect(criar(db, 'treino', comExtra)).rejects.toThrow('campo desconhecido');
    expect(await listarAtivos(db, 'treino')).toEqual([]);
    db.close();
  });

  it('atualizar muda os campos e o atualizado_em, mantendo id', async () => {
    const db = await bancoDeTeste();
    const t = await criar(db, 'treino', { nome: 'A', dias_semana: [], observacao: null }, AGORA);
    const novo = await atualizar(db, 'treino', t.id, { nome: 'Upper A' }, depois(5000));
    expect(novo).toEqual({ ...t, nome: 'Upper A', atualizado_em: depois(5000).toISOString() });
    expect(await obter(db, 'treino', t.id)).toEqual(novo);
    db.close();
  });

  it('atualizado_em nunca anda para trás, mesmo com o relógio atrasado', async () => {
    const db = await bancoDeTeste();
    const t = await criar(db, 'treino', { nome: 'A', dias_semana: [], observacao: null }, AGORA);
    const novo = await atualizar(db, 'treino', t.id, { nome: 'B' }, depois(-60_000));
    expect(Date.parse(novo.atualizado_em)).toBe(AGORA.getTime() + 1);
    db.close();
  });

  it('relógio que voltou mais de 24 h: editar e excluir continuam possíveis', async () => {
    const db = await bancoDeTeste();
    const t = await criar(db, 'treino', { nome: 'A', dias_semana: [], observacao: null }, AGORA);
    const tresDiasAntes = depois(-3 * 24 * 3_600_000);
    const editado = await atualizar(db, 'treino', t.id, { nome: 'B' }, tresDiasAntes);
    expect(editado).toMatchObject({ nome: 'B', atualizado_em: depois(1).toISOString() });
    await excluir(db, 'treino', t.id, tresDiasAntes);
    expect(await obter(db, 'treino', t.id)).toMatchObject({ excluido: true, atualizado_em: depois(2).toISOString() });
    // A tolerância continua de 24 h, agora a partir do novo atualizado_em.
    const p = await criar(db, 'peso_corporal', { data: '2026-12-12', kg: 80 }, AGORA);
    await expect(atualizar(db, 'peso_corporal', p.id, { data: '2026-12-14' }, tresDiasAntes)).rejects.toThrow(
      'data no futuro',
    );
    db.close();
  });

  it('atualizar inválido não altera o registro', async () => {
    const db = await bancoDeTeste();
    const t = await criar(db, 'treino', { nome: 'A', dias_semana: [], observacao: null }, AGORA);
    await expect(atualizar(db, 'treino', t.id, { dias_semana: [9 as 0], observacao: null })).rejects.toThrow(ErroValidacao);
    expect(await obter(db, 'treino', t.id)).toEqual(t);
    db.close();
  });

  it('excluir é lógico: some da lista de ativos, mas continua no banco', async () => {
    const db = await bancoDeTeste();
    const a = await criar(db, 'peso_corporal', { data: '2026-12-10', kg: 82 }, AGORA);
    const b = await criar(db, 'peso_corporal', { data: '2026-12-11', kg: 81.5 }, AGORA);
    await excluir(db, 'peso_corporal', a.id, depois(1000));
    expect(await listarAtivos(db, 'peso_corporal')).toEqual([b]);
    expect(await obter(db, 'peso_corporal', a.id)).toMatchObject({ excluido: true, atualizado_em: depois(1000).toISOString() });
    db.close();
  });

  it('atualizar ou excluir registro inexistente ou excluído falha', async () => {
    const db = await bancoDeTeste();
    await expect(excluir(db, 'treino', crypto.randomUUID())).rejects.toThrow(RegistroNaoEncontrado);
    const t = await criar(db, 'treino', { nome: 'A', dias_semana: [], observacao: null });
    await excluir(db, 'treino', t.id);
    await expect(atualizar(db, 'treino', t.id, { nome: 'B' })).rejects.toThrow(RegistroNaoEncontrado);
    db.close();
  });

  it('prioridade e calibração: um registro por músculo, com id fixo', async () => {
    const db = await bancoDeTeste();
    const dados = { musculo: 'peito', nivel: 'foco', meta_semanal: 10, mvr: null, teto_sessao: 6 } as const;
    const p = await criar(db, 'musculo_prioridade', dados, AGORA);
    expect(p.id).toBe(idDoMusculo('musculo_prioridade', 'peito'));
    await expect(criar(db, 'musculo_prioridade', { ...dados, nivel: 'manutencao' })).rejects.toThrow(RegistroDuplicado);
    // Trocar o músculo quebraria o id fixo: recusado.
    await expect(atualizar(db, 'musculo_prioridade', p.id, { musculo: 'costas' })).rejects.toThrow(
      'deve ser o id fixo do músculo',
    );
    // Excluído e criado de novo: reativa o mesmo registro, com data nova.
    await excluir(db, 'musculo_prioridade', p.id, depois(1000));
    const de_novo = await criar(db, 'musculo_prioridade', { ...dados, meta_semanal: 12 }, depois(2000));
    expect(de_novo).toMatchObject({ id: p.id, excluido: false, meta_semanal: 12, atualizado_em: depois(2000).toISOString() });
    expect(await listarAtivos(db, 'musculo_prioridade')).toEqual([de_novo]);
    db.close();
  });

  it('músculo inválido numa tabela por músculo: erro de validação, nada gravado', async () => {
    const db = await bancoDeTeste();
    const ruim = { musculo: 'pescoco', meia_vida_h: 30, ultimo_ajuste_em: null, sinais_pendentes: [] } as unknown as {
      musculo: 'peito';
      meia_vida_h: number;
      ultimo_ajuste_em: null;
      sinais_pendentes: [];
    };
    await expect(criar(db, 'calibracao_musculo', ruim)).rejects.toThrow(ErroValidacao);
    expect(await listarAtivos(db, 'calibracao_musculo')).toEqual([]);
    db.close();
  });

  it('a config não passa pelas funções genéricas (só pelo tipo)', () => {
    const tipoApenas = (db: IDBDatabase) => {
      // @ts-expect-error -- a config tem API própria (atualizarConfig)
      void excluir(db, 'config', 'x');
    };
    expect(tipoApenas).toBeTypeOf('function');
  });

  it('recusa referência para registro inexistente, ao criar e ao atualizar (nada gravado)', async () => {
    const db = await bancoDeTeste();
    const treino = await criar(db, 'treino', { nome: 'A', dias_semana: [], observacao: null }, AGORA);
    const sessaoDados = {
      treino_id: id(99),
      inicio: AGORA.toISOString(),
      fim: null,
      sono: null,
      energia: null,
      estresse: null,
      dor_articular: null,
      reduzir_5: false,
      pulou_checkin: true,
      so_cansaco: null,
    };
    await expect(criar(db, 'sessao', sessaoDados, AGORA)).rejects.toThrow(
      new ErroIntegridade('sessao.treino_id aponta para um registro inexistente em treino'),
    );
    expect(await listarAtivos(db, 'sessao')).toEqual([]);
    const sessao = await criar(db, 'sessao', { ...sessaoDados, treino_id: treino.id }, AGORA);
    await expect(atualizar(db, 'sessao', sessao.id, { treino_id: id(98) })).rejects.toThrow(ErroIntegridade);
    expect(await obter(db, 'sessao', sessao.id)).toEqual(sessao);
    // Referência para registro excluído continua valendo (o backup também aceita).
    await excluir(db, 'treino', treino.id, AGORA);
    await expect(atualizar(db, 'sessao', sessao.id, { pulou_checkin: false }, depois(1))).resolves.toMatchObject({
      pulou_checkin: false,
    });
    db.close();
  });

  it('recusa passar do máximo de registros da tabela, contando os excluídos', async () => {
    const db = await bancoDeTeste();
    const maximo = MAX_REGISTROS.treino;
    await emTransacao(db, 'treino', 'readwrite', async (tx) => {
      const store = tx.objectStore('treino');
      for (let i = 1; i < maximo; i++) store.put({ id: id(i), excluido: true });
      await aguardar(store.count());
    });
    const ultimo = await criar(db, 'treino', { nome: 'Último', dias_semana: [], observacao: null }, AGORA);
    await expect(criar(db, 'treino', { nome: 'Um a mais', dias_semana: [], observacao: null }, AGORA)).rejects.toThrow(
      `Limite de ${String(maximo)} registros em treino atingido (os excluídos também contam).`,
    );
    // Atualizar o que já existe continua permitido.
    await expect(atualizar(db, 'treino', ultimo.id, { nome: 'Renomeado' }, depois(1))).resolves.toBeDefined();
    db.close();
  });

  it('pertoDoLimite lista as tabelas a partir de 90% do máximo', async () => {
    const db = await bancoDeTeste();
    expect(await pertoDoLimite(db)).toEqual([]);
    const noventa = Math.ceil(MAX_REGISTROS.treino * 0.9);
    await emTransacao(db, 'treino', 'readwrite', async (tx) => {
      const store = tx.objectStore('treino');
      for (let i = 1; i <= noventa; i++) store.put({ id: id(i), excluido: false });
      await aguardar(store.count());
    });
    expect(await pertoDoLimite(db)).toEqual([{ tabela: 'treino', usados: noventa, maximo: MAX_REGISTROS.treino }]);
    expect(await pertoDoLimite(db, 0.95)).toEqual([]);
    // A config (sempre 1 de 1) não entra.
    expect(await pertoDoLimite(db, 1)).toEqual([]);
    db.close();
  });

  it('contarAtivos conta só os não excluídos, por tabela', async () => {
    const db = await bancoDeTeste();
    const a = await criar(db, 'treino', { nome: 'A', dias_semana: [], observacao: null });
    await criar(db, 'treino', { nome: 'B', dias_semana: [], observacao: null });
    await excluir(db, 'treino', a.id);
    const contagem = await contarAtivos(db);
    expect(contagem.treino).toBe(1);
    expect(contagem.serie).toBe(0);
    expect(contagem.config).toBe(1);
    db.close();
  });

  it('config: mudar o lembrete dá data própria à preferência; o resto não', async () => {
    const db = await bancoDeTeste();
    const antes = await lerConfig(db);
    const backupFeito = await atualizarConfig(db, { ultimo_backup_em: AGORA.toISOString() }, depois(1000));
    expect(backupFeito.lembrete_atualizado_em).toBe(antes.lembrete_atualizado_em);
    const lembrete = await atualizarConfig(db, { lembrete_dias: 3 }, depois(2000));
    expect(lembrete.lembrete_atualizado_em).toBe(depois(2000).toISOString());
    expect(lembrete.atualizado_em).toBe(depois(2000).toISOString());
    db.close();
  });

  it('config: lê e atualiza só as preferências', async () => {
    const db = await bancoDeTeste();
    const antes = await lerConfig(db);
    const depoisCfg = await atualizarConfig(db, { lembrete_dias: 14, ultimo_backup_em: AGORA.toISOString() }, depois(1));
    expect(depoisCfg).toMatchObject({ id: antes.id, lembrete_dias: 14, ultimo_backup_em: AGORA.toISOString() });
    expect(await lerConfig(db)).toEqual(depoisCfg);
    db.close();
  });

  it('config ausente gera erro claro', async () => {
    const db = await bancoDeTeste();
    await emTransacao(db, 'config', 'readwrite', async (tx) => {
      tx.objectStore('config').clear();
      await Promise.resolve();
    });
    await expect(lerConfig(db)).rejects.toThrow('Configuração não encontrada');
    db.close();
  });
});
