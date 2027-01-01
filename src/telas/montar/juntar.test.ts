// "Juntar" com os treinos vazios que a montagem tirou, e o Treino de hoje depois dela.
import { describe, expect, it } from 'vitest';
import { montarBackup } from '../../backup/exportar';
import { juntar } from '../../backup/importar';
import { analisarBackup, type BackupValidado } from '../../backup/validar';
import json from '../../catalogo/catalogo.json';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { atualizar, listarAtivos } from '../../dados/repositorio';
import { montarPlano } from '../../regras/plano/montar';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { treinoDaAba } from '../../sessao/hoje';
import { iniciarSessao } from '../../sessao/sessao';
import { bancoDeTeste } from '../../test/dados';
import { exercicioNoTreino } from '../../test/treinos';
import { SEGUNDA } from '../../test/ui';
import { lerInicio } from '../inicio/dados';
import { salvarMontagem, type Escolhas } from './dados';

const catalogo = json as readonly EntradaCatalogo[];
const depois = (dias: number) => new Date(SEGUNDA.getTime() + dias * 24 * 60 * 60 * 1000);
const ESCOLHAS: Escolhas = { nivel: 'iniciante', enfases: [], dias_semana: [1, 4], equipamento: 'tanto_faz' };
const SEMENTES = [0, 1, 2, 3].map(idTreinoSemente);

async function semeado(): Promise<IDBDatabase> {
  const db = await bancoDeTeste(SEGUNDA);
  await semearTreinos(db, SEGUNDA);
  return db;
}

async function montado(): Promise<IDBDatabase> {
  const db = await semeado();
  await salvarMontagem(db, ESCOLHAS, montarPlano({ ...ESCOLHAS, nivel_plano: 1 }, catalogo), depois(1));
  return db;
}

async function arquivoDe(db: IDBDatabase): Promise<BackupValidado> {
  return analisarBackup(JSON.stringify(await montarBackup(db, depois(2))), depois(2));
}

const sementesAtivas = async (db: IDBDatabase) =>
  (await listarAtivos(db, 'treino')).filter((t) => SEMENTES.includes(t.id)).map((t) => t.nome);

describe('Juntar e os treinos vazios da primeira abertura', () => {
  it('um backup antigo não traz de volta os vazios tirados, e o Treino de hoje é o do plano', async () => {
    const antigo = await arquivoDe(await semeado());
    const db = await montado();
    await juntar(db, antigo, depois(3));
    expect(await sementesAtivas(db)).toEqual([]);
    const inicio = await lerInicio(db, depois(7));
    expect(inicio.hoje?.treino.nome).toBe('Corpo inteiro A');
  });

  it('um backup antigo com exercícios ou sessões traz o treino de volta', async () => {
    const comLinha = await semeado();
    await exercicioNoTreino(comLinha, idTreinoSemente(0), 'Meu supino');
    const comSessao = await semeado();
    await iniciarSessao(comSessao, { treinoId: idTreinoSemente(1), energia: null, reduzir_5: false, pulou_checkin: true }, depois(0));

    const db = await montado();
    await juntar(db, await arquivoDe(comLinha), depois(3));
    expect(await sementesAtivas(db)).toEqual(['Upper A']);
    await juntar(db, await arquivoDe(comSessao), depois(3));
    expect((await sementesAtivas(db)).sort()).toEqual(['Lower A', 'Upper A']);
  });

  it('um treino vazio renomeado em outro aparelho também volta', async () => {
    const outro = await semeado();
    await atualizar(outro, 'treino', idTreinoSemente(2), { nome: 'Meu dia de braço' }, depois(1));
    const db = await montado();
    await juntar(db, await arquivoDe(outro), depois(3));
    expect(await sementesAtivas(db)).toEqual(['Meu dia de braço']);
  });

  it('no aparelho ainda intocado, o backup de quem montou tira os vazios', async () => {
    const arquivo = await arquivoDe(await montado());
    const db = await semeado();
    await juntar(db, arquivo, depois(3));
    expect(await sementesAtivas(db)).toEqual([]);
    expect(await listarAtivos(db, 'treino')).toHaveLength(2);
  });

  it('mas não tira o que aqui já foi usado ou renomeado', async () => {
    const arquivo = await arquivoDe(await montado());
    const db = await semeado();
    await exercicioNoTreino(db, idTreinoSemente(0), 'Meu supino');
    await atualizar(db, 'treino', idTreinoSemente(3), { nome: 'Pernas' }, depois(1));
    await juntar(db, arquivo, depois(3));
    expect((await sementesAtivas(db)).sort()).toEqual(['Pernas', 'Upper A']);
  });

  it('a aba Treino também prefere o plano', async () => {
    const db = await semeado();
    await exercicioNoTreino(db, idTreinoSemente(0), 'Meu supino');
    await salvarMontagem(db, ESCOLHAS, montarPlano({ ...ESCOLHAS, nivel_plano: 1 }, catalogo), depois(1));
    // Segunda-feira: "Upper A" antigo e "Corpo inteiro A" do plano.
    const alvo = await treinoDaAba(db, depois(7));
    const nome = (await listarAtivos(db, 'treino')).find((t) => t.id === alvo)?.nome;
    expect(nome).toBe('Corpo inteiro A');
    expect(await sementesAtivas(db)).toHaveLength(4);
  });
});
