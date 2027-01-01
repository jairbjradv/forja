import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { finalizarSessao } from '../../sessao/sessao';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { UsarBanco } from '../../dados/banco';
import { gravarDescansoS, gravarTimer, lerTimer } from '../../dados/estadoLocal';
import { atualizar, criar, listarAtivos, obter } from '../../dados/repositorio';
import { iniciarTimer } from '../../regras';
import { SEGUNDA } from '../../test/ui';
import {
  UPPER_A,
  bancoComExercicio,
  comecarTreino,
  criarRelogio,
  gravarBruto,
  registrar,
  renderizarCom,
  treinoAnterior,
  type Relogio,
} from '../../test/sessaoExercicio';
import { TelaExercicio } from './TelaExercicio';

function abrir(banco: IDBDatabase, exercicioId: string, relogio: Relogio = criarRelogio(), usar?: UsarBanco) {
  const usuario = userEvent.setup({ delay: null });
  const { unmount } = renderizarCom(<TelaExercicio treinoId={UPPER_A} exercicioId={exercicioId} />, banco, relogio, usar);
  return { usuario, relogio, unmount };
}

function campo(nome: string): HTMLInputElement {
  const el = screen.getByLabelText(nome);
  if (!(el instanceof HTMLInputElement)) throw new Error('não é um campo');
  return el;
}

async function digitar(usuario: ReturnType<typeof userEvent.setup>, nome: string, texto: string) {
  const el = campo(nome);
  await usuario.clear(el);
  await usuario.type(el, texto);
}

async function concluir(usuario: ReturnType<typeof userEvent.setup>) {
  const botao = screen.getByRole('button', { name: 'Concluir série' });
  await waitFor(() => {
    expect(botao).toBeEnabled();
  });
  await usuario.click(botao);
}

function escolherRir(usuario: ReturnType<typeof userEvent.setup>, rotulo: string) {
  return usuario.click(screen.getByRole('radio', { name: rotulo }));
}

function status(): HTMLElement {
  // O role=status do cartão de descanso vem antes; o da tela é o último.
  const ultimo = screen.getAllByRole('status').at(-1);
  if (ultimo === undefined) throw new Error('sem região de status');
  return ultimo;
}

/**
 * Espia só o intervalo de repintura do descanso (1000 ms): captura a função sem agendar nada
 * de verdade, e o teste decide quando "passa um segundo". O polling do Testing Library
 * (outros períodos) segue no relógio real. `restoreMocks` desfaz os espiões a cada teste.
 */
function espiarIntervalo() {
  const setReal = window.setInterval.bind(window);
  const limparReal = window.clearInterval.bind(window);
  const ativos = new Map<number, () => void>();
  let proximo = 9_000_000;
  vi.spyOn(window, 'setInterval').mockImplementation(((acao: () => void, ms?: number) => {
    if (ms !== 1000) return setReal(acao, ms);
    proximo += 1;
    ativos.set(proximo, acao);
    return proximo;
  }) as typeof window.setInterval);
  vi.spyOn(window, 'clearInterval').mockImplementation(((id?: number) => {
    if (id !== undefined && ativos.delete(id)) return;
    limparReal(id);
  }));
  return {
    ativos: (): number => ativos.size,
    /** Passa um segundo: dispara o intervalo, dentro de act. */
    tic(): void {
      act(() => {
        ativos.forEach((acao) => {
          acao();
        });
      });
    },
    aguardar: () =>
      waitFor(() => {
        expect(ativos.size).toBe(1);
      }),
  };
}

function statusDescanso(): HTMLElement {
  return within(screen.getByRole('region', { name: 'Descanso' })).getByRole('status');
}

/** Texto de todas as regiões de alerta da tela (a da tela e a do descanso). */
function alertas(): string {
  return screen
    .getAllByRole('alert')
    .map((a) => a.textContent)
    .join('');
}

describe('cabeçalho, referência e sessão', () => {
  it('mostra nome, equipamento, meta e descanso, e avisa quando é a primeira vez', async () => {
    const { banco, exercicio } = await bancoComExercicio(3);
    await comecarTreino(banco);
    abrir(banco, exercicio.id);
    expect(await screen.findByRole('heading', { level: 1, name: 'Cadeira extensora' })).toBeInTheDocument();
    expect(screen.getByText('Máquina · meta 3 séries válidas · descanso 90 s')).toBeInTheDocument();
    expect(screen.getByText('Sem referência: primeira vez neste exercício.')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma série hoje ainda.')).toBeInTheDocument();
    expect(screen.getByText('0 de 3 séries válidas hoje')).toBeInTheDocument();
    expect(campo('Peso (kg)')).toHaveValue('0');
    expect(campo('Repetições')).toHaveValue('10');
  });

  it('sem treino em andamento oferece começar ali mesmo, sem perguntas', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const { usuario } = abrir(banco, exercicio.id);
    await usuario.click(await screen.findByRole('button', { name: 'Começar treino' }));
    expect(await screen.findByRole('button', { name: 'Concluir série' })).toBeInTheDocument();
    expect(await listarAtivos(banco, 'sessao')).toMatchObject([
      { energia: null, reduzir_5: false, pulou_checkin: true, fim: null },
    ]);
  });

  it('treino ou exercício que não existem mostram aviso, sem travar', async () => {
    const { banco } = await bancoComExercicio();
    await comecarTreino(banco);
    abrir(banco, 'nao-existe');
    expect(await screen.findByRole('heading', { level: 1, name: 'Exercício não encontrado' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao treino' })).toHaveAttribute('href', `#/treino/${UPPER_A}`);
  });

  it('treino que não existe mostra aviso', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    renderizarCom(<TelaExercicio treinoId="nada" exercicioId={exercicio.id} />, banco, criarRelogio());
    expect(await screen.findByRole('heading', { level: 1, name: 'Treino não encontrado' })).toBeInTheDocument();
  });

  it('oferece "Editar exercício" apontando para a rota do treino de origem', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    abrir(banco, exercicio.id);
    const link = await screen.findByRole('link', { name: 'Editar exercício' });
    expect(link).toHaveAttribute('href', `#/treino/${UPPER_A}/exercicio/${exercicio.id}/editar`);
  });

  it('oferece "Terminar exercício", que volta à lista do treino', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    abrir(banco, exercicio.id);
    const link = await screen.findByRole('link', { name: 'Terminar exercício' });
    expect(link).toHaveAttribute('href', `#/treino/${UPPER_A}`);
  });

  it('não oferece "Editar exercício" quando o exercício ou o treino não existem', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    abrir(banco, 'nao-existe');
    await screen.findByRole('heading', { level: 1, name: 'Exercício não encontrado' });
    expect(screen.queryByRole('link', { name: 'Editar exercício' })).not.toBeInTheDocument();
    cleanup();
    renderizarCom(<TelaExercicio treinoId="nada" exercicioId={exercicio.id} />, banco, criarRelogio());
    await screen.findByRole('heading', { level: 1, name: 'Treino não encontrado' });
    expect(screen.queryByRole('link', { name: 'Editar exercício' })).not.toBeInTheDocument();
  });

  it('exercício que existe mas não está neste treino tem estado próprio e não registra série', async () => {
    const { banco } = await bancoComExercicio();
    await comecarTreino(banco);
    const outro = await criar(
      banco,
      'exercicio',
      {
        catalogo_id: null,
        nome: 'Rosca solta',
        equipamento: 'halter',
        estabilidade: 'media',
        incremento_kg: 2,
        musculos_principais: ['biceps'],
        musculos_secundarios: [],
      },
      SEGUNDA,
    );
    abrir(banco, outro.id);
    expect(await screen.findByText('Este exercício não está neste treino.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Concluir série' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Editar exercício' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao treino' })).toHaveAttribute('href', `#/treino/${UPPER_A}`);
  });

  it('mostra o desenho pelo id do catálogo ou, sem ele, pelo nome, sem gravar nada', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const desenhoDe = async (mudanca: { nome: string; catalogo_id: string | null }) => {
      const gravado = await atualizar(banco, 'exercicio', exercicio.id, mudanca, SEGUNDA);
      const { unmount } = abrir(banco, exercicio.id);
      await screen.findByRole('button', { name: 'Concluir série' });
      const fontes = screen.queryAllByRole('img').map((i) => i.getAttribute('src'));
      unmount();
      expect(await obter(banco, 'exercicio', exercicio.id)).toEqual(gravado);
      return fontes;
    };
    const par = (numero: string): string[] =>
      ['relaxation', 'tension'].map((posicao) => `${import.meta.env.BASE_URL}desenhos/${numero}-${posicao}.svg`);
    // "Cadeira extensora" é o f133 do catálogo.
    expect(await desenhoDe({ nome: 'CADEIRA  extensora', catalogo_id: null })).toEqual(par('0142'));
    expect(await desenhoDe({ nome: 'Cadeira extensora', catalogo_id: '0585' })).toEqual(par('0142'));
    expect(await desenhoDe({ nome: 'Extensora da academia', catalogo_id: 'f133' })).toEqual(par('0142'));
    expect(await desenhoDe({ nome: 'Extensora da academia', catalogo_id: null })).toEqual([]);
    expect(await desenhoDe({ nome: 'Rosca Bayesian', catalogo_id: null })).toEqual([]);
  });

  it('não usa estilo inline (CSP)', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    abrir(banco, exercicio.id);
    await screen.findByRole('heading', { level: 1, name: 'Cadeira extensora' });
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
  });
});

describe('sugestão de carga (sempre editável)', () => {
  it('pré-preenche com a última válida do treino anterior e mostra a referência', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await treinoAnterior(banco, exercicio.id, { peso: 40, reps: 10 });
    await comecarTreino(banco);
    abrir(banco, exercicio.id);
    expect(await screen.findByText('Ref.: 40 kg × 10')).toBeInTheDocument();
    expect(campo('Peso (kg)')).toHaveValue('40');
    expect(campo('Repetições')).toHaveValue('10');
  });

  it('a pessoa edita a sugestão e o que vale é o que ela digitou', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await treinoAnterior(banco, exercicio.id, { peso: 40, reps: 10 });
    const sessao = await comecarTreino(banco);
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByText('Ref.: 40 kg × 10');
    await digitar(usuario, 'Peso (kg)', '42,5');
    await digitar(usuario, 'Repetições', '8');
    await escolherRir(usuario, '1');
    await concluir(usuario);
    await waitFor(async () => {
      const feitas = (await listarAtivos(banco, 'serie')).filter((s) => s.sessao_id === sessao.id);
      expect(feitas).toHaveLength(1);
      expect(feitas[0]).toMatchObject({ tipo: 'valida', peso_kg: 42.5, reps: 8, rir: 1 });
    });
  });

  it('os botões − e + andam de um passo do exercício (2,5 kg)', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await treinoAnterior(banco, exercicio.id, { peso: 40, reps: 10 });
    await comecarTreino(banco);
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByText('Ref.: 40 kg × 10');
    await usuario.click(screen.getByRole('button', { name: 'Aumentar Peso' }));
    expect(campo('Peso (kg)')).toHaveValue('42,5');
    await usuario.click(screen.getByRole('button', { name: 'Diminuir Repetições' }));
    expect(campo('Repetições')).toHaveValue('9');
  });

  it('depois de uma válida, a próxima vem pela regra do peso sugerido (a última de hoje)', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await treinoAnterior(banco, exercicio.id, { peso: 40, reps: 10 });
    await comecarTreino(banco);
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByText('Ref.: 40 kg × 10');
    await digitar(usuario, 'Peso (kg)', '45');
    await digitar(usuario, 'Repetições', '9');
    await escolherRir(usuario, '2');
    await concluir(usuario);
    await screen.findByText('45 kg × 9');
    await waitFor(() => {
      expect(campo('Peso (kg)')).toHaveValue('45');
      expect(campo('Repetições')).toHaveValue('9');
    });
    // O RIR não se repete sozinho: cada válida pede a escolha.
    expect(screen.getByRole('radio', { name: '2' })).not.toBeChecked();
  });

  it('Reduzir ativo: mostra a carga de hoje (−5%) e não avisa quando a carga muda', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await treinoAnterior(banco, exercicio.id, { peso: 40, reps: 10 });
    await comecarTreino(banco, { energia: 2, reduzir: true });
    abrir(banco, exercicio.id);
    expect(await screen.findByText('Ref.: 40 kg × 10 · hoje −5% = 37,5 kg')).toBeInTheDocument();
    expect(campo('Peso (kg)')).toHaveValue('37,5');
    expect(screen.queryByText(/carga mantida/)).not.toBeInTheDocument();
  });

  it('(a) Reduzir ativo com 5% menor que um passo: avisa "carga mantida"', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await treinoAnterior(banco, exercicio.id, { peso: 20, reps: 12 });
    await comecarTreino(banco, { energia: 1, reduzir: true });
    abrir(banco, exercicio.id);
    expect(await screen.findByText('5% é menos que um passo, carga mantida')).toBeInTheDocument();
    expect(screen.getByText('Ref.: 20 kg × 12 · hoje −5% = 20 kg')).toBeInTheDocument();
    expect(campo('Peso (kg)')).toHaveValue('20');
  });

  it('Manter com energia baixa não reduz nem avisa', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await treinoAnterior(banco, exercicio.id, { peso: 20, reps: 12 });
    await comecarTreino(banco, { energia: 2, reduzir: false });
    abrir(banco, exercicio.id);
    expect(await screen.findByText('Ref.: 20 kg × 12')).toBeInTheDocument();
    expect(screen.queryByText(/carga mantida/)).not.toBeInTheDocument();
  });

  it('(b) data corrompida no histórico: segue sem sugestão, avisa e o registro continua funcionando', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const antiga = await treinoAnterior(banco, exercicio.id, { peso: 40, reps: 10 });
    await gravarBruto(banco, 'sessao', { ...antiga, inicio: 'isto não é data' });
    const sessao = await comecarTreino(banco);
    const { usuario } = abrir(banco, exercicio.id);
    expect(await screen.findByText(/Não consegui calcular a sugestão de carga/)).toBeInTheDocument();
    expect(screen.queryByText(/Ref\.:/)).not.toBeInTheDocument();
    expect(campo('Peso (kg)')).toHaveValue('0');
    await digitar(usuario, 'Peso (kg)', '30');
    await escolherRir(usuario, '3');
    await concluir(usuario);
    await waitFor(async () => {
      const feitas = (await listarAtivos(banco, 'serie')).filter((s) => s.sessao_id === sessao.id);
      expect(feitas).toHaveLength(1);
      expect(feitas[0]).toMatchObject({ peso_kg: 30, reps: 10, rir: 3 });
    });
  });
});

describe('registrar séries', () => {
  it('válida exige o RIR e não grava nada sem ele', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByRole('heading', { level: 1, name: 'Cadeira extensora' });
    await concluir(usuario);
    await waitFor(() => {
      expect(alertas()).toContain('Escolha o esforço (RIR)');
    });
    expect(await listarAtivos(banco, 'serie')).toHaveLength(0);
  });

  it('válida com RIR 4+ grava 4, aparece na lista, anuncia e começa o descanso de 90 s', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const sessao = await comecarTreino(banco);
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByRole('heading', { level: 1, name: 'Cadeira extensora' });
    await digitar(usuario, 'Peso (kg)', '38');
    await escolherRir(usuario, '4+');
    await concluir(usuario);
    const lista = within(await screen.findByRole('region', { name: 'Séries de hoje' }));
    expect(await lista.findByText('38 kg × 10')).toBeInTheDocument();
    expect(lista.getByText('VÁLIDA')).toBeInTheDocument();
    expect(lista.getByText('RIR 4+')).toBeInTheDocument();
    await waitFor(() => {
      expect(status()).toHaveTextContent('Série válida registrada: 38 kg × 10 (série 1 de hoje).');
    });
    const gravadas = (await listarAtivos(banco, 'serie')).filter((s) => s.sessao_id === sessao.id);
    expect(gravadas[0]?.rir).toBe(4);
    expect(await screen.findByText('01:30')).toBeInTheDocument();
    expect(await lerTimer(banco)).toEqual({ iniciado_em_ms: SEGUNDA.getTime(), duracao_ms: 90_000 });
  });

  it('aquecimento e preparo não têm RIR, "não contam" e pré-preenchem pelo último valor de hoje', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const sessao = await comecarTreino(banco);
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByRole('heading', { level: 1, name: 'Cadeira extensora' });
    await usuario.click(screen.getByRole('button', { name: '+ Aquec.' }));
    expect(screen.queryByRole('radio', { name: '2' })).not.toBeInTheDocument();
    await digitar(usuario, 'Peso (kg)', '20');
    await digitar(usuario, 'Repetições', '12');
    await concluir(usuario);
    const lista = within(await screen.findByRole('region', { name: 'Séries de hoje' }));
    expect(await lista.findByText('AQUEC.')).toBeInTheDocument();
    expect(lista.getByText('não conta')).toBeInTheDocument();
    // Próximo aquecimento já vem com 20 × 12.
    await waitFor(() => {
      expect(campo('Peso (kg)')).toHaveValue('20');
      expect(campo('Repetições')).toHaveValue('12');
    });
    await usuario.click(screen.getByRole('button', { name: '+ Preparo' }));
    await digitar(usuario, 'Peso (kg)', '30');
    await concluir(usuario);
    expect(await lista.findByText('PREPARO')).toBeInTheDocument();
    const gravadas = (await listarAtivos(banco, 'serie')).filter((s) => s.sessao_id === sessao.id);
    expect(gravadas.map((s) => [s.tipo, s.rir])).toEqual(
      expect.arrayContaining([
        ['aquecimento', null],
        ['preparo', null],
      ]),
    );
    // A válida segue podendo vir direto, sem aquecimento ou preparo.
    expect(screen.getByRole('button', { name: '+ Válida' })).toBeEnabled();
  });

  it('no máximo 4 séries de aquecimento: o botão desabilita', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const sessao = await comecarTreino(banco);
    for (let i = 0; i < 4; i += 1) {
      await registrar(banco, sessao.id, exercicio.id, { tipo: 'aquecimento', peso: 10 + i, reps: 12, em: new Date(SEGUNDA.getTime() + i * 1000) });
    }
    abrir(banco, exercicio.id);
    await screen.findByRole('heading', { level: 1, name: 'Cadeira extensora' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '+ Aquec.' })).toBeDisabled();
    });
    expect(screen.getByRole('button', { name: '+ Preparo' })).toBeEnabled();
    // O motivo fica visível e ligado ao botão desabilitado.
    const motivo = screen.getByText('Máximo de 4 séries de aquecimento por exercício nesta sessão.');
    expect(screen.getByRole('button', { name: '+ Aquec.' })).toHaveAccessibleDescription(motivo.textContent);
    expect(screen.queryByText(/Máximo de 4 séries de preparo/)).not.toBeInTheDocument();
  });

  it('duas séries iguais seguidas geram mensagens diferentes (a região ao vivo anuncia de novo)', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByRole('heading', { level: 1, name: 'Cadeira extensora' });
    await digitar(usuario, 'Peso (kg)', '40');
    await escolherRir(usuario, '2');
    await concluir(usuario);
    await waitFor(() => {
      expect(status()).toHaveTextContent('Série válida registrada: 40 kg × 10 (série 1 de hoje).');
    });
    await within(screen.getByRole('region', { name: 'Séries de hoje' })).findByText('40 kg × 10');
    await escolherRir(usuario, '2');
    await concluir(usuario);
    await waitFor(() => {
      expect(status()).toHaveTextContent('Série válida registrada: 40 kg × 10 (série 2 de hoje).');
    });
  });

  it('se a gravação falhar, mostra o erro, não perde o que foi digitado e deixa tentar de novo', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const sessao = await comecarTreino(banco);
    let falhar = false;
    const usar: UsarBanco = (acao) => {
      if (falhar) {
        falhar = false; // só a próxima chamada (a gravação da série) falha
        return Promise.reject(new DOMException('cheio', 'QuotaExceededError'));
      }
      return acao(banco);
    };
    const { usuario } = abrir(banco, exercicio.id, criarRelogio(), usar);
    await screen.findByRole('heading', { level: 1, name: 'Cadeira extensora' });
    await digitar(usuario, 'Peso (kg)', '33');
    await escolherRir(usuario, '1');
    falhar = true;
    await concluir(usuario);
    await waitFor(() => {
      expect(alertas()).toContain('Não há espaço livre no aparelho');
    });
    expect(campo('Peso (kg)')).toHaveValue('33');
    expect(screen.getByRole('radio', { name: '1' })).toBeChecked();
    expect(await listarAtivos(banco, 'serie')).toHaveLength(0);
    await concluir(usuario);
    await waitFor(async () => {
      expect((await listarAtivos(banco, 'serie')).filter((s) => s.sessao_id === sessao.id)).toHaveLength(1);
    });
  });
});

describe('corrigir e excluir', () => {
  async function comUmaSerie() {
    const { banco, exercicio } = await bancoComExercicio();
    const sessao = await comecarTreino(banco);
    const serie = await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps: 8 });
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByText('50 kg × 8');
    return { banco, serie, usuario };
  }

  it('excluir pede confirmação, é lógico, anuncia e leva o foco à lista', async () => {
    const { banco, serie, usuario } = await comUmaSerie();
    await usuario.click(screen.getByRole('button', { name: /^Excluir série 1/ }));
    const dialogo = screen.getByRole('dialog', { name: 'Excluir esta série?' });
    expect(dialogo).toHaveAccessibleDescription(/50 kg × 8/);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => {
      expect(screen.queryByText('50 kg × 8')).not.toBeInTheDocument();
    });
    expect(status()).toHaveTextContent('Série excluída.');
    expect(screen.getByRole('heading', { level: 2, name: 'Séries de hoje' })).toHaveFocus();
    expect((await obter(banco, 'serie', serie.id))?.excluido).toBe(true);
  });

  it('cancelar a exclusão não apaga nada', async () => {
    const { banco, usuario } = await comUmaSerie();
    await usuario.click(screen.getByRole('button', { name: /^Excluir série 1/ }));
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByText('50 kg × 8')).toBeInTheDocument();
    expect(await listarAtivos(banco, 'serie')).toHaveLength(1);
  });

  it('se a exclusão falhar, mostra o erro', async () => {
    const { banco, serie, usuario } = await comUmaSerie();
    await usuario.click(screen.getByRole('button', { name: /^Excluir série 1/ }));
    await gravarBruto(banco, 'serie', { ...serie, excluido: true }); // outra aba já excluiu
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => {
      expect(alertas()).toContain('Não encontrei este registro');
    });
  });

  it('corrigir altera peso, repetições e RIR da série', async () => {
    const { banco, serie, usuario } = await comUmaSerie();
    await usuario.click(screen.getByRole('button', { name: /^Corrigir série 1/ }));
    const dialogo = within(screen.getByRole('dialog', { name: 'Corrigir série' }));
    const peso = dialogo.getByLabelText('Peso (kg)');
    await usuario.clear(peso);
    await usuario.type(peso, '52,5');
    await usuario.click(dialogo.getByRole('radio', { name: '0' }));
    await usuario.click(dialogo.getByRole('button', { name: 'Salvar correção' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('52,5 kg × 8')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Série corrigida: 52,5 kg × 8.');
    expect(await obter(banco, 'serie', serie.id)).toMatchObject({ peso_kg: 52.5, reps: 8, rir: 0, excluido: false });
  });

  it('o diálogo de correção nomeia o tipo da série em português correto', async () => {
    const { usuario } = await comUmaSerie();
    await usuario.click(screen.getByRole('button', { name: /^Corrigir série 1/ }));
    expect(screen.getByRole('dialog', { name: 'Corrigir série' })).toHaveTextContent(': série válida.');
  });

  it('corrigir válida sem RIR pede o RIR; erro de gravação aparece no diálogo', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const sessao = await comecarTreino(banco);
    const serie = await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps: 8 });
    await gravarBruto(banco, 'serie', { ...serie, rir: null });
    const { usuario } = abrir(banco, exercicio.id);
    await screen.findByText('sem RIR');
    await usuario.click(screen.getByRole('button', { name: /^Corrigir série 1/ }));
    const dialogo = within(screen.getByRole('dialog'));
    await usuario.click(dialogo.getByRole('button', { name: 'Salvar correção' }));
    await waitFor(() => {
      expect(dialogo.getByRole('alert')).toHaveTextContent('Escolha o esforço (RIR)');
    });
    await usuario.click(dialogo.getByRole('radio', { name: '1' }));
    await gravarBruto(banco, 'serie', { ...serie, excluido: true });
    await usuario.click(dialogo.getByRole('button', { name: 'Salvar correção' }));
    await waitFor(() => {
      expect(dialogo.getByRole('alert')).toHaveTextContent('Não encontrei este registro');
    });
  });

  it('cancelar a correção fecha sem gravar', async () => {
    const { banco, serie, usuario } = await comUmaSerie();
    await usuario.click(screen.getByRole('button', { name: /^Corrigir série 1/ }));
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect((await obter(banco, 'serie', serie.id))?.peso_kg).toBe(50);
  });
});

describe('descanso (timer)', () => {
  it('(c) reabrir o app com timer gravado retoma de onde está', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    // O descanso começou 30 s antes de "abrir" o app.
    await gravarTimer(banco, iniciarTimer(relogio.ms() - 30_000, 90));
    abrir(banco, exercicio.id, relogio);
    expect(await screen.findByText('01:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+30 s' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pular descanso' })).toBeInTheDocument();
  });

  it('timer que já tinha terminado ao abrir não mostra contagem nem anuncia fim', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    await gravarTimer(banco, iniciarTimer(relogio.ms() - 500_000, 90));
    abrir(banco, exercicio.id, relogio);
    expect(await screen.findByText('Começa quando você conclui uma série.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+30 s' })).not.toBeInTheDocument();
    expect(screen.queryByText('Descanso terminado')).not.toBeInTheDocument();
  });

  it('+30 s soma ao descanso que corre e grava no aparelho', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    await gravarTimer(banco, iniciarTimer(relogio.ms() - 30_000, 90));
    const { usuario } = abrir(banco, exercicio.id, relogio);
    await screen.findByText('01:00');
    await usuario.click(screen.getByRole('button', { name: '+30 s' }));
    expect(await screen.findByText('01:30')).toBeInTheDocument();
    expect((await lerTimer(banco))?.duracao_ms).toBe(120_000);
  });

  it('Pular descanso limpa o timer', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    await gravarTimer(banco, iniciarTimer(relogio.ms(), 90));
    const { usuario } = abrir(banco, exercicio.id, relogio);
    await screen.findByText('01:30');
    await usuario.click(screen.getByRole('button', { name: 'Pular descanso' }));
    expect(await screen.findByText('Começa quando você conclui uma série.')).toBeInTheDocument();
    expect(await lerTimer(banco)).toBeNull();
  });

  it('(d) a duração vem da configuração do aparelho', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    await gravarDescansoS(banco, 120);
    const { usuario } = abrir(banco, exercicio.id);
    expect(await screen.findByText(/descanso 2 min/)).toBeInTheDocument();
    await escolherRir(usuario, '2');
    await concluir(usuario);
    expect(await screen.findByText('02:00')).toBeInTheDocument();
    expect((await lerTimer(banco))?.duracao_ms).toBe(120_000);
  });

  it('o intervalo só repinta: o valor vem do relógio e o fim é anunciado uma vez', async () => {
    const intervalo = espiarIntervalo();
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    await gravarTimer(banco, iniciarTimer(relogio.ms(), 90));
    abrir(banco, exercicio.id, relogio);
    await screen.findByText('01:30');
    await intervalo.aguardar();
    // Passam vários tiques sem o relógio andar: o valor não muda (não conta tiques).
    intervalo.tic();
    intervalo.tic();
    intervalo.tic();
    expect(screen.getByText('01:30')).toBeInTheDocument();
    relogio.avancar(10);
    intervalo.tic();
    expect(screen.getByText('01:20')).toBeInTheDocument();
    // O relógio salta para depois do fim: um único tique basta.
    relogio.avancar(200);
    intervalo.tic();
    expect(screen.getByText('00:00')).toBeInTheDocument();
    expect(statusDescanso()).toHaveTextContent('Descanso terminado');
    expect(intervalo.ativos()).toBe(0);
  });

  it('desmontar a tela limpa o intervalo', async () => {
    const intervalo = espiarIntervalo();
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    await gravarTimer(banco, iniciarTimer(relogio.ms(), 90));
    const { unmount } = abrir(banco, exercicio.id, relogio);
    await screen.findByText('01:30');
    await intervalo.aguardar();
    unmount();
    expect(intervalo.ativos()).toBe(0);
  });

  it('(c) visibilitychange e pageshow recalculam pelo relógio, sem esperar o intervalo', async () => {
    const intervalo = espiarIntervalo();
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    await gravarTimer(banco, iniciarTimer(relogio.ms(), 90));
    abrir(banco, exercicio.id, relogio);
    await screen.findByText('01:30');
    await intervalo.aguardar();

    relogio.avancar(20); // tela bloqueada: nenhum tique aconteceu
    expect(screen.getByText('01:30')).toBeInTheDocument();
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByText('01:10')).toBeInTheDocument();

    relogio.avancar(20);
    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });
    expect(screen.getByText('00:50')).toBeInTheDocument();
  });

  it('com a aba oculta o intervalo para; ao voltar já corrige e anuncia o fim que passou', async () => {
    const intervalo = espiarIntervalo();
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    await gravarTimer(banco, iniciarTimer(relogio.ms(), 90));
    abrir(banco, exercicio.id, relogio);
    await screen.findByText('01:30');
    await intervalo.aguardar();
    const visibilidade = vi.spyOn(document, 'visibilityState', 'get');

    visibilidade.mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(intervalo.ativos()).toBe(0);

    relogio.avancar(300); // o descanso acabou enquanto estava oculto
    visibilidade.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByText('00:00')).toBeInTheDocument();
    expect(statusDescanso()).toHaveTextContent('Descanso terminado');
    expect(intervalo.ativos()).toBe(0);
  });

  it('voltar a ficar visível com descanso em andamento religa o intervalo', async () => {
    const intervalo = espiarIntervalo();
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    await gravarTimer(banco, iniciarTimer(relogio.ms(), 90));
    abrir(banco, exercicio.id, relogio);
    await screen.findByText('01:30');
    await intervalo.aguardar();
    const visibilidade = vi.spyOn(document, 'visibilityState', 'get');
    visibilidade.mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(intervalo.ativos()).toBe(0);
    relogio.avancar(10);
    visibilidade.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByText('01:20')).toBeInTheDocument();
    expect(intervalo.ativos()).toBe(1);
  });

  it('o timer é um só para o app: o de outro exercício que ainda corre continua valendo', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await comecarTreino(banco);
    const relogio = criarRelogio();
    // Foi iniciado ao concluir uma série de outro exercício, 15 s atrás.
    await gravarTimer(banco, iniciarTimer(relogio.ms() - 15_000, 90));
    abrir(banco, exercicio.id, relogio);
    expect(await screen.findByText('01:15')).toBeInTheDocument();
  });
});

describe('TelaExercicio: volume e fadiga', () => {
  async function comSeries(cargas: readonly { reps: number }[]) {
    const { banco, exercicio } = await bancoComExercicio(4);
    const sessao = await comecarTreino(banco);
    for (const [i, { reps }] of cargas.entries()) {
      await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps, em: new Date(SEGUNDA.getTime() + i * 1000) });
    }
    return { banco, exercicio, sessao };
  }

  it('conta as séries úteis do músculo e destaca a série principal', async () => {
    const { banco, exercicio } = await comSeries([{ reps: 10 }, { reps: 10 }]);
    abrir(banco, exercicio.id);
    expect(await screen.findByText('Peito: 2 de 6 séries úteis hoje.')).toBeInTheDocument();
    expect(screen.getAllByText('· série principal')).toHaveLength(1);
    expect(screen.queryByText(/Vale encerrar/)).not.toBeInTheDocument();
  });

  it('avisa no limite do dia e quando o rendimento cai mais de 10%', async () => {
    const { banco, exercicio } = await comSeries([10, 10, 10, 10, 10, 4].map((reps) => ({ reps })));
    abrir(banco, exercicio.id);
    expect(await screen.findByText(/Peito: 6 de 6 séries úteis hoje\. Limite do dia/)).toBeInTheDocument();
    expect(screen.getByText(/O rendimento caiu 1[0-9]% desde a melhor série de hoje/)).toBeInTheDocument();
  });

  it('semana leve aceita: metade das séries planejadas e o aviso', async () => {
    const { banco, exercicio, sessao } = await comSeries([]);
    await criar(banco, 'sugestao', { sessao_id: sessao.id, musculo: null, tipo: 'deload', aceita: true }, SEGUNDA);
    abrir(banco, exercicio.id);
    expect(await screen.findByText(/Semana leve: metade das séries/)).toBeInTheDocument();
    expect(screen.getByText('0 de 2 séries válidas hoje')).toBeInTheDocument();
  });
});

describe('TelaExercicio: dor do último treino', () => {
  async function comDor(nota: 3 | 4) {
    const { banco, exercicio } = await bancoComExercicio(4);
    const antes = new Date(SEGUNDA.getTime() - 7 * 86_400_000);
    const anterior = await comecarTreino(banco, {}, antes);
    await registrar(banco, anterior.id, exercicio.id, { peso: 50, reps: 10, em: antes });
    await criar(banco, 'dor_checkin', { sessao_id: anterior.id, musculo: 'peito', nota }, antes);
    await finalizarSessao(banco, anterior.id, antes);
    await comecarTreino(banco);
    return { banco, exercicio };
  }

  it('nota 4 ou 5 sugere 1 série a menos, sem mudar o plano', async () => {
    const { banco, exercicio } = await comDor(4);
    abrir(banco, exercicio.id);
    expect(await screen.findByText(/Dor forte em Peito no último treino: sugestão de 1 série a menos hoje/)).toBeInTheDocument();
    expect(screen.getByText('0 de 4 séries válidas hoje')).toBeInTheDocument();
  });

  it('nota menor não avisa', async () => {
    const { banco, exercicio } = await comDor(3);
    abrir(banco, exercicio.id);
    expect(await screen.findByText('0 de 4 séries válidas hoje')).toBeInTheDocument();
    expect(screen.queryByText(/Dor forte/)).not.toBeInTheDocument();
  });
});

describe('TelaExercicio: tela esquecida aberta', () => {
  async function aberta() {
    const { banco, exercicio } = await bancoComExercicio();
    const sessao = await comecarTreino(banco);
    const tela = abrir(banco, exercicio.id);
    await screen.findByRole('button', { name: 'Concluir série' });
    await escolherRir(tela.usuario, '2');
    return { banco, exercicio, sessao, ...tela };
  }

  const AVISO = /a série não foi gravada/;

  it('no dia seguinte, "Concluir série" não grava na sessão de ontem: avisa e relê', async () => {
    const { banco, usuario, relogio } = await aberta();
    relogio.avancar(13 * 3600);
    await concluir(usuario);
    const comecar = await screen.findByRole('button', { name: 'Começar treino' });
    expect(screen.getByText(AVISO)).toHaveAttribute('role', 'alert');
    expect(screen.queryByRole('button', { name: 'Concluir série' })).not.toBeInTheDocument();
    expect(await listarAtivos(banco, 'serie')).toHaveLength(0);

    await usuario.click(comecar);
    await screen.findByRole('button', { name: 'Concluir série' });
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    await escolherRir(usuario, '2');
    await concluir(usuario);
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'serie')).toHaveLength(1);
    });
  });

  it('sessão finalizada por fora também não recebe a série', async () => {
    const { banco, exercicio, sessao, usuario } = await aberta();
    await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps: 10 });
    await finalizarSessao(banco, sessao.id, SEGUNDA);
    await concluir(usuario);
    expect(await screen.findByText(AVISO)).toBeInTheDocument();
    expect(await listarAtivos(banco, 'serie')).toHaveLength(1);
  });
});
