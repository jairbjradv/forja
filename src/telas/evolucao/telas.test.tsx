import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { App } from '../../App';
import { criar, excluir } from '../../dados/repositorio';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { iniciarSessao } from '../../sessao/sessao';
import { bancoDeTeste } from '../../test/dados';
import { exercicioNoTreino, registrarSerie } from '../../test/treinos';
import { SEGUNDA, renderizar } from '../../test/ui';
import { lerMedidas, lerPeso, salvarMedida, salvarPeso } from './dados';
import { TelaCargaExercicio } from './TelaCargaExercicio';
import { TelaCargas } from './TelaCargas';
import { TelaMedidas } from './TelaMedidas';
import { TelaPeso } from './TelaPeso';

vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: vi.fn() }));

const UPPER_A = idTreinoSemente(0);
const ANTES = new Date('2026-12-07T15:00:00.000Z');

async function bancoComTreinos() {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  const { exercicio } = await exercicioNoTreino(banco, UPPER_A, 'Supino máquina');
  for (const dia of [ANTES, SEGUNDA]) {
    const sessao = await iniciarSessao(banco, { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false }, dia);
    await registrarSerie(banco, sessao.id, exercicio.id, 'valida', dia);
    await registrarSerie(banco, sessao.id, exercicio.id, 'valida', dia);
  }
  return { banco, exercicio };
}

/** A data de um campo `type="date"` entra por `change` (digitar não vale no jsdom). */
function escolherData(escopo: HTMLElement, data: string): void {
  fireEvent.change(within(escopo).getByLabelText('Data'), { target: { value: data } });
}

describe('TelaCargas', () => {
  it('sem histórico explica como começar', async () => {
    await renderizar(<TelaCargas />);
    expect(await screen.findByText(/Registre séries válidas/)).toBeInTheDocument();
  });

  it('lista os exercícios já feitos, inclusive o excluído, com o recorde', async () => {
    const { banco, exercicio } = await bancoComTreinos();
    await excluir(banco, 'exercicio', exercicio.id, SEGUNDA);
    await renderizar(<TelaCargas />, { banco });
    const link = await screen.findByRole('link', { name: /Supino máquina \(excluído\)/ });
    expect(link).toHaveAttribute('href', `#/evolucao/exercicio/${exercicio.id}`);
    expect(link).toHaveTextContent('Recorde 50 kg · último em 14/12/2026');
  });
});

describe('TelaCargaExercicio', () => {
  it('mostra gráfico, recordes e tabela; troca para volume', async () => {
    const user = userEvent.setup();
    const { banco, exercicio } = await bancoComTreinos();
    await renderizar(<TelaCargaExercicio exercicioId={exercicio.id} />, { banco });
    expect(await screen.findByRole('heading', { level: 1, name: 'Supino máquina' })).toHaveFocus();
    expect(
      screen.getByRole('img', { name: 'Carga máxima por treino: 2 registros, de 50 kg em 07/12/2026 a 50 kg em 14/12/2026.' }),
    ).toBeInTheDocument();
    const tabela = within(screen.getByRole('table', { name: /Treinos/ }));
    expect(tabela.getAllByRole('row')).toHaveLength(3);
    expect(tabela.getByRole('row', { name: /14\/12\/2026/ })).toHaveTextContent('50 kg × 8800 kg');

    await user.click(screen.getByRole('radio', { name: 'Volume' }));
    expect(screen.getByRole('img', { name: /Volume por treino: 2 registros, de 800 kg/ })).toBeInTheDocument();
  });

  it('com muitos treinos mostra os 20 mais recentes até pedir todos', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const { exercicio } = await exercicioNoTreino(banco, UPPER_A, 'Remada');
    for (let dia = 1; dia <= 22; dia += 1) {
      const quando = new Date(Date.UTC(2026, 9, dia, 15));
      const sessao = await criar(
        banco,
        'sessao',
        {
          treino_id: UPPER_A,
          inicio: quando.toISOString(),
          fim: null,
          sono: null,
          energia: null,
          estresse: null,
          dor_articular: null,
          reduzir_5: false,
          pulou_checkin: true,
          so_cansaco: null,
        },
        SEGUNDA,
      );
      await registrarSerie(banco, sessao.id, exercicio.id, 'valida', quando);
    }
    await renderizar(<TelaCargaExercicio exercicioId={exercicio.id} />, { banco });
    const tabela = await screen.findByRole('table', { name: /Treinos/ });
    expect(within(tabela).getAllByRole('row')).toHaveLength(21);
    await user.click(screen.getByRole('button', { name: 'Mostrar todos os 22 treinos' }));
    expect(within(tabela).getAllByRole('row')).toHaveLength(23);
  });

  it('exercício sem séries válidas avisa', async () => {
    await renderizar(<TelaCargaExercicio exercicioId="nao-existe" />);
    expect(await screen.findByText('Ainda não há séries válidas deste exercício.')).toBeInTheDocument();
  });
});

describe('TelaPeso', () => {
  it('registra com vírgula, corrige e exclui', async () => {
    const user = userEvent.setup();
    const { banco } = await renderizar(<TelaPeso />);
    expect(await screen.findByText('Nenhum registro ainda.')).toBeInTheDocument();
    const novo = screen.getByRole('form', { name: 'Novo registro' });
    expect(within(novo).getByLabelText('Data')).toHaveValue('2026-12-14');

    await user.type(within(novo).getByLabelText('Peso (kg)'), '82,5');
    await user.click(within(novo).getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByRole('img', { name: /1 registro, 82,5 kg em 14\/12\/2026/ })).toBeInTheDocument();
    expect(within(novo).getByRole('status')).toHaveTextContent('Registro salvo.');
    expect(within(novo).getByLabelText('Peso (kg)')).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Corrigir registro de 14/12/2026' }));
    const dialogo = screen.getByRole('dialog', { name: 'Corrigir registro' });
    const campo = within(dialogo).getByLabelText('Peso (kg)');
    expect(campo).toHaveValue('82,5');
    await user.clear(campo);
    await user.type(campo, '81,2');
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar correção' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('img', { name: /81,2 kg/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Excluir registro de 14/12/2026' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText('Registro excluído.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Histórico do peso' })).toHaveFocus();
    expect(screen.getByText('Nenhum registro ainda.')).toBeInTheDocument();
    expect(await lerPeso(banco)).toEqual([]);
  });

  it('recusa valor fora da faixa, data no futuro e data repetida, sem gravar', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await salvarPeso(banco, { data: '2026-12-14', kg: 80 }, SEGUNDA);
    await renderizar(<TelaPeso />, { banco });
    const novo = screen.getByRole('form', { name: 'Novo registro' });
    const peso = within(novo).getByLabelText('Peso (kg)');
    const registrar = within(novo).getByRole('button', { name: 'Registrar' });

    await user.type(peso, '8');
    await user.click(registrar);
    expect(within(novo).getByRole('alert')).toHaveTextContent('de 20 a 400');
    expect(peso).toHaveAttribute('aria-invalid', 'true');

    await user.clear(peso);
    await user.type(peso, '81');
    await user.click(registrar);
    await waitFor(() => {
      expect(within(novo).getByRole('alert')).toHaveTextContent('Já há um registro em 14/12/2026');
    });

    escolherData(novo, '2026-12-15');
    await user.click(registrar);
    expect(within(novo).getByRole('alert')).toHaveTextContent('A data não pode ser no futuro.');
    expect(await lerPeso(banco)).toHaveLength(1);
  });

  it('a correção com erro fica no diálogo; cancelar não grava', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await salvarPeso(banco, { data: '2026-12-01', kg: 84 }, SEGUNDA);
    await salvarPeso(banco, { data: '2026-12-10', kg: 82 }, SEGUNDA);
    await renderizar(<TelaPeso />, { banco });
    expect(await screen.findByText(/-2 kg desde 01\/12\/2026/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Corrigir registro de 10/12/2026' }));
    const dialogo = screen.getByRole('dialog');
    escolherData(dialogo, '2026-12-01');
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar correção' }));
    await waitFor(() => {
      expect(within(dialogo).getByRole('alert')).toHaveTextContent('Já há um registro em 01/12/2026');
    });
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect((await lerPeso(banco)).map((r) => r.data)).toEqual(['2026-12-01', '2026-12-10']);
  });
});

describe('TelaMedidas', () => {
  it('registra por tipo, mostra o tipo registrado e permite alternar', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await salvarMedida(banco, { data: '2026-12-01', tipo: 'Cintura', valor: 90 }, SEGUNDA);
    await renderizar(<TelaMedidas />, { banco });
    expect(await screen.findByRole('heading', { level: 2, name: 'Cintura' })).toBeInTheDocument();
    const novo = screen.getByRole('form', { name: 'Novo registro' });

    await user.click(within(novo).getByRole('button', { name: 'Braço direito' }));
    await user.type(within(novo).getByLabelText('Valor (cm)'), '35,5');
    await user.click(within(novo).getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Braço direito' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /35,5 cm/ })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Mostrar o histórico de'), 'Cintura');
    expect(screen.getByRole('img', { name: /90 cm/ })).toBeInTheDocument();
    expect(await lerMedidas(banco)).toHaveLength(2);
  });

  it('excluir o último registro de um tipo avisa e não perde o foco', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await salvarMedida(banco, { data: '2026-12-01', tipo: 'Cintura', valor: 90 }, SEGUNDA);
    await salvarMedida(banco, { data: '2026-12-01', tipo: 'Quadril', valor: 100 }, SEGUNDA);
    await renderizar(<TelaMedidas />, { banco });
    await user.click(await screen.findByRole('button', { name: 'Excluir registro de 01/12/2026' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Quadril' })).toBeInTheDocument();
    const aviso = screen.getByText('Cintura: último registro excluído.');
    await waitFor(() => {
      expect(aviso.closest('[tabindex="-1"]')).toHaveFocus();
    });
  });

  it('sem nome de medida não grava; a correção pode mudar o tipo', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await renderizar(<TelaMedidas />, { banco });
    expect(await screen.findByText('Nenhuma medida registrada ainda.')).toBeInTheDocument();
    const novo = screen.getByRole('form', { name: 'Novo registro' });
    await user.type(within(novo).getByLabelText('Valor (cm)'), '58');
    await user.click(within(novo).getByRole('button', { name: 'Registrar' }));
    expect(within(novo).getByRole('alert')).toHaveTextContent('Digite o nome da medida.');

    await user.type(within(novo).getByLabelText('Medida'), 'Coxa');
    await user.click(within(novo).getByRole('button', { name: 'Registrar' }));
    await user.click(await screen.findByRole('button', { name: 'Corrigir registro de 14/12/2026' }));
    const dialogo = screen.getByRole('dialog');
    await user.clear(within(dialogo).getByLabelText('Medida'));
    await user.type(within(dialogo).getByLabelText('Medida'), 'Coxa esquerda');
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar correção' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Coxa esquerda' })).toBeInTheDocument();
    expect((await lerMedidas(banco)).map((m) => m.tipo)).toEqual(['Coxa esquerda']);
  });
});

describe('navegação', () => {
  it('do Início à Evolução e entre as três partes', async () => {
    vi.mocked(useRegisterSW).mockReturnValue({
      needRefresh: [false, vi.fn()],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: vi.fn(() => Promise.resolve()),
    });
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    window.location.hash = '';
    render(<App usar={(acao) => acao(banco)} agora={() => SEGUNDA} />);
    await user.click(await screen.findByRole('link', { name: 'Evolução' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Cargas' })).toBeInTheDocument();
    for (const [aba, titulo] of [
      ['Peso corporal', 'Peso corporal'],
      ['Medidas', 'Medidas'],
      ['Cargas', 'Cargas'],
    ] as const) {
      await user.click(within(screen.getByRole('navigation', { name: 'Evolução' })).getByRole('link', { name: aba }));
      expect(await screen.findByRole('heading', { level: 1, name: titulo })).toBeInTheDocument();
      expect(within(screen.getByRole('navigation', { name: 'Evolução' })).getByRole('link', { name: aba })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
  });
});
