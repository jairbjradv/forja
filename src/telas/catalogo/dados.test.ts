import { IDBObjectStore } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { ErroIntegridade, listarAtivos } from '../../dados/repositorio';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste, primeiro } from '../../test/dados';
import { gravarBruto } from '../../test/sessaoExercicio';
import { SEGUNDA } from '../../test/ui';
import { valoresDoCatalogo, type ValoresExercicio } from './conversao';
import {
  JaNoTreino,
  NomeEmUso,
  adicionarDoCatalogo,
  definirAlternativaDoCatalogo,
  excluirExercicio,
  salvarExercicio,
  type PedidoSalvar,
} from './dados';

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

  it('reaproveita, sem alterar, o exercício feito à mão com o mesmo nome (sem acento nem maiúsculas)', async () => {
    const banco = await novoBanco();
    const meu = await salvarExercicio(
      banco,
      pedido(crypto.randomUUID(), '', {
        valores: { ...valores('AGACHAMENTO HACK (MAQUINA)'), equipamento: 'smith', principais: ['gluteos'], incremento: 5 },
        treinos: new Map(),
      }),
      SEGUNDA,
    );
    const usado = await adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA);
    expect(usado).toEqual(meu);
    expect(await listarAtivos(banco, 'exercicio')).toEqual([meu]);
    expect(primeiro(await listarAtivos(banco, 'treino_exercicio')).exercicio_id).toBe(meu.id);
    await expect(adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA)).rejects.toBeInstanceOf(JaNoTreino);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
  });

  it('como alternativa, também reaproveita o de mesmo nome', async () => {
    const banco = await novoBanco();
    const principal = await salvarExercicio(banco, pedido(crypto.randomUUID(), 'Leg press'), SEGUNDA);
    const meu = await salvarExercicio(
      banco,
      pedido(crypto.randomUUID(), 'agachamento hack (maquina)', { treinos: new Map() }),
      SEGUNDA,
    );
    const usado = await definirAlternativaDoCatalogo(banco, HACK, UPPER_A, principal.id, SEGUNDA);
    expect(usado).toEqual(meu);
    expect(primeiro(await listarAtivos(banco, 'treino_exercicio')).alternativa_id).toBe(meu.id);
    expect((await contagens(banco)).exercicios).toBe(2);
    // Já é a alternativa: adicionar de novo como principal é recusado.
    await expect(adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA)).rejects.toBeInstanceOf(JaNoTreino);
  });

  it('com dois exercícios de mesmo nome, o que está no treino conta: continua avisando', async () => {
    const banco = await novoBanco();
    const doTreino = await salvarExercicio(banco, pedido(crypto.randomUUID(), HACK.p), SEGUNDA);
    // Só acontece ao juntar backups: o cadastro recusa nome repetido.
    for (const id of ['00000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-8fff-ffffffffffff']) {
      await gravarBruto(banco, 'exercicio', { ...doTreino, id });
    }
    await expect(adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA)).rejects.toBeInstanceOf(JaNoTreino);
  });

  it('dois toques ao mesmo tempo com um exercício próprio de mesmo nome: uma ligação só', async () => {
    const banco = await novoBanco();
    await salvarExercicio(banco, pedido(crypto.randomUUID(), HACK.p, { treinos: new Map() }), SEGUNDA);
    const resultados = await Promise.allSettled([
      adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA),
      adicionarDoCatalogo(banco, HACK, UPPER_A, 3, SEGUNDA),
    ]);
    expect(resultados.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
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

describe('exercício vindo do catálogo anterior (outro id)', () => {
  const antigo = (nome: string): ValoresExercicio => ({ ...valoresDoCatalogo(HACK), catalogoId: '0755', nome });
  const novo: EntradaCatalogo = { ...HACK, i: 'f140', p: 'Agachamento hack (máquina)' };

  async function comAntigo() {
    const banco = await novoBanco();
    const exercicio = await salvarExercicio(
      banco,
      pedido('00000000-0000-4000-8000-000000000009', '', { valores: antigo('agachamento hack (maquina)') }),
      SEGUNDA,
    );
    return { banco, exercicio };
  }

  it('é reaproveitado pelo nome em outro treino, sem mudar o registro', async () => {
    const { banco, exercicio } = await comAntigo();
    const usado = await adicionarDoCatalogo(banco, novo, LOWER_A, 3, SEGUNDA);
    expect(usado).toEqual(exercicio);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 2 });
  });

  it('não entra duas vezes no mesmo treino', async () => {
    const { banco } = await comAntigo();
    await expect(adicionarDoCatalogo(banco, novo, UPPER_A, 3, SEGUNDA)).rejects.toBeInstanceOf(JaNoTreino);
    expect(await contagens(banco)).toEqual({ exercicios: 1, ligacoes: 1 });
  });

});
