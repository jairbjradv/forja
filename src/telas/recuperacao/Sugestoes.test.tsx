import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { listarAtivos } from '../../dados/repositorio';
import { comecarTreino } from '../../sessao/sessao';
import { dia, sessaoFeita } from '../../test/recuperacao';
import { UPPER_A, bancoComExercicio, criarRelogio, gravarBruto, renderizarCom } from '../../test/sessaoExercicio';
import { TelaTreino } from '../treino/TelaTreino';
import { lerConselhos, responderDeload, responderVolume } from './dados';

/** Semana passada com progresso e check-in bom: sugere +1 série de Peito. */
async function comProgresso() {
  const { banco, exercicio } = await bancoComExercicio(4);
  await sessaoFeita(banco, exercicio.id, { em: dia(2), series: 8, peso: 50 });
  await sessaoFeita(banco, exercicio.id, {
    em: dia(9),
    series: 8,
    peso: 52.5,
    respostas: { energia: 4, dor_articular: 1 },
  });
  return { banco, exercicio };
}

/** Dor nas articulações em dois treinos seguidos: pede semana leve. */
async function comDor() {
  const { banco, exercicio } = await bancoComExercicio(4);
  await sessaoFeita(banco, exercicio.id, { em: dia(8), respostas: { dor_articular: 4 } });
  await sessaoFeita(banco, exercicio.id, { em: dia(10), respostas: { dor_articular: 3 } });
  return { banco, exercicio };
}

async function abrirTreino(banco: IDBDatabase) {
  const sessao = await comecarTreino(banco, UPPER_A, dia(14));
  const usuario = userEvent.setup({ delay: null });
  renderizarCom(<TelaTreino treinoId={UPPER_A} />, banco, criarRelogio(dia(14)));
  const secao = within(await screen.findByRole('region', { name: 'Sugestões' }));
  return { sessao, usuario, secao };
}

describe('sugestão de volume no 1º treino da semana', () => {
  it('aceitar grava a meta e o maior volume, uma vez só, e some', async () => {
    const { banco } = await comProgresso();
    const { sessao, usuario, secao } = await abrirTreino(banco);
    expect(secao.getByRole('heading', { level: 3, name: 'Peito: aumentar séries' })).toBeInTheDocument();
    expect(secao.getByText(/Semana passada: 8 séries úteis\. Nesta semana: 9\. A meta passa de 8 para 9\./)).toBeInTheDocument();
    const antes = await lerConselhos(banco, sessao.id, dia(14));
    await usuario.click(secao.getByRole('button', { name: 'Aceitar sugestão de Peito' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Aceitar sugestão de Peito' })).not.toBeInTheDocument();
    });
    expect(secao.getByRole('status')).toHaveTextContent('Peito: sugestão aceita.');
    expect(await listarAtivos(banco, 'musculo_prioridade')).toMatchObject([
      { musculo: 'peito', nivel: 'desenvolvimento', meta_semanal: 9, mvr: 8 },
    ]);
    const [pendente] = antes?.pendentes ?? [];
    if (pendente === undefined) throw new Error('sem sugestão');
    await responderVolume(banco, sessao.id, pendente, true, dia(14));
    expect(await listarAtivos(banco, 'sugestao')).toMatchObject([
      { sessao_id: sessao.id, musculo: 'peito', tipo: 'volume_aumentar', aceita: true },
    ]);
  });

  it('recusar guarda a resposta e o MVR, mantendo a meta', async () => {
    const { banco } = await comProgresso();
    const { usuario, secao } = await abrirTreino(banco);
    await usuario.click(secao.getByRole('button', { name: 'Recusar sugestão de Peito' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Recusar sugestão de Peito' })).not.toBeInTheDocument();
    });
    expect(await listarAtivos(banco, 'musculo_prioridade')).toMatchObject([{ musculo: 'peito', meta_semanal: 8, mvr: 8 }]);
    expect(await listarAtivos(banco, 'sugestao')).toMatchObject([{ tipo: 'volume_aumentar', aceita: false }]);
  });

  it('sem as respostas da semana não sugere, e diz por quê', async () => {
    const { banco, exercicio } = await bancoComExercicio(4);
    await sessaoFeita(banco, exercicio.id, { em: dia(2), series: 8, peso: 50 });
    await sessaoFeita(banco, exercicio.id, { em: dia(9), series: 8, peso: 52.5 });
    const { secao } = await abrirTreino(banco);
    expect(secao.queryByRole('button', { name: /Aceitar/ })).not.toBeInTheDocument();
    expect(secao.getByText(/Peito: Faltam respostas de energia e de dor/)).toBeInTheDocument();
  });

  it('não repete no 2º treino da semana', async () => {
    const { banco, exercicio } = await comProgresso();
    await sessaoFeita(banco, exercicio.id, { em: dia(14) });
    const sessao = await comecarTreino(banco, UPPER_A, dia(16));
    expect((await lerConselhos(banco, sessao.id, dia(16)))?.pendentes).toEqual([]);
  });
});

describe('semana leve', () => {
  it('aceitar vale por 7 dias e corta as séries planejadas pela metade', async () => {
    const { banco } = await comDor();
    const { usuario, secao } = await abrirTreino(banco);
    expect(screen.getByText('0 de 4 séries válidas')).toBeInTheDocument();
    await usuario.click(secao.getByRole('button', { name: 'Aceitar semana leve' }));
    expect(await screen.findByText(/Semana leve em andamento: metade das séries/)).toBeInTheDocument();
    expect(await screen.findByText('0 de 2 séries válidas')).toBeInTheDocument();
    expect(await listarAtivos(banco, 'sugestao')).toMatchObject([{ tipo: 'deload', musculo: null, aceita: true }]);
  });

  it('recusar não muda o treino e não pergunta de novo, nem grava em dobro', async () => {
    const { banco } = await comDor();
    const { sessao, usuario, secao } = await abrirTreino(banco);
    await usuario.click(secao.getByRole('button', { name: 'Recusar semana leve' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Recusar semana leve' })).not.toBeInTheDocument();
    });
    expect(screen.getByText('0 de 4 séries válidas')).toBeInTheDocument();
    await responderDeload(banco, sessao.id, true, dia(14));
    expect(await listarAtivos(banco, 'sugestao')).toMatchObject([{ aceita: false }]);
  });

  it('data inválida no histórico: o treino segue, sem sugestões', async () => {
    const { banco, exercicio } = await bancoComExercicio(4);
    const velha = await sessaoFeita(banco, exercicio.id, { em: dia(8) });
    await gravarBruto(banco, 'sessao', { ...velha, inicio: 'lixo' });
    await comecarTreino(banco, UPPER_A, dia(14));
    renderizarCom(<TelaTreino treinoId={UPPER_A} />, banco, criarRelogio(dia(14)));
    expect(await screen.findByText(/sem sugestões por enquanto/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Finalizar treino' })).toBeInTheDocument();
  });
});
