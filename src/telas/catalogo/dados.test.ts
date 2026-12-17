import { IDBObjectStore } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { ErroIntegridade, listarAtivos } from '../../dados/repositorio';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste } from '../../test/dados';
import { SEGUNDA } from '../../test/ui';
import { valoresDoCatalogo, type ValoresExercicio } from './conversao';
import { JaNoTreino, NomeEmUso, adicionarDoCatalogo, excluirExercicio, salvarExercicio, type PedidoSalvar } from './dados';

const UPPER_A = idTreinoSemente(0);
const LOWER_A = idTreinoSemente(1);

const HACK: EntradaCatalogo = {
  i: '1',
  p: 'Agachamento hack (máquina)',
  e: 'hack squat',
  q: 'maquina',
  s: 'alta',
  m: 'quadriceps',
  x: [],
  o: 'opengym',
};

async function novoBanco() {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  return banco;
}

function valores(nome: string): ValoresExercicio {
  return { ...valoresDoCatalogo(HACK), catalogoId: null, nome };
}

function pedido(exercicioId: string, nome: string, extra: Partial<PedidoSalvar> = {}): PedidoSalvar {
  return {
    exercicioId,
    novo: true,
    valores: valores(nome),
    treinos: new Map([[UPPER_A, 3]]),
    treinosOferecidos: [UPPER_A, LOWER_A],
    ...extra,
  };
}

/** Faz a `n`-ésima gravação (put) de qualquer store falhar, como uma queda no meio da transação. */
function falharNoPut(n: number) {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- guardado para ser chamado com o `this` certo
  const original = IDBObjectStore.prototype.put;
  let chamadas = 0;
  return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
    chamadas++;
    if (chamadas === n) throw new DOMException('conexão perdida', 'UnknownError');
    return original.apply(this, args);
  });
}

async function contagens(banco: IDBDatabase) {
  return {
    exercicios: (await listarAtivos(banco, 'exercicio')).length,
    ligacoes: (await listarAtivos(banco, 'treino_exercicio')).length,
  };
}

describe('adicionarDoCatalogo: uma transação só', () => {
  it('dois pedidos ao mesmo tempo criam um exercício e uma ligação (o outro é recusado)', async () => {
    const banco = await novoBanco();
    const resultados = await Promise.allSettled([
      adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA),
      adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const recusado = resultados.find((r) => r.status === 'rejected');
    expect(recusado?.reason).toBeInstanceOf(JaNoTreino);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
  });

  it('dois treinos ao mesmo tempo reaproveitam o mesmo exercício do catálogo', async () => {
    const banco = await novoBanco();
    await Promise.all([
      adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA),
      adicionarDoCatalogo(banco, HACK, LOWER_A, 4, SEGUNDA),
    ]);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 2 });
  });

  it('recusa o nome de um exercício já cadastrado à mão (sem acento nem maiúsculas) e não grava nada', async () => {
    const banco = await novoBanco();
    await salvarExercicio(banco, pedido(crypto.randomUUID(), 'AGACHAMENTO HACK (MAQUINA)', { treinos: new Map() }), SEGUNDA);
    await expect(adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA)).rejects.toBeInstanceOf(NomeEmUso);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 0 });
  });

  it('dois toques ao mesmo tempo com o nome já em uso: ambos recusados, nada criado', async () => {
    const banco = await novoBanco();
    await salvarExercicio(banco, pedido(crypto.randomUUID(), 'Agachamento hack (máquina)', { treinos: new Map() }), SEGUNDA);
    const resultados = await Promise.allSettled([
      adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA),
      adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA),
    ]);
    expect(resultados.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 0 });
  });

  it('o exercício que veio do catálogo é reaproveitado por catalogo_id, sem conferir o nome', async () => {
    const banco = await novoBanco();
    await adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA);
    await adicionarDoCatalogo(banco, HACK, LOWER_A, 3, SEGUNDA);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 2 });
  });

  it('aceita o nome de um exercício que foi excluído', async () => {
    const banco = await novoBanco();
    const id = crypto.randomUUID();
    await salvarExercicio(banco, pedido(id, 'Agachamento hack (máquina)', { treinos: new Map() }), SEGUNDA);
    await excluirExercicio(banco, id, SEGUNDA);
    await adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
  });

  it('falha entre o exercício e a ligação não deixa nada gravado, e repetir funciona', async () => {
    const banco = await novoBanco();
    const falha = falharNoPut(2);
    await expect(adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA)).rejects.toThrow('conexão perdida');
    expect(await contagens(banco)).toEqual({ exercicios: 0, ligacoes: 0 });

    falha.mockRestore();
    await adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
  });

  it('treino que não existe é recusado sem gravar o exercício', async () => {
    const banco = await novoBanco();
    await expect(adicionarDoCatalogo(banco, HACK, 'nao-existe', 3, SEGUNDA)).rejects.toBeInstanceOf(ErroIntegridade);
    expect(await contagens(banco)).toEqual({ exercicios: 0, ligacoes: 0 });
  });
});

describe('salvarExercicio: uma transação só e repetível', () => {
  it('dois cadastros com o mesmo nome ao mesmo tempo: só um entra', async () => {
    const banco = await novoBanco();
    const resultados = await Promise.allSettled([
      salvarExercicio(banco, pedido(crypto.randomUUID(), 'Hack squat'), SEGUNDA),
      salvarExercicio(banco, pedido(crypto.randomUUID(), 'hack SQUAT'), SEGUNDA),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(resultados.find((r) => r.status === 'rejected')?.reason).toBeInstanceOf(NomeEmUso);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
  });

  it('repetir o mesmo pedido (mesmo id) atualiza o exercício: sem "nome em uso" e sem ligação duplicada', async () => {
    const banco = await novoBanco();
    const id = crypto.randomUUID();
    await salvarExercicio(banco, pedido(id, 'Hack squat'), SEGUNDA);
    const de_novo = await salvarExercicio(banco, pedido(id, 'Hack squat'), SEGUNDA);
    expect(de_novo.id).toBe(id);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
  });

  it('falha ao gravar a ligação desfaz o exercício; repetir com o mesmo pedido grava tudo uma vez', async () => {
    const banco = await novoBanco();
    const id = crypto.randomUUID();
    const falha = falharNoPut(2);
    await expect(salvarExercicio(banco, pedido(id, 'Hack squat'), SEGUNDA)).rejects.toThrow('conexão perdida');
    expect(await contagens(banco)).toEqual({ exercicios: 0, ligacoes: 0 });

    falha.mockRestore();
    await salvarExercicio(banco, pedido(id, 'Hack squat'), SEGUNDA);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
  });

  it('em edição, falha numa ligação desfaz também a mudança do exercício', async () => {
    const banco = await novoBanco();
    const id = crypto.randomUUID();
    await salvarExercicio(banco, pedido(id, 'Hack squat'), SEGUNDA);

    const falha = falharNoPut(2);
    const edicao = pedido(id, 'Hack renomeado', { novo: false, treinos: new Map([[UPPER_A, 5]]) });
    await expect(salvarExercicio(banco, edicao, SEGUNDA)).rejects.toThrow('conexão perdida');
    const [exercicio] = await listarAtivos(banco, 'exercicio');
    const [ligacao] = await listarAtivos(banco, 'treino_exercicio');
    expect(exercicio?.nome).toBe('Hack squat');
    expect(ligacao?.series_planejadas).toBe(3);
    falha.mockRestore();
  });

  it('editar um exercício que não existe mais é recusado', async () => {
    const banco = await novoBanco();
    await expect(salvarExercicio(banco, pedido(crypto.randomUUID(), 'Hack squat', { novo: false }), SEGUNDA)).rejects.toThrow(
      'Registro não encontrado',
    );
    expect(await contagens(banco)).toEqual({ exercicios: 0, ligacoes: 0 });
  });
});

describe('excluirExercicio: uma transação só', () => {
  it('falha ao excluir uma ligação mantém o exercício e as ligações ativos', async () => {
    const banco = await novoBanco();
    const id = crypto.randomUUID();
    await salvarExercicio(banco, pedido(id, 'Hack squat', { treinos: new Map([[UPPER_A, 3], [LOWER_A, 3]]) }), SEGUNDA);

    const falha = falharNoPut(2);
    await expect(excluirExercicio(banco, id, SEGUNDA)).rejects.toThrow('conexão perdida');
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 2 });

    falha.mockRestore();
    await excluirExercicio(banco, id, SEGUNDA);
    expect(await contagens(banco)).toEqual({ exercicios: 0, ligacoes: 0 });
  });

  it('excluir de novo (ou o que não existe) não dá erro', async () => {
    const banco = await novoBanco();
    const id = crypto.randomUUID();
    await salvarExercicio(banco, pedido(id, 'Hack squat'), SEGUNDA);
    await excluirExercicio(banco, id, SEGUNDA);
    await expect(excluirExercicio(banco, id, SEGUNDA)).resolves.toBeUndefined();
    await expect(excluirExercicio(banco, 'nao-existe', SEGUNDA)).resolves.toBeUndefined();
  });
});
