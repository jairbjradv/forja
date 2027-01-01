import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ID_PERFIL } from '../../dados/esquema';
import { atualizar, criar, listarAtivos, obter } from '../../dados/repositorio';
import type { GrupoMuscular, NivelPrioridade } from '../../dados/tipos';
import { METAS } from '../../regras/fadiga';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste } from '../../test/dados';
import { exercicioNoTreino } from '../../test/treinos';
import { SEGUNDA, renderizar } from '../../test/ui';
import { TelaMontar } from './TelaMontar';

type Gravadas = Partial<Record<GrupoMuscular, NivelPrioridade>>;

async function abrir({ comUso = false, gravadas = {} }: { comUso?: boolean; gravadas?: Gravadas } = {}) {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  for (const [musculo, nivel] of Object.entries(gravadas) as [GrupoMuscular, NivelPrioridade][]) {
    await criar(
      banco,
      'musculo_prioridade',
      { musculo, nivel, meta_semanal: METAS[nivel].minimo, mvr: null, teto_sessao: 6 },
      SEGUNDA,
    );
  }
  if (comUso) await exercicioNoTreino(banco, idTreinoSemente(0), 'Meu supino');
  const usuario = userEvent.setup();
  const tela = await renderizar(<TelaMontar />, { banco, caminho: '/montar' });
  await screen.findByRole('heading', { level: 1, name: 'Montar meu treino' });
  return { ...tela, usuario };
}

const marca = (nome: string) => screen.getByRole('checkbox', { name: nome });

describe('TelaMontar', () => {
  it('monta, mostra a sugestão e só grava depois de confirmar', async () => {
    const { banco, usuario } = await abrir();
    await usuario.click(screen.getByRole('radio', { name: 'Intermediário' }));
    await usuario.click(marca('Glúteos'));
    await usuario.click(marca('terça-feira'));
    await usuario.click(screen.getByRole('radio', { name: 'Máquinas' }));
    await usuario.click(screen.getByRole('button', { name: 'Montar para mim' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Treino sugerido' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      // Glúteos no teto deixam os abdutores com 2 de 3, e a tela avisa.
      'Abaixo da meta',
      'Upper A',
      'Lower A',
      'Upper B',
      'Lower B',
    ]);
    expect(screen.getByText('2 de 3 séries na semana')).toBeInTheDocument();
    expect(screen.queryByText(/não são apagados/)).not.toBeInTheDocument();
    expect(await listarAtivos(banco, 'exercicio')).toEqual([]);

    await usuario.click(screen.getByRole('button', { name: 'Criar estes treinos' }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
    expect(await obter(banco, 'perfil', ID_PERFIL)).toMatchObject({
      nivel: 'intermediario',
      enfases: ['gluteos'],
      dias_semana: [1, 2, 3, 5],
      equipamento: 'maquina',
      nivel_plano: 2,
    });
    expect(await listarAtivos(banco, 'treino')).toHaveLength(4);
    expect((await listarAtivos(banco, 'exercicio')).length).toBeGreaterThan(10);
  });

  it('dá para voltar e ajustar sem perder as respostas; quem já usa é avisado', async () => {
    const { usuario } = await abrir({ comUso: true });
    expect(screen.queryByRole('link', { name: 'Já tenho um backup' })).not.toBeInTheDocument();
    await usuario.click(marca('Peito'));
    await usuario.click(screen.getByRole('button', { name: 'Montar para mim' }));
    expect(await screen.findByText(/não são apagados nem alterados/)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Voltar e ajustar' }));
    expect(marca('Peito')).toBeChecked();
  });

  it('aceita no máximo 3 ênfases', async () => {
    const { usuario } = await abrir();
    for (const nome of ['Peito', 'Costas', 'Bíceps']) await usuario.click(marca(nome));
    expect(marca('Glúteos')).toBeDisabled();
    await usuario.click(marca('Peito'));
    expect(marca('Glúteos')).toBeEnabled();
  });

  it('com menos de 2 dias, pede mais antes de montar', async () => {
    const { usuario, banco } = await abrir();
    await usuario.click(marca('segunda-feira'));
    await usuario.click(marca('quarta-feira'));
    await usuario.click(screen.getByRole('button', { name: 'Montar para mim' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Marque pelo menos 2 dias da semana.');
    // Montar o próprio não exige os dias: segue sem guardar o perfil.
    await usuario.click(screen.getByRole('button', { name: 'Quero montar o meu' }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
    expect(await obter(banco, 'perfil', ID_PERFIL)).toBeUndefined();
  });

  it('em 2 dias mostra o que ficou abaixo da meta', async () => {
    const { usuario } = await abrir();
    await usuario.click(marca('sexta-feira'));
    await usuario.click(screen.getByRole('button', { name: 'Montar para mim' }));
    expect(await screen.findByRole('heading', { name: 'Abaixo da meta' })).toBeInTheDocument();
    expect(screen.getAllByText(/de \d+ séries na semana/).length).toBeGreaterThan(0);
  });

  it('com 6 dias em que um treino sairia curto, sugere menos dias', async () => {
    const { usuario } = await abrir();
    for (const dia of ['terça-feira', 'quinta-feira', 'sábado']) await usuario.click(marca(dia));
    await usuario.click(marca('Costas'));
    await usuario.click(screen.getByRole('radio', { name: 'Pesos livres' }));
    await usuario.click(screen.getByRole('button', { name: 'Montar para mim' }));
    expect(await screen.findByText(/Algum treino ficou com poucos exercícios/)).toBeInTheDocument();
    // Os dois avisos não podem se contradizer.
    expect(screen.queryByText(/Mais dias ou menos prioridades/)).not.toBeInTheDocument();
  });

  it('mostra o que vem da tela de prioridade e monta respeitando', async () => {
    const { usuario, banco } = await abrir({ gravadas: { gluteos: 'foco', quadriceps: 'manutencao' } });
    expect(screen.getByText(/Já valem, pela tela de prioridade/)).toHaveTextContent('Foco: Glúteos. Manutenção: Quadríceps.');
    expect(screen.getByRole('link', { name: 'Mudar na tela de prioridade' })).toHaveAttribute('href', '#/prioridade');
    expect(marca('Glúteos')).not.toBeChecked();
    await usuario.click(screen.getByRole('button', { name: 'Montar para mim' }));
    await screen.findByRole('heading', { level: 1, name: 'Treino sugerido' });
    // Glúteos abre o treino, mesmo sem ser marcado aqui.
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(/pélvica|glúteo|Coice|quadril/i);
    await usuario.click(screen.getByRole('button', { name: 'Criar estes treinos' }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
    const gravadas = await listarAtivos(banco, 'musculo_prioridade');
    expect(gravadas.find((p) => p.musculo === 'quadriceps')?.nivel).toBe('manutencao');
    expect(gravadas.find((p) => p.musculo === 'gluteos')?.nivel).toBe('foco');
  });

  it('a ênfase que a pessoa tirou do Foco na tela de prioridade volta desmarcada', async () => {
    const primeira = await abrir();
    await primeira.usuario.click(marca('Peito'));
    await primeira.usuario.click(screen.getByRole('button', { name: 'Quero montar o meu' }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
    primeira.unmount();
    const { banco } = primeira;
    const peito = (await listarAtivos(banco, 'musculo_prioridade')).find((p) => p.musculo === 'peito');
    await atualizar(banco, 'musculo_prioridade', peito?.id ?? '', { nivel: 'manutencao', meta_semanal: 3 }, SEGUNDA);

    await renderizar(<TelaMontar />, { banco, caminho: '/montar' });
    await screen.findByRole('heading', { level: 1, name: 'Montar meu treino' });
    expect(marca('Peito')).not.toBeChecked();
    expect(screen.getByText(/Já valem, pela tela de prioridade/)).toHaveTextContent('Manutenção: Peito.');
  });

  it('avisa quando há mais de 3 músculos em Foco', async () => {
    await abrir({ gravadas: { peito: 'foco', costas: 'foco', gluteos: 'foco', biceps: 'foco' } });
    expect(screen.getByText(/mais de 3 músculos em Foco/)).toBeInTheDocument();
  });

  it('"Quero montar o meu" sem mudar nada não grava perfil', async () => {
    const { usuario, banco } = await abrir();
    expect(screen.getByRole('link', { name: 'Já tenho um backup' })).toHaveAttribute('href', '#/ajustes');
    // Marcar e desmarcar volta ao que era.
    await usuario.click(marca('Peito'));
    await usuario.click(marca('Peito'));
    await usuario.click(screen.getByRole('button', { name: 'Quero montar o meu' }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
    expect(await obter(banco, 'perfil', ID_PERFIL)).toBeUndefined();
    expect(await listarAtivos(banco, 'musculo_prioridade')).toEqual([]);
  });

  it('"Quero montar o meu" com respostas mudadas guarda o perfil e não cria nada', async () => {
    const { usuario, banco } = await abrir();
    await usuario.click(screen.getByRole('radio', { name: 'Intermediário' }));
    await usuario.click(screen.getByRole('button', { name: 'Quero montar o meu' }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
    expect(await obter(banco, 'perfil', ID_PERFIL)).toMatchObject({ nivel: 'intermediario', treinos_do_plano: [] });
    expect(await listarAtivos(banco, 'exercicio')).toEqual([]);
  });
});
