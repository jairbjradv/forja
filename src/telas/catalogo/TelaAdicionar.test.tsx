import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { carregarCatalogo } from '../../catalogo/carregar';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { atualizar, listarAtivos } from '../../dados/repositorio';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste, primeiro } from '../../test/dados';
import { exercicioNoTreino } from '../../test/treinos';
import { SEGUNDA, renderizar } from '../../test/ui';
import { RESULTADOS_POR_VEZ } from './busca';
import { TelaAdicionar } from './TelaAdicionar';

vi.mock('../../catalogo/carregar', () => ({ carregarCatalogo: vi.fn() }));

const UPPER_A = idTreinoSemente(0);
const LOWER_A = idTreinoSemente(1);

function entrada(i: string, p: string, e: string, extra: Partial<EntradaCatalogo> = {}): EntradaCatalogo {
  return { i, p, e, q: 'maquina', s: 'alta', m: 'quadriceps', x: [], ...extra };
}

const HACK = entrada('f001', 'Agachamento hack (máquina)', 'hack squat', { x: ['gluteos', 'posteriores'] });
const SUPINO = entrada('f002', 'Supino reto com barra', 'barbell bench press', {
  q: 'barra',
  s: 'media',
  m: 'peito',
  x: ['triceps', 'ombros'],
});
const ROSCA = entrada('f003', 'Rosca direta', 'barbell curl', { q: 'barra', s: 'media', m: 'biceps' });
const ELEVACAO = entrada('f004', 'Elevação lateral', 'lateral raise', { q: 'halter', s: 'media', m: 'ombros' });
const POLICHINELO = entrada('f005', 'Polichinelo', 'jumping jack', { q: 'peso_corporal', s: 'media', m: 'outros', x: ['panturrilha'] });
const BICICLETA = entrada('f006', 'Bicicleta ergométrica', 'stationary bike', { q: 'outros', s: 'media', m: 'outros' });
const MALICIOSO = entrada('f201', '<img src=x onerror=alert(1)> Remada', 'evil <script>alert(2)</script> row', {
  m: 'costas',
});
const CATALOGO: readonly EntradaCatalogo[] = [HACK, SUPINO, ROSCA, ELEVACAO, POLICHINELO, BICICLETA, MALICIOSO];

async function abrir(catalogo: readonly EntradaCatalogo[] = CATALOGO, treinoId = UPPER_A) {
  vi.mocked(carregarCatalogo).mockResolvedValue(catalogo);
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  return renderizar(<TelaAdicionar treinoId={treinoId} />, { banco });
}

function nomesDaLista(): string[] {
  const lista = screen.getByRole('list');
  return within(lista)
    .queryAllByRole('listitem')
    .map((li) => li.querySelector('.catalogo-resultado__nome')?.textContent ?? '');
}

beforeEach(() => {
  vi.mocked(carregarCatalogo).mockReset();
});

describe('TelaAdicionar: busca', () => {
  it('mostra carregando, depois a lista com o contador e o link para criar exercício novo', async () => {
    let liberar: (itens: readonly EntradaCatalogo[]) => void = () => undefined;
    vi.mocked(carregarCatalogo).mockReturnValue(
      new Promise((resolver) => {
        liberar = resolver;
      }),
    );
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await renderizar(<TelaAdicionar treinoId={UPPER_A} />, { banco });
    expect(await screen.findByText('Carregando a lista de exercícios…')).toBeInTheDocument();
    liberar(CATALOGO);
    expect(await screen.findByText('7 de 7 exercícios')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Adicionar exercício' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para Upper A' })).toHaveAttribute('href', `#/treino/${UPPER_A}`);
    expect(screen.getByRole('link', { name: /Criar exercício novo/ })).toHaveAttribute('href', `#/treino/${UPPER_A}/novo`);
    const primeiroItem = screen.getByRole('button', { name: /Agachamento hack/ });
    expect(primeiroItem).toHaveTextContent('Máquina · Quadríceps');
  });

  it('busca sem acento e sem diferença de maiúsculas, em português e em inglês', async () => {
    const usuario = userEvent.setup();
    await abrir();
    const campo = await screen.findByRole('searchbox', { name: 'Buscar exercício' });
    await usuario.type(campo, 'ELEVACAO LATERAL');
    expect(await screen.findByText('1 de 7 exercícios')).toBeInTheDocument();
    expect(nomesDaLista()).toEqual(['Elevação lateral']);

    await usuario.clear(campo);
    await usuario.type(campo, 'Bench Press');
    expect(await screen.findByText('1 de 7 exercícios')).toBeInTheDocument();
    expect(nomesDaLista()).toEqual(['Supino reto com barra']);

    await usuario.clear(campo);
    await usuario.type(campo, 'hack agacha');
    await waitFor(() => {
      expect(nomesDaLista()).toEqual(['Agachamento hack (máquina)']);
    });
  });

  it('avisa quando nada é encontrado', async () => {
    const usuario = userEvent.setup();
    await abrir();
    await usuario.type(await screen.findByRole('searchbox', { name: 'Buscar exercício' }), 'xyzzy');
    expect(await screen.findByText('Nenhum exercício encontrado.')).toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByRole('link', { name: /Criar exercício novo/ })).toBeInTheDocument();
  });

  it('filtra por região; o que está fora das metas só aparece em Todos', async () => {
    const usuario = userEvent.setup();
    await abrir();
    await screen.findByText('7 de 7 exercícios');
    const todos = screen.getByRole('button', { name: 'Todos' });
    expect(todos).toHaveAttribute('aria-pressed', 'true');

    await usuario.click(screen.getByRole('button', { name: 'Peito' }));
    expect(await screen.findByText('1 de 7 exercícios')).toBeInTheDocument();
    expect(nomesDaLista()).toEqual(['Supino reto com barra']);
    expect(screen.getByRole('button', { name: 'Peito' })).toHaveAttribute('aria-pressed', 'true');
    expect(todos).toHaveAttribute('aria-pressed', 'false');

    await usuario.click(screen.getByRole('button', { name: 'Braços' }));
    expect(nomesDaLista()).toEqual(['Rosca direta']);
    await usuario.click(screen.getByRole('button', { name: 'Pernas' }));
    expect(nomesDaLista()).toEqual(['Agachamento hack (máquina)']);
    await usuario.click(screen.getByRole('button', { name: 'Ombros' }));
    expect(nomesDaLista()).toEqual(['Elevação lateral']);
    await usuario.click(screen.getByRole('button', { name: 'Abdômen' }));
    expect(await screen.findByText('Nenhum exercício encontrado.')).toBeInTheDocument();

    await usuario.click(todos);
    expect(await screen.findByText('7 de 7 exercícios')).toBeInTheDocument();
    expect(nomesDaLista()).toContain('Polichinelo');
    expect(nomesDaLista()).toContain('Bicicleta ergométrica');
  });

  it('combina texto e região', async () => {
    const usuario = userEvent.setup();
    await abrir();
    await screen.findByText('7 de 7 exercícios');
    await usuario.click(screen.getByRole('button', { name: 'Peito' }));
    await usuario.type(screen.getByRole('searchbox'), 'rosca');
    expect(await screen.findByText('Nenhum exercício encontrado.')).toBeInTheDocument();
  });

  it('limita a lista e libera mais resultados com "Mostrar mais"', async () => {
    const usuario = userEvent.setup();
    const muitos = Array.from({ length: 120 }, (_, n) => entrada(`r${String(n)}`, `Remada ${String(n).padStart(3, '0')}`, `row ${String(n)}`));
    await abrir([...muitos, HACK]);
    expect(await screen.findByText('121 de 121 exercícios, mostrando 50')).toBeInTheDocument();
    expect(nomesDaLista()).toHaveLength(RESULTADOS_POR_VEZ);

    await usuario.click(screen.getByRole('button', { name: 'Mostrar mais' }));
    expect(await screen.findByText('121 de 121 exercícios, mostrando 100')).toBeInTheDocument();
    expect(nomesDaLista()).toHaveLength(100);

    await usuario.click(screen.getByRole('button', { name: 'Mostrar mais' }));
    expect(await screen.findByText('121 de 121 exercícios')).toBeInTheDocument();
    expect(nomesDaLista()).toHaveLength(121);
    expect(screen.queryByRole('button', { name: 'Mostrar mais' })).not.toBeInTheDocument();
  });

  it('voltar a 50 resultados quando a busca muda', async () => {
    const usuario = userEvent.setup();
    const muitos = Array.from({ length: 120 }, (_, n) => entrada(`r${String(n)}`, `Remada ${String(n)}`, `row ${String(n)}`));
    await abrir(muitos);
    await screen.findByText('120 de 120 exercícios, mostrando 50');
    await usuario.click(screen.getByRole('button', { name: 'Mostrar mais' }));
    await screen.findByText('120 de 120 exercícios, mostrando 100');
    await usuario.type(screen.getByRole('searchbox'), 'remada 11');
    // "remada" e "11": 11 e 110 a 119 = 11 resultados
    expect(await screen.findByText('11 de 120 exercícios')).toBeInTheDocument();
    expect(nomesDaLista()).toHaveLength(11);
  });

  it('mostra nomes com HTML como texto, sem criar elementos', async () => {
    const usuario = userEvent.setup();
    const { container } = await abrir();
    await usuario.type(await screen.findByRole('searchbox'), 'remada');
    expect(await screen.findByText('<img src=x onerror=alert(1)> Remada')).toBeInTheDocument();
    expect(container.querySelector('img[src="x"], img[onerror]')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    // A busca também acha pelo nome em inglês com HTML.
    await usuario.clear(screen.getByRole('searchbox'));
    await usuario.type(screen.getByRole('searchbox'), 'alert(2)');
    expect(await screen.findByText('1 de 7 exercícios')).toBeInTheDocument();
  });
});

describe('TelaAdicionar: falha ao carregar', () => {
  it('mostra o erro e deixa tentar de novo', async () => {
    const usuario = userEvent.setup();
    vi.mocked(carregarCatalogo).mockRejectedValueOnce(new Error('sem rede')).mockResolvedValue(CATALOGO);
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await renderizar(<TelaAdicionar treinoId={UPPER_A} />, { banco });
    expect(await screen.findByText(/Não foi possível carregar a lista de exercícios/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Criar exercício novo' })).toHaveAttribute('href', `#/treino/${UPPER_A}/novo`);
    await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('7 de 7 exercícios')).toBeInTheDocument();
    expect(carregarCatalogo).toHaveBeenCalledTimes(2);
  });

  it('treino inexistente', async () => {
    await abrir(CATALOGO, 'nao-existe');
    expect(await screen.findByText(/Este treino não existe mais/)).toBeInTheDocument();
  });
});

describe('TelaAdicionar: escolher e adicionar', () => {
  it('confirma com 3 séries, ajusta e cria o exercício e a ligação ao fim do treino', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await exercicioNoTreino(banco, UPPER_A, 'Remada baixa', { ordem: 4 });
    vi.mocked(carregarCatalogo).mockResolvedValue(CATALOGO);
    await renderizar(<TelaAdicionar treinoId={UPPER_A} />, { banco });

    await usuario.click(await screen.findByRole('button', { name: /Agachamento hack/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Agachamento hack (máquina)' })).toHaveFocus();
    expect(screen.getByText(/estabilidade alta/)).toBeInTheDocument();
    expect(screen.getByText(/Secundários \(conta ½\): Glúteos, Posteriores/)).toBeInTheDocument();
    const series = screen.getByRole('textbox', { name: /Séries válidas planejadas em Upper A/ });
    expect(series).toHaveValue('3');
    await usuario.click(screen.getByRole('button', { name: /Aumentar Séries válidas/ }));
    expect(series).toHaveValue('4');

    await usuario.click(screen.getByRole('button', { name: 'Adicionar ao Upper A' }));
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });

    const exercicios = await listarAtivos(banco, 'exercicio');
    const criado = exercicios.find((e) => e.catalogo_id === 'f001');
    expect(criado).toMatchObject({
      nome: 'Agachamento hack (máquina)',
      equipamento: 'maquina',
      estabilidade: 'alta',
      incremento_kg: 2,
      musculos_principais: ['quadriceps'],
      musculos_secundarios: ['gluteos', 'posteriores'],
    });
    const ligacoes = (await listarAtivos(banco, 'treino_exercicio')).filter((l) => l.exercicio_id === criado?.id);
    expect(ligacoes).toHaveLength(1);
    expect(primeiro(ligacoes)).toMatchObject({ treino_id: UPPER_A, ordem: 5, series_planejadas: 4 });
  });

  it('halter usa incremento de 2 kg', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Elevação lateral/ }));
    await usuario.click(await screen.findByRole('button', { name: 'Adicionar ao Upper A' }));
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'exercicio')).toHaveLength(1);
    });
    expect(primeiro(await listarAtivos(banco, 'exercicio'))).toMatchObject({ equipamento: 'halter', incremento_kg: 2 });
  });

  it('"Escolher outro" volta à busca com o texto e o foco no campo', async () => {
    const usuario = userEvent.setup();
    await abrir();
    const campo = await screen.findByRole('searchbox');
    await usuario.type(campo, 'rosca');
    await screen.findByText('1 de 7 exercícios');
    await usuario.click(screen.getByRole('button', { name: /Rosca direta/ }));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    const escolherOutro = await screen.findByRole('button', { name: 'Escolher outro' });
    expect(escolherOutro).toHaveClass('botao--texto');
    expect(escolherOutro).not.toHaveClass('botao--texto-perigo');
    await usuario.click(escolherOutro);
    expect(await screen.findByRole('searchbox')).toHaveValue('rosca');
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('reaproveita o exercício do mesmo catálogo em outro treino, sem duplicar', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    vi.mocked(carregarCatalogo).mockResolvedValue(CATALOGO);

    const primeira = await renderizar(<TelaAdicionar treinoId={UPPER_A} />, { banco });
    await usuario.click(await screen.findByRole('button', { name: /Supino reto/ }));
    await usuario.click(await screen.findByRole('button', { name: 'Adicionar ao Upper A' }));
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'treino_exercicio')).toHaveLength(1);
    });
    primeira.unmount();

    await renderizar(<TelaAdicionar treinoId={LOWER_A} />, { banco });
    await usuario.click(await screen.findByRole('button', { name: /Supino reto/ }));
    // Já cadastrado: não oferece Ajustar (é o mesmo exercício).
    expect(await screen.findByRole('button', { name: 'Adicionar ao Lower A' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Ajustar' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Adicionar ao Lower A' }));
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'treino_exercicio')).toHaveLength(2);
    });
    const exercicios = await listarAtivos(banco, 'exercicio');
    expect(exercicios).toHaveLength(1);
    const ligacoes = await listarAtivos(banco, 'treino_exercicio');
    expect(new Set(ligacoes.map((l) => l.exercicio_id))).toEqual(new Set([primeiro(exercicios).id]));
    expect(ligacoes.map((l) => l.treino_id).sort()).toEqual([UPPER_A, LOWER_A].sort());
  });

  it('avisa e não adiciona o mesmo exercício duas vezes ao mesmo treino', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    vi.mocked(carregarCatalogo).mockResolvedValue(CATALOGO);
    const primeira = await renderizar(<TelaAdicionar treinoId={UPPER_A} />, { banco });
    await usuario.click(await screen.findByRole('button', { name: /Rosca direta/ }));
    await usuario.click(await screen.findByRole('button', { name: 'Adicionar ao Upper A' }));
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'treino_exercicio')).toHaveLength(1);
    });
    primeira.unmount();

    // A tela de adicionar volta a ser aberta para o mesmo treino.
    await renderizar(<TelaAdicionar treinoId={UPPER_A} />, { banco });
    const rosca = await screen.findByRole('button', { name: /Rosca direta/ });
    expect(rosca).toHaveTextContent('já está neste treino');
    await usuario.click(rosca);
    expect(await screen.findByText('Este exercício já está em Upper A.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar ao Upper A' })).toBeDisabled();
    expect(await listarAtivos(banco, 'treino_exercicio')).toHaveLength(1);
  });

  it('com um exercício próprio de mesmo nome, adiciona esse mesmo, sem mudar nada nele', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const { exercicio } = await exercicioNoTreino(banco, LOWER_A, 'agachamento hack (maquina)');
    vi.mocked(carregarCatalogo).mockResolvedValue(CATALOGO);
    await renderizar(<TelaAdicionar treinoId={UPPER_A} />, { banco });

    await usuario.click(await screen.findByRole('button', { name: /Agachamento hack/ }));
    const adicionar = await screen.findByRole('button', { name: 'Adicionar ao Upper A' });
    // É o exercício que a pessoa já tem: não há o que ajustar.
    expect(screen.queryByRole('button', { name: 'Ajustar' })).not.toBeInTheDocument();
    await usuario.click(adicionar);
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'treino_exercicio')).toHaveLength(2);
    });
    expect(await listarAtivos(banco, 'exercicio')).toEqual([exercicio]);
    expect(screen.queryByText(/Já existe um exercício/)).not.toBeInTheDocument();
  });

  it('mostra erro claro se a gravação falhar e deixa tentar de novo', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Rosca direta/ }));
    const adicionar = await screen.findByRole('button', { name: 'Adicionar ao Upper A' });
    // Só as gravações falham (disco cheio); as leituras seguem funcionando.
    const original = banco.transaction.bind(banco);
    vi.spyOn(banco, 'transaction').mockImplementation((tabelas, modo, opcoes) => {
      if (modo === 'readwrite') throw new DOMException('cheio', 'QuotaExceededError');
      return original(tabelas, modo, opcoes);
    });
    await usuario.click(adicionar);
    expect(await screen.findByText(/Não há espaço livre no aparelho/)).toBeInTheDocument();
    expect(await listarAtivos(banco, 'exercicio')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Adicionar ao Upper A' })).toBeEnabled();
  });
});

describe('TelaAdicionar: Ajustar', () => {
  it('abre o formulário com os dados do catálogo; salvar guarda o ajuste ligado ao catálogo', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Supino reto/ }));
    await usuario.click(await screen.findByRole('button', { name: 'Ajustar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Ajustar exercício' })).toBeInTheDocument();
    const nome = await screen.findByLabelText('Nome');
    expect(nome).toHaveValue('Supino reto com barra');
    expect(screen.getByRole('radio', { name: 'Barra' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Média' })).toBeChecked();
    expect(within(screen.getByRole('group', { name: 'Músculo principal' })).getByRole('checkbox', { name: 'Peito' })).toBeChecked();
    expect(within(screen.getByRole('group', { name: /Músculo secundário/ })).getByRole('checkbox', { name: 'Tríceps' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Upper A' })).toBeChecked();

    await usuario.clear(nome);
    await usuario.type(nome, 'Supino meu');
    await usuario.click(screen.getByRole('button', { name: 'Salvar exercício' }));
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'treino_exercicio')).toHaveLength(1);
    });
    expect(primeiro(await listarAtivos(banco, 'exercicio'))).toMatchObject({ catalogo_id: 'f002', nome: 'Supino meu' });
  });

  it('leva as séries escolhidas no painel para o formulário, e o "Voltar" não as perde', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Supino reto/ }));
    const aumentar = await screen.findByRole('button', { name: /Aumentar Séries válidas planejadas/ });
    await usuario.click(aumentar);
    await usuario.click(aumentar);
    await usuario.click(screen.getByRole('button', { name: 'Ajustar' }));

    expect(await screen.findByRole('textbox', { name: 'Séries válidas em Upper A' })).toHaveValue('5');
    await usuario.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('textbox', { name: /Séries válidas planejadas em Upper A/ })).toHaveValue('5');

    await usuario.click(screen.getByRole('button', { name: 'Ajustar' }));
    await screen.findByLabelText('Nome');
    await usuario.click(screen.getByRole('button', { name: 'Salvar exercício' }));
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'treino_exercicio')).toHaveLength(1);
    });
    expect(primeiro(await listarAtivos(banco, 'treino_exercicio')).series_planejadas).toBe(5);
  });

  it('começa de novo com 3 séries ao escolher outro exercício', async () => {
    const usuario = userEvent.setup();
    await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Supino reto/ }));
    await usuario.click(await screen.findByRole('button', { name: /Aumentar Séries válidas planejadas/ }));
    await usuario.click(screen.getByRole('button', { name: 'Escolher outro' }));
    await usuario.click(await screen.findByRole('button', { name: /Rosca direta/ }));
    expect(await screen.findByRole('textbox', { name: /Séries válidas planejadas em Upper A/ })).toHaveValue('3');
  });

  it('"Voltar" desfaz o ajuste e volta à confirmação', async () => {
    const usuario = userEvent.setup();
    await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Rosca direta/ }));
    await usuario.click(await screen.findByRole('button', { name: 'Ajustar' }));
    await usuario.click(await screen.findByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('button', { name: 'Adicionar ao Upper A' })).toBeInTheDocument();
  });
});

describe('TelaAdicionar: desenhos', () => {
  const desenhos = (raiz: HTMLElement): (string | null)[] => [...raiz.querySelectorAll('img')].map((i) => i.getAttribute('src'));
  const arquivo = (nome: string): string => `${import.meta.env.BASE_URL}desenhos/${nome}.svg`;
  /** Só o par grande do painel (as miniaturas da busca ficam de fora). */
  const noPainel = (raiz: HTMLElement): (string | null)[] =>
    [...raiz.querySelectorAll('.desenho img')].map((i) => i.getAttribute('src'));

  it('aparecem na busca e no painel; quem não tem desenho fica sem imagem', async () => {
    const usuario = userEvent.setup();
    const { container } = await abrir([HACK, MALICIOSO]);
    await screen.findByText('2 de 2 exercícios');
    expect(desenhos(container)).toEqual([arquivo('0042-tension')]);

    await usuario.click(screen.getByRole('button', { name: /Agachamento hack/ }));
    await screen.findByRole('heading', { level: 2, name: 'Agachamento hack (máquina)' });
    expect(noPainel(container)).toEqual([arquivo('0042-relaxation'), arquivo('0042-tension')]);
  });

  it('aparecem também no painel de alternativa', async () => {
    const usuario = userEvent.setup();
    vi.mocked(carregarCatalogo).mockResolvedValue(CATALOGO);
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const { exercicio } = await exercicioNoTreino(banco, UPPER_A, 'Remada baixa');
    const { container } = await renderizar(<TelaAdicionar treinoId={UPPER_A} alternativaDe={exercicio.id} />, { banco });
    await usuario.click(await screen.findByRole('button', { name: /Rosca direta/ }));
    await screen.findByRole('button', { name: 'Usar como alternativa' });
    expect(noPainel(container)).toEqual([arquivo('0051-relaxation'), arquivo('0051-tension')]);
  });
});

describe('TelaAdicionar: exercício vindo do catálogo anterior', () => {
  it('é reconhecido pelo nome: avisa que já está no treino', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const { exercicio } = await exercicioNoTreino(banco, UPPER_A, 'rosca direta');
    await atualizar(banco, 'exercicio', exercicio.id, { catalogo_id: '0031' }, SEGUNDA);
    vi.mocked(carregarCatalogo).mockResolvedValue(CATALOGO);
    await renderizar(<TelaAdicionar treinoId={UPPER_A} />, { banco });

    const rosca = await screen.findByRole('button', { name: /Rosca direta/ });
    expect(rosca).toHaveTextContent('já está neste treino');
    await usuario.click(rosca);
    expect(await screen.findByRole('button', { name: 'Adicionar ao Upper A' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Ajustar' })).not.toBeInTheDocument();
  });
});
