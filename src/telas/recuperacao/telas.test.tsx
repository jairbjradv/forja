import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { listarAtivos } from '../../dados/repositorio';
import { dia, sessaoFeita } from '../../test/recuperacao';
import { bancoComExercicio, gravarBruto } from '../../test/sessaoExercicio';
import { renderizar } from '../../test/ui';
import { TelaVolume } from '../volume/TelaVolume';
import { TelaMusculos } from './TelaMusculos';
import { TelaPrioridade } from './TelaPrioridade';
import { textoEspera } from './textos';

async function corrompido() {
  const { banco, exercicio } = await bancoComExercicio();
  const sessao = await sessaoFeita(banco, exercicio.id, { em: dia(10) });
  await gravarBruto(banco, 'sessao', { ...sessao, inicio: 'lixo' });
  return banco;
}

describe('textoEspera', () => {
  it('fala em horas e dias', () => {
    expect(textoEspera(0.2)).toBe('cerca de 1 h');
    expect(textoEspera(23)).toBe('cerca de 23 h');
    expect(textoEspera(24)).toBe('cerca de 1 dia');
    expect(textoEspera(50)).toBe('cerca de 2 dias e 2 h');
  });
});

describe('TelaMusculos', () => {
  it('mostra o mais cansado primeiro, com o tempo até ficar pronto', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await sessaoFeita(banco, exercicio.id, { em: dia(13), series: 6 });
    await renderizar(<TelaMusculos />, { banco });
    const itens = await screen.findAllByRole('listitem');
    expect(itens).toHaveLength(15);
    expect(itens[0]).toHaveTextContent('Peito');
    expect(itens[0]).toHaveTextContent(/Cansado|Recuperando/);
    expect(itens[0]).toHaveTextContent(/Pronto de novo em cerca de/);
    expect(itens[1]).toHaveTextContent('Sem treino recente.');
    expect(screen.getByRole('progressbar', { name: 'Cansaço de Peito' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Músculos' })).toHaveAttribute('aria-current', 'page');
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('músculo já recuperado pode treinar', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await sessaoFeita(banco, exercicio.id, { em: dia(1) });
    await renderizar(<TelaMusculos />, { banco });
    expect((await screen.findAllByRole('listitem'))[0]).toHaveTextContent(/Pronto|Pode treinar/);
  });

  it('data inválida no histórico: avisa sem quebrar', async () => {
    await renderizar(<TelaMusculos />, { banco: await corrompido() });
    expect(await screen.findByText(/não dá para calcular a recuperação/)).toBeInTheDocument();
  });
});

describe('TelaPrioridade', () => {
  it('todos começam em Desenvolvimento; mudar grava a meta do nível', async () => {
    const usuario = userEvent.setup({ delay: null });
    const { banco } = await renderizar(<TelaPrioridade />);
    const peito = await screen.findByRole('combobox', { name: 'Peito' });
    expect(screen.getAllByRole('combobox')).toHaveLength(15);
    expect(peito).toHaveValue('desenvolvimento');
    await usuario.selectOptions(peito, 'manutencao');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Peito agora é Manutenção.');
    });
    // A mensagem aparece antes de a tela reler o banco: a meta nova chega logo depois.
    await waitFor(() => {
      expect(peito).toHaveAccessibleDescription(/Meta: 3 séries úteis por semana \(faixa 3 a 4\), em 1 treino/);
    });
    expect(await listarAtivos(banco, 'musculo_prioridade')).toMatchObject([
      { musculo: 'peito', nivel: 'manutencao', meta_semanal: 3, teto_sessao: 6, mvr: null },
    ]);
    await usuario.selectOptions(peito, 'foco');
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'musculo_prioridade')).toMatchObject([{ nivel: 'foco', meta_semanal: 10 }]);
    });
  });

  it('avisa com mais de 3 músculos em Foco', async () => {
    const usuario = userEvent.setup({ delay: null });
    await renderizar(<TelaPrioridade />);
    for (const nome of ['Peito', 'Costas', 'Ombros']) {
      await usuario.selectOptions(await screen.findByRole('combobox', { name: nome }), 'foco');
    }
    expect(screen.queryByText(/mais de 3 músculos em Foco/)).not.toBeInTheDocument();
    await usuario.selectOptions(screen.getByRole('combobox', { name: 'Bíceps' }), 'foco');
    expect(await screen.findByText(/mais de 3 músculos em Foco/)).toBeInTheDocument();
  });

  it('se não gravar, avisa', async () => {
    const usuario = userEvent.setup({ delay: null });
    const { banco } = await renderizar(<TelaPrioridade />);
    const peito = await screen.findByRole('combobox', { name: 'Peito' });
    banco.close();
    await usuario.selectOptions(peito, 'foco');
    await waitFor(() => {
      expect(screen.getAllByRole('alert')[0]).not.toBeEmptyDOMElement();
    });
  });
});

describe('painel semanal (em Volume semanal)', () => {
  it('mostra séries úteis, meta, frequência e dias sem estímulo, sem perder o planejado', async () => {
    const { banco, exercicio } = await bancoComExercicio(3);
    await sessaoFeita(banco, exercicio.id, { em: dia(9), series: 3 });
    await renderizar(<TelaVolume />, { banco });
    const painel = within(await screen.findByRole('region', { name: 'Feito nos últimos 7 dias' }));
    const item = await painel.findByRole('listitem');
    expect(item).toHaveTextContent('Peito');
    expect(item).toHaveTextContent('Desenvolvimento: 3 séries úteis (meta 8, faixa 8 a 12).');
    expect(item).toHaveTextContent('Treinado 1× (meta 2×). Dias sem estímulo na semana: 1.');
    expect(item).toHaveTextContent('Abaixo da meta');
    expect(item).toHaveTextContent('1 dia sem estímulo: já dá para treinar de novo.');
    expect(await screen.findByRole('rowheader', { name: 'Peito' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Planejado nos treinos' })).toBeInTheDocument();
  });

  it('sem nada registrado explica, sem sinais de atenção', async () => {
    const { banco } = await bancoComExercicio();
    await renderizar(<TelaVolume />, { banco });
    expect(await screen.findByText('Registre séries para ver o que já foi feito.')).toBeInTheDocument();
    expect(screen.queryByText('Sinais de atenção')).not.toBeInTheDocument();
  });

  it('lista os sinais de dor repetida e cansaço', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    for (const d of [8, 10, 12]) {
      await sessaoFeita(banco, exercicio.id, { em: dia(d), respostas: { dor_articular: 4, so_cansaco: true } });
    }
    await renderizar(<TelaVolume />, { banco });
    expect(await screen.findByText('Dor nas articulações ou energia baixa se repetindo.')).toBeInTheDocument();
    expect(screen.getByText('Você marcou o último treino como só cansaço.')).toBeInTheDocument();
    expect(screen.getByText('Desempenho parado ou caindo: Peito.')).toBeInTheDocument();
  });

  it('data inválida: o painel avisa e o planejado continua', async () => {
    await renderizar(<TelaVolume />, { banco: await corrompido() });
    expect(await screen.findByText(/não dá para calcular o painel/)).toBeInTheDocument();
    expect(await screen.findByRole('rowheader', { name: 'Peito' })).toBeInTheDocument();
  });
});
