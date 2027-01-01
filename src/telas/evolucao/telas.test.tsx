import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { App } from '../../App';
import { ProvedorDados } from '../../ui';
import { atualizar, criar, excluir, listarAtivos } from '../../dados/repositorio';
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
const SESSAO = {
  fim: null,
  sono: null,
  energia: null,
  estresse: null,
  dor_articular: null,
  reduzir_5: false,
  pulou_checkin: true,
  so_cansaco: null,
} as const;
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
    const titulo = await screen.findByRole('heading', { level: 1, name: 'Supino máquina' });
    // O foco vem num efeito, que pode rodar depois de o título aparecer.
    await waitFor(() => {
      expect(titulo).toHaveFocus();
    });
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
      const sessao = await criar(banco, 'sessao', { ...SESSAO, treino_id: UPPER_A, inicio: quando.toISOString() }, SEGUNDA);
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

    await user.click(screen.getByRole('button', { name: /^Corrigir registro de 14\/12\/2026:/ }));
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

    await user.click(screen.getByRole('button', { name: /^Excluir registro de 14\/12\/2026:/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText('Registro excluído.')).toBeInTheDocument();
    // O aviso sai antes de a lista recarregar.
    expect(await screen.findByText('Nenhum registro ainda.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Histórico do peso' })).toHaveFocus();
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
    await user.click(screen.getByRole('button', { name: /^Corrigir registro de 10\/12\/2026:/ }));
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
    await user.click(await screen.findByRole('button', { name: /^Excluir registro de 01\/12\/2026:/ }));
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
    await user.click(await screen.findByRole('button', { name: /^Corrigir registro de 14\/12\/2026:/ }));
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
    // Aparelho que já abriu o app antes: só a primeira abertura leva às boas-vindas.
    await semearTreinos(banco, SEGUNDA);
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

describe('virada do dia com o app aberto', () => {
  const AMANHA = new Date('2026-12-15T15:00:00.000Z');

  async function abrirPeso() {
    const banco = await bancoDeTeste(SEGUNDA);
    const relogio = { agora: SEGUNDA };
    render(
      <ProvedorDados usar={(acao) => acao(banco)} agora={() => relogio.agora}>
        <TelaPeso />
      </ProvedorDados>,
    );
    return { banco, relogio, novo: screen.getByRole('form', { name: 'Novo registro' }) };
  }

  it('a data intocada passa a ser hoje quando o app volta à tela', async () => {
    const { relogio, novo } = await abrirPeso();
    expect(within(novo).getByLabelText('Data')).toHaveValue('2026-12-14');
    relogio.agora = AMANHA;
    fireEvent(document, new Event('visibilitychange'));
    expect(within(novo).getByLabelText('Data')).toHaveValue('2026-12-15');
  });

  it('no envio, a data intocada é a de hoje', async () => {
    const user = userEvent.setup();
    const { banco, relogio, novo } = await abrirPeso();
    await user.type(within(novo).getByLabelText('Peso (kg)'), '80');
    relogio.agora = AMANHA;
    await user.click(within(novo).getByRole('button', { name: 'Registrar' }));
    await waitFor(async () => {
      expect((await lerPeso(banco)).map((r) => r.data)).toEqual(['2026-12-15']);
    });
  });

  it('a data escolhida pela pessoa não muda', async () => {
    const { relogio, novo } = await abrirPeso();
    escolherData(novo, '2026-12-10');
    relogio.agora = AMANHA;
    fireEvent(document, new Event('visibilitychange'));
    expect(within(novo).getByLabelText('Data')).toHaveValue('2026-12-10');
  });
});

describe('avisos, foco e rótulos', () => {
  async function corrigir(user: ReturnType<typeof userEvent.setup>, campo: string, texto: string) {
    await user.click(await screen.findByRole('button', { name: /^Corrigir registro/ }));
    const dialogo = screen.getByRole('dialog');
    await user.clear(within(dialogo).getByLabelText(campo));
    await user.type(within(dialogo).getByLabelText(campo), texto);
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar correção' }));
  }

  it('anuncia "Correção salva" e deixa o foco no título da lista', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await salvarPeso(banco, { data: '2026-12-10', kg: 82 }, SEGUNDA);
    await renderizar(<TelaPeso />, { banco });
    await corrigir(user, 'Peso (kg)', '81');
    expect(await screen.findByText('Correção salva.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Histórico do peso' })).toHaveFocus();
    });
  });

  it('correção que muda o tipo anuncia e não perde o foco', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await salvarMedida(banco, { data: '2026-12-01', tipo: 'Coxa', valor: 58 }, SEGUNDA);
    await renderizar(<TelaMedidas />, { banco });
    await corrigir(user, 'Medida', 'Panturrilha');
    const titulo = await screen.findByRole('heading', { level: 2, name: 'Panturrilha' });
    expect(screen.getByText('Correção salva.')).toBeInTheDocument();
    expect(titulo).toHaveFocus();
  });

  it('o rótulo dos botões inclui o valor (registros repetidos após "Juntar")', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    await criar(banco, 'peso_corporal', { data: '2026-12-10', kg: 81 }, SEGUNDA);
    await criar(banco, 'peso_corporal', { data: '2026-12-10', kg: 82.5 }, SEGUNDA);
    await renderizar(<TelaPeso />, { banco });
    expect(await screen.findByRole('button', { name: 'Corrigir registro de 10/12/2026: 81 kg' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir registro de 10/12/2026: 82,5 kg' })).toBeInTheDocument();
  });

  it('valor importado com muitas casas vem arredondado e a correção não trava', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await criar(banco, 'peso_corporal', { data: '2026-12-10', kg: 82.456789 }, SEGUNDA);
    await renderizar(<TelaPeso />, { banco });
    await user.click(await screen.findByRole('button', { name: /^Corrigir registro/ }));
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByLabelText('Peso (kg)')).toHaveValue('82,46');
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar correção' }));
    expect(await screen.findByText('Correção salva.')).toBeInTheDocument();
    expect((await lerPeso(banco))[0]?.kg).toBe(82.46);
  });

  it('o erro fica ligado ao campo errado', async () => {
    const user = userEvent.setup();
    await renderizar(<TelaPeso />);
    const novo = screen.getByRole('form', { name: 'Novo registro' });
    const peso = within(novo).getByLabelText('Peso (kg)');
    expect(peso).not.toHaveAttribute('aria-describedby');
    await user.click(within(novo).getByRole('button', { name: 'Registrar' }));
    expect(peso).toHaveAccessibleDescription(/de 20 a 400/);
    expect(within(novo).getByLabelText('Data')).not.toHaveAttribute('aria-describedby');
  });

  it('"Mostrar todos" leva o foco à primeira linha que apareceu', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    for (let dia = 1; dia <= 22; dia += 1) {
      await criar(banco, 'peso_corporal', { data: `2026-11-${String(dia).padStart(2, '0')}`, kg: 80 }, SEGUNDA);
    }
    await renderizar(<TelaPeso />, { banco });
    await user.click(await screen.findByRole('button', { name: 'Mostrar todos os 22 registros' }));
    expect(screen.getByRole('rowheader', { name: '02/11/2026' })).toHaveFocus();
  });

  it('peso do corpo: repetições no gráfico, no recorde e na lista, sem carga nem volume zerados', async () => {
    const { banco, exercicio } = await bancoComTreinos();
    const series = await listarAtivos(banco, 'serie');
    for (const serie of series) await atualizar(banco, 'serie', serie.id, { peso_kg: 0 }, SEGUNDA);
    const { unmount } = await renderizar(<TelaCargaExercicio exercicioId={exercicio.id} />, { banco });
    expect(await screen.findByRole('img', { name: /^Repetições máximas por treino: 2 registros, de 8 reps/ })).toBeInTheDocument();
    expect(screen.getByText('Recorde de repetições')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Volume' })).not.toBeInTheDocument();
    expect(screen.queryByText(/0 kg/)).not.toBeInTheDocument();
    unmount();
    await renderizar(<TelaCargas />, { banco });
    expect(await screen.findByRole('link', { name: /Recorde 8 repetições/ })).toBeInTheDocument();
  });

  it('"Mostrar todos" nos treinos também não perde o foco', async () => {
    const user = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const { exercicio } = await exercicioNoTreino(banco, UPPER_A, 'Remada');
    for (let dia = 1; dia <= 21; dia += 1) {
      const quando = new Date(Date.UTC(2026, 9, dia, 15));
      const sessao = await criar(banco, 'sessao', { ...SESSAO, treino_id: UPPER_A, inicio: quando.toISOString() }, SEGUNDA);
      await registrarSerie(banco, sessao.id, exercicio.id, 'valida', quando);
    }
    await renderizar(<TelaCargaExercicio exercicioId={exercicio.id} />, { banco });
    await user.click(await screen.findByRole('button', { name: 'Mostrar todos os 21 treinos' }));
    expect(screen.getByRole('rowheader', { name: '01/10/2026' })).toHaveFocus();
  });
});
