import { describe, expect, it } from 'vitest';
import { montarBackup } from '../../backup/exportar';
import { analisarBackup } from '../../backup/validar';
import json from '../../catalogo/catalogo.json';
import type { EntradaCatalogo } from '../../catalogo/converter';
import type { Tabelas, Treino } from '../../dados/tipos';
import { aguardar, emTransacao } from '../../dados/banco';
import { ID_PERFIL, MAX_REGISTROS, idDoMusculo } from '../../dados/esquema';
import { ErroIntegridade, atualizar, criar, listarAtivos, obter } from '../../dados/repositorio';
import { montarPlano } from '../../regras/plano/montar';
import { EXCLUSAO_FRACA, idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste, id } from '../../test/dados';
import { exercicioNoTreino, registrarSerie } from '../../test/treinos';
import { SEGUNDA } from '../../test/ui';
import {
  adiarNivel,
  lerMontagem,
  lerOferta,
  salvarMontagem,
  subirNivel,
  type Escolhas,
} from './dados';

const catalogo = json as readonly EntradaCatalogo[];
const carregar = () => Promise.resolve(catalogo);
/** Tudo da tabela, inclusive os excluídos. */
const listarTodos = <T>(db: IDBDatabase, tabela: keyof Tabelas): Promise<T[]> =>
  emTransacao(db, tabela, 'readonly', (tx) => aguardar(tx.objectStore(tabela).getAll() as IDBRequest<T[]>));
const DIA = 24 * 60 * 60 * 1000;
const depois = (dias: number) => new Date(SEGUNDA.getTime() + dias * DIA);

const ESCOLHAS: Escolhas = { nivel: 'iniciante', enfases: ['gluteos'], dias_semana: [1, 2, 4, 5], equipamento: 'tanto_faz' };
const planoDe = (e: Escolhas = ESCOLHAS) => montarPlano({ ...e, nivel_plano: 1 }, catalogo);

async function appNovo(): Promise<IDBDatabase> {
  const db = await bancoDeTeste(SEGUNDA);
  await semearTreinos(db, SEGUNDA);
  return db;
}

async function perfil(db: IDBDatabase) {
  const registro = await obter(db, 'perfil', ID_PERFIL);
  if (registro === undefined) throw new Error('sem perfil');
  return registro;
}

const prioridade = (db: IDBDatabase, musculo: Parameters<typeof idDoMusculo>[1]) =>
  obter(db, 'musculo_prioridade', idDoMusculo('musculo_prioridade', musculo));

describe('salvarMontagem num app sem uso', () => {
  it('troca os treinos vazios pelos montados, com exercícios, séries e perfil', async () => {
    const db = await appNovo();
    const plano = planoDe();
    await salvarMontagem(db, ESCOLHAS, plano, SEGUNDA);

    const treinos = await listarAtivos(db, 'treino');
    expect(treinos.map((t) => t.nome).sort()).toEqual(['Lower A', 'Lower B', 'Upper A', 'Upper B']);
    expect(treinos.map((t) => t.id)).not.toContain(idTreinoSemente(0));
    // A exclusão dos vazios é a mais antiga possível: não vence nada no Juntar.
    expect(await obter(db, 'treino', idTreinoSemente(0))).toMatchObject({ excluido: true, atualizado_em: EXCLUSAO_FRACA });

    const linhas = await listarAtivos(db, 'treino_exercicio');
    expect(linhas).toHaveLength(plano.reduce((n, t) => n + t.linhas.length, 0));
    const exercicios = await listarAtivos(db, 'exercicio');
    expect(new Set(exercicios.map((e) => e.catalogo_id)).size).toBe(exercicios.length);

    const salvo = await perfil(db);
    expect(salvo).toMatchObject({ nivel: 'iniciante', nivel_plano: 1, enfases: ['gluteos'], adiado_em: null });
    expect([...salvo.treinos_do_plano].sort()).toEqual(treinos.map((t) => t.id).sort());
  });

  it('o que foi gravado sai no backup e volta na leitura', async () => {
    const db = await appNovo();
    await salvarMontagem(db, ESCOLHAS, planoDe(), SEGUNDA);
    const lido = analisarBackup(JSON.stringify(await montarBackup(db, depois(1))), depois(1));
    expect(lido.tabelas.perfil).toEqual([await perfil(db)]);
    expect(lido.tabelas.treino.filter((t) => t.excluido)).toHaveLength(4);
  });

  it('a ênfase vira Foco e os complementares ficam em Manutenção', async () => {
    const db = await appNovo();
    await salvarMontagem(db, ESCOLHAS, planoDe(), SEGUNDA);
    expect(await prioridade(db, 'gluteos')).toMatchObject({ nivel: 'foco', meta_semanal: 10, teto_sessao: 6 });
    expect(await prioridade(db, 'panturrilha')).toMatchObject({ nivel: 'manutencao', meta_semanal: 3 });
    expect(await prioridade(db, 'peito')).toBeUndefined();
  });
});

describe('salvarMontagem para quem já usa o app', () => {
  async function comUso() {
    const db = await appNovo();
    await exercicioNoTreino(db, idTreinoSemente(0), 'Meu supino');
    return db;
  }

  it('não apaga nem altera nada: os montados entram como treinos novos, com nome livre', async () => {
    const db = await comUso();
    const antes = {
      treino: await listarTodos<Treino>(db, 'treino'),
      exercicio: await listarTodos(db, 'exercicio'),
      linhas: await listarTodos(db, 'treino_exercicio'),
    };
    await salvarMontagem(db, ESCOLHAS, planoDe(), depois(1));
    await salvarMontagem(db, ESCOLHAS, planoDe(), depois(2));

    const treinos = await listarTodos<Treino>(db, 'treino');
    for (const registro of antes.treino) expect(treinos).toContainEqual(registro);
    for (const registro of antes.exercicio) expect(await listarTodos(db, 'exercicio')).toContainEqual(registro);
    for (const registro of antes.linhas) expect(await listarTodos(db, 'treino_exercicio')).toContainEqual(registro);
    const nomes = treinos.filter((t) => !t.excluido).map((t) => t.nome);
    expect(nomes).toContain('Upper A 2');
    expect(nomes).toContain('Upper A 3');
    expect(new Set(nomes).size).toBe(nomes.length);
  });

  it('um treino renomeado, mesmo vazio, já conta como uso', async () => {
    const db = await appNovo();
    const semente = await obter(db, 'treino', idTreinoSemente(1));
    if (semente === undefined) throw new Error('sem semente');
    await atualizar(db, 'treino', semente.id, { nome: 'Pernas da terça' }, depois(1));
    await salvarMontagem(db, ESCOLHAS, planoDe(), depois(2));
    expect((await listarTodos<Treino>(db, 'treino')).every((t) => !t.excluido)).toBe(true);
  });

  it('reaproveita o exercício já cadastrado do catálogo', async () => {
    const db = await appNovo();
    await salvarMontagem(db, ESCOLHAS, planoDe(), SEGUNDA);
    const antes = await listarAtivos(db, 'exercicio');
    await salvarMontagem(db, ESCOLHAS, planoDe(), depois(1));
    expect(await listarAtivos(db, 'exercicio')).toEqual(antes);
  });

  it('com o limite de treinos cheio, não grava nada', async () => {
    const db = await comUso();
    const faltam = MAX_REGISTROS.treino - (await listarTodos<Treino>(db, 'treino')).length - 1;
    await emTransacao(db, 'treino', 'readwrite', async (tx) => {
      for (let i = 0; i < faltam; i++) {
        await aguardar(
          tx.objectStore('treino').put({
            id: id(1000 + i),
            atualizado_em: SEGUNDA.toISOString(),
            excluido: true,
            nome: 'x',
            dias_semana: [],
            observacao: null,
          }),
        );
      }
    });
    await expect(salvarMontagem(db, ESCOLHAS, planoDe(), depois(1))).rejects.toThrow(ErroIntegridade);
    expect(await obter(db, 'perfil', ID_PERFIL)).toBeUndefined();
    expect(await listarAtivos(db, 'exercicio')).toHaveLength(1);
  });
});

describe('montar o próprio e refazer o perfil', () => {
  it('só guarda o perfil e o Foco, sem mexer nos treinos', async () => {
    const db = await appNovo();
    const antes = await listarTodos<Treino>(db, 'treino');
    await salvarMontagem(db, ESCOLHAS, null, SEGUNDA);
    expect(await listarTodos<Treino>(db, 'treino')).toEqual(antes);
    expect(await listarTodos(db, 'exercicio')).toEqual([]);
    expect(await perfil(db)).toMatchObject({ nivel_plano: 1, treinos_do_plano: [] });
    expect(await listarTodos(db, 'musculo_prioridade')).toHaveLength(1);
  });

  it('o que sai da ênfase volta ao padrão do grupo', async () => {
    const db = await appNovo();
    await salvarMontagem(db, { ...ESCOLHAS, enfases: ['gluteos', 'panturrilha'] }, null, SEGUNDA);
    await salvarMontagem(db, { ...ESCOLHAS, enfases: [] }, null, depois(1));
    expect(await prioridade(db, 'gluteos')).toMatchObject({ nivel: 'desenvolvimento', meta_semanal: 8 });
    expect(await prioridade(db, 'panturrilha')).toMatchObject({ nivel: 'manutencao', meta_semanal: 3 });
  });

  it('desmarcar a ênfase não desfaz o Foco que a pessoa já tinha posto', async () => {
    const db = await appNovo();
    await criar(
      db,
      'musculo_prioridade',
      { musculo: 'peito', nivel: 'foco', meta_semanal: 12, mvr: 16, teto_sessao: 5 },
      SEGUNDA,
    );
    const antes = await prioridade(db, 'peito');
    await salvarMontagem(db, { ...ESCOLHAS, enfases: ['peito'] }, planoDe(), depois(1));
    await salvarMontagem(db, { ...ESCOLHAS, enfases: [] }, planoDe(), depois(2));
    expect(await prioridade(db, 'peito')).toEqual(antes);
    expect((await perfil(db)).antes_das_enfases).toEqual([]);
  });

  it('desmarcar a ênfase devolve a Manutenção que a pessoa tinha, com a meta dela', async () => {
    const db = await appNovo();
    await criar(
      db,
      'musculo_prioridade',
      { musculo: 'costas', nivel: 'manutencao', meta_semanal: 4, mvr: null, teto_sessao: 6 },
      SEGUNDA,
    );
    await salvarMontagem(db, { ...ESCOLHAS, enfases: ['costas'] }, null, depois(1));
    expect(await prioridade(db, 'costas')).toMatchObject({ nivel: 'foco', meta_semanal: 10 });
    expect((await perfil(db)).antes_das_enfases).toEqual([{ musculo: 'costas', nivel: 'manutencao', meta_semanal: 4 }]);
    await salvarMontagem(db, { ...ESCOLHAS, enfases: [] }, null, depois(2));
    expect(await prioridade(db, 'costas')).toMatchObject({ nivel: 'manutencao', meta_semanal: 4 });
  });

  it('não troca a prioridade que a pessoa escolheu para um complementar', async () => {
    const db = await appNovo();
    await criar(
      db,
      'musculo_prioridade',
      { musculo: 'panturrilha', nivel: 'desenvolvimento', meta_semanal: 9, mvr: null, teto_sessao: 5 },
      SEGUNDA,
    );
    await salvarMontagem(db, ESCOLHAS, planoDe(), depois(1));
    expect(await prioridade(db, 'panturrilha')).toMatchObject({ nivel: 'desenvolvimento', meta_semanal: 9, teto_sessao: 5 });
  });

  it('com a mesma experiência mantém o nível alcançado; mudando, recomeça por ela', async () => {
    const db = await appNovo();
    await salvarMontagem(db, ESCOLHAS, planoDe(), SEGUNDA);
    await subirNivel(db, 2, catalogo, depois(100));
    const inicio = (await perfil(db)).inicio_nivel;

    await salvarMontagem(db, ESCOLHAS, null, depois(101));
    expect(await perfil(db)).toMatchObject({ nivel_plano: 2, inicio_nivel: inicio });
    expect((await perfil(db)).treinos_do_plano).toHaveLength(4);

    await salvarMontagem(db, { ...ESCOLHAS, nivel: 'avancado' }, null, depois(102));
    expect(await perfil(db)).toMatchObject({ nivel_plano: 3, inicio_nivel: depois(102).toISOString() });
  });
});

describe('próximo nível', () => {
  /** Treino montado e feito uma vez. */
  async function montadoEFeito({ terminado = true } = {}) {
    const db = await appNovo();
    await salvarMontagem(db, ESCOLHAS, planoDe(), SEGUNDA);
    const [treinoId] = (await perfil(db)).treinos_do_plano;
    const [linha] = await listarAtivos(db, 'treino_exercicio');
    if (treinoId === undefined || linha === undefined) throw new Error('sem treino');
    const em = terminado ? depois(1) : depois(100);
    const sessao = await criar(
      db,
      'sessao',
      {
        treino_id: treinoId,
        inicio: em.toISOString(),
        fim: terminado ? em.toISOString() : null,
        sono: null,
        energia: null,
        estresse: null,
        dor_articular: null,
        reduzir_5: false,
        pulou_checkin: true,
        so_cansaco: null,
      },
      em,
    );
    await registrarSerie(db, sessao.id, linha.exercicio_id, 'valida', em);
    return db;
  }

  it('oferece depois de 3 meses, com as trocas; não oferece antes nem no meio do treino', async () => {
    const db = await montadoEFeito();
    expect(await lerOferta(db, await perfil(db), depois(30), carregar)).toBeNull();
    const oferta = await lerOferta(db, await perfil(db), depois(100), carregar);
    expect(oferta).toMatchObject({ nivel: 2, motivo: 'tempo' });
    expect(oferta?.trocas.length).toBeGreaterThan(3);
    expect(oferta?.trocas.every((t) => t.treino !== '' && t.de.m === t.para.m)).toBe(true);

    const emCurso = await montadoEFeito({ terminado: false });
    expect(await lerOferta(emCurso, await perfil(emCurso), depois(100), carregar)).toBeNull();
  });

  it('aceitar troca os exercícios, mantém séries e histórico, e não repete', async () => {
    const db = await montadoEFeito();
    const antes = await listarAtivos(db, 'treino_exercicio');
    const series = await listarTodos(db, 'serie');
    const oferta = await lerOferta(db, await perfil(db), depois(100), carregar);
    await subirNivel(db, 2, catalogo, depois(100));

    const linhas = await listarAtivos(db, 'treino_exercicio');
    const mudadas = linhas.filter((l) => antes.find((a) => a.id === l.id)?.exercicio_id !== l.exercicio_id);
    expect(mudadas.map((l) => l.id).sort()).toEqual(oferta?.trocas.map((t) => t.ligacao_id).sort());
    expect(linhas.map((l) => l.series_planejadas)).toEqual(antes.map((l) => l.series_planejadas));
    expect(await listarTodos(db, 'serie')).toEqual(series);
    expect(await perfil(db)).toMatchObject({ nivel_plano: 2, inicio_nivel: depois(100).toISOString() });

    const depoisDaPrimeira = await listarTodos(db, 'treino_exercicio');
    await subirNivel(db, 2, catalogo, depois(101));
    expect(await listarTodos(db, 'treino_exercicio')).toEqual(depoisDaPrimeira);
  });

  it('nas linhas trocadas a anotação sai; repetições e descanso ficam', async () => {
    const db = await montadoEFeito();
    for (const linha of await listarAtivos(db, 'treino_exercicio')) {
      await atualizar(db, 'treino_exercicio', linha.id, { observacao: 'furo 4', reps_min: 8, reps_max: 12, descanso_s: 90 }, depois(2));
    }
    const oferta = await lerOferta(db, await perfil(db), depois(100), carregar);
    await subirNivel(db, 2, catalogo, depois(100));
    const trocadas = new Set(oferta?.trocas.map((t) => t.ligacao_id));
    for (const linha of await listarAtivos(db, 'treino_exercicio')) {
      expect(linha.observacao).toBe(trocadas.has(linha.id) ? null : 'furo 4');
      expect([linha.reps_min, linha.reps_max, linha.descanso_s]).toEqual([8, 12, 90]);
    }
  });

  it('"Agora não" guarda a resposta e só volta a perguntar depois', async () => {
    const db = await montadoEFeito();
    await adiarNivel(db, depois(100));
    expect(await lerOferta(db, await perfil(db), depois(101), carregar)).toBeNull();
    expect(await lerOferta(db, await perfil(db), depois(130), carregar)).not.toBeNull();
  });

  it('sem perfil não há o que adiar nem subir', async () => {
    const db = await appNovo();
    await adiarNivel(db, SEGUNDA);
    await subirNivel(db, 2, catalogo, SEGUNDA);
    expect((await lerMontagem(db)).perfil).toBeNull();
  });
});
