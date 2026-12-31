import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backupBruto, bancoDeTeste, id } from '../test/dados';
import { ErroBanco, MENSAGEM_BLOQUEADO, aguardar, emTransacao, type UsarBanco } from '../dados/banco';
import { ErroIntegridade, criar, lerConfig, listarAtivos, obter } from '../dados/repositorio';
import { SecaoBackup } from './SecaoBackup';

function definirNavigator(nome: 'share' | 'canShare', valor: unknown): void {
  Object.defineProperty(navigator, nome, { value: valor, configurable: true });
}

function permitirDownload(): void {
  Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:x', configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: () => undefined, configurable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
}

function erroNomeado(nome: string): Error {
  const e = new Error(nome);
  e.name = nome;
  return e;
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'canShare');
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

const arquivoJson = (conteudo: string) => new File([conteudo], 'gym-backup-2026-12-12.json', { type: 'application/json' });
const falhaSempre = (erro: unknown): UsarBanco => () => Promise.reject(erro instanceof Error ? erro : new Error('x'));

async function montar() {
  const banco = await bancoDeTeste(new Date());
  const chamadas = vi.fn();
  const usar: UsarBanco = (acao) => {
    chamadas();
    return acao(banco);
  };
  const usuario = userEvent.setup();
  render(<SecaoBackup usar={usar} />);
  return { banco, usar: chamadas, usuario };
}

/**
 * Espera o botão aparecer e ficar ativo. Ele surge um instante antes do fim da ação em curso
 * (ainda desativado); clicar nessa hora não faz nada e o teste falharia ao acaso.
 */
async function livre(nome: string): Promise<HTMLElement> {
  const botao = await screen.findByRole('button', { name: nome });
  await waitFor(() => {
    expect(botao).toBeEnabled();
  });
  return botao;
}

async function escolher(usuario: ReturnType<typeof userEvent.setup>, conteudo: string) {
  const campo = screen.getByLabelText(/Importar backup/);
  // Desativado enquanto uma ação termina; escolher o arquivo nessa hora seria ignorado.
  await waitFor(() => {
    expect(campo).toBeEnabled();
  });
  await usuario.upload(campo, arquivoJson(conteudo));
}

const status = () => screen.getByRole('status');

/** Grava `n` treinos direto na store (rápido; o limite de treinos é 200). */
async function encherTreinos(banco: IDBDatabase, n: number, primeiroId = 1000): Promise<void> {
  await emTransacao(banco, 'treino', 'readwrite', async (tx) => {
    for (let i = 0; i < n; i++) {
      const treino = { id: id(primeiroId + i), atualizado_em: '2026-12-01T10:00:00.000Z', excluido: false, nome: 'T', dias_semana: [], observacao: null };
      await aguardar(tx.objectStore('treino').put(treino));
    }
  });
}

describe('SecaoBackup: exportar em dois toques', () => {
  it('mostra preparar, importar e o status vazio, sem abrir o banco', () => {
    const chamadas = vi.fn();
    render(
      <SecaoBackup
        usar={(acao) => {
          chamadas();
          return falhaSempre(new Error('não devia abrir'))(acao);
        }}
      />,
    );
    expect(screen.getByRole('region', { name: 'Backup' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preparar backup' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Compartilhar|Baixar/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Importar backup/)).toHaveAttribute('type', 'file');
    expect(status()).toBeEmptyDOMElement();
    expect(status()).toHaveAttribute('aria-live', 'polite');
    expect(chamadas).not.toHaveBeenCalled();
  });

  it('preparar e depois compartilhar: share chamado no clique e data registrada', async () => {
    const share = vi.fn(() => Promise.resolve());
    definirNavigator('canShare', () => true);
    definirNavigator('share', share);
    const { usuario, banco } = await montar();
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    expect(await screen.findByText(/Backup pronto/)).toBeInTheDocument();
    expect(share).not.toHaveBeenCalled();
    expect((await lerConfig(banco)).ultimo_backup_em).toBeNull();

    await usuario.click(screen.getByRole('button', { name: 'Compartilhar backup' }));
    expect(share).toHaveBeenCalledOnce();
    expect(await screen.findByText('Backup exportado.')).toBeInTheDocument();
    expect((await lerConfig(banco)).ultimo_backup_em).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Compartilhar backup' })).not.toBeInTheDocument();
  });

  it('mostra a hora do backup preparado e o descarta ao aplicar uma importação', async () => {
    permitirDownload();
    const { usuario } = await montar();
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    expect(await screen.findByText(/^Backup preparado às \d{2}:\d{2}\./)).toBeInTheDocument();
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Juntar'));
    expect(await screen.findByText(/Backup juntado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Baixar backup' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Backup preparado às/)).not.toBeInTheDocument();
  });

  it('sem Web Share o segundo botão baixa; cancelado mantém o backup pronto', async () => {
    permitirDownload();
    const { usuario, banco } = await montar();
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    await usuario.click(await livre('Baixar backup'));
    expect(await screen.findByText(/Backup baixado/)).toBeInTheDocument();

    definirNavigator('canShare', () => true);
    definirNavigator('share', () => Promise.reject(erroNomeado('AbortError')));
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    const antes = (await lerConfig(banco)).ultimo_backup_em;
    await usuario.click(await livre('Compartilhar backup'));
    expect(await screen.findByText(/Exportação cancelada/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Compartilhar backup' })).toBeEnabled();
    expect((await lerConfig(banco)).ultimo_backup_em).toBe(antes);
  });

  it('compartilhado, mas a data não foi gravada: avisa', async () => {
    definirNavigator('canShare', () => true);
    definirNavigator('share', () => Promise.resolve());
    const banco = await bancoDeTeste(new Date());
    let chamadas = 0;
    const usar: UsarBanco = (acao) => (++chamadas === 1 ? acao(banco) : Promise.reject(new Error('caiu')));
    const usuario = userEvent.setup();
    render(<SecaoBackup usar={usar} />);
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    await usuario.click(await livre('Compartilhar backup'));
    expect(await screen.findByText('Backup exportado, mas não consegui registrar a data do backup.')).toBeInTheDocument();
  });

  it.each([
    [new ErroBanco(MENSAGEM_BLOQUEADO), MENSAGEM_BLOQUEADO],
    [new ErroBanco('Este navegador não oferece armazenamento local (IndexedDB).'), /IndexedDB/],
    [erroNomeado('QuotaExceededError'), /Não há espaço livre no aparelho/],
    [erroNomeado('VersionError'), /versão mais nova do Forja/],
    [new Error('qualquer'), 'Não foi possível preparar o backup. Tente de novo.'],
  ])('mensagem própria para %s', async (erro, esperado) => {
    const usuario = userEvent.setup();
    render(<SecaoBackup usar={falhaSempre(erro)} />);
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    expect(await screen.findByText(esperado)).toBeInTheDocument();
  });

  it('desabilita os botões enquanto trabalha', async () => {
    let liberar: () => void = () => undefined;
    const banco = await bancoDeTeste(new Date());
    let preso = true; // só a primeira chamada espera; as seguintes (aviso de limite) seguem direto
    const usar: UsarBanco = (acao) =>
      preso
        ? new Promise((resolve) => {
            liberar = () => {
              preso = false;
              resolve(acao(banco));
            };
          })
        : acao(banco);
    const usuario = userEvent.setup();
    render(<SecaoBackup usar={usar} />);
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    expect(screen.getByRole('button', { name: 'Preparar backup' })).toBeDisabled();
    expect(screen.getByLabelText(/Importar backup/)).toBeDisabled();
    liberar();
    expect(await screen.findByText(/Backup pronto/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preparar backup' })).toBeEnabled();
  });
});

describe('SecaoBackup: aviso de limite', () => {
  it('ao preparar o backup, avisa as tabelas a partir de 90% do limite', async () => {
    const { usuario, banco } = await montar();
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    expect(await screen.findByText(/Backup pronto/)).toBeInTheDocument();
    expect(screen.queryByText(/Perto do limite/)).not.toBeInTheDocument();
    await encherTreinos(banco, 180);
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    expect(
      await screen.findByText('Perto do limite de registros: Treinos 180 de 200. Os excluídos também contam.'),
    ).toBeInTheDocument();
  });

  it('depois de importar, o aviso é atualizado', async () => {
    const { usuario, banco } = await montar();
    await encherTreinos(banco, 179);
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Juntar'));
    expect(await screen.findByText(/Treinos 180 de 200/)).toBeInTheDocument();
  });

  it('falha ao conferir o limite não atrapalha o backup', async () => {
    const banco = await bancoDeTeste(new Date());
    let chamadas = 0;
    const usar: UsarBanco = (acao) => (chamadas++ === 1 ? Promise.reject(new Error('x')) : acao(banco));
    const usuario = userEvent.setup();
    render(<SecaoBackup usar={usar} />);
    await usuario.click(screen.getByRole('button', { name: 'Preparar backup' }));
    expect(await screen.findByText(/Backup pronto/)).toBeInTheDocument();
    expect(screen.queryByText(/Perto do limite/)).not.toBeInTheDocument();
    expect(chamadas).toBe(2);
  });
});

describe('SecaoBackup: importar', () => {
  it('mostra o resumo; Juntar aplica e devolve o foco ao título', async () => {
    const { usuario, banco } = await montar();
    await escolher(usuario, JSON.stringify(backupBruto()));
    expect(await screen.findByText('Confira o resumo e escolha como importar.')).toBeInTheDocument();
    const resumo = screen.getByRole('heading', { name: 'Resumo do arquivo' }).parentElement;
    expect(resumo).toHaveTextContent('Séries1'); // a série excluída não conta
    expect(resumo).toHaveTextContent('Sessões1');
    expect(resumo).toHaveTextContent(/Último treino11\/12\/2026/);
    expect(resumo).toHaveTextContent(/Exportado em12\/12\/2026/);

    await usuario.click(screen.getByRole('button', { name: 'Juntar' }));
    expect(await screen.findByText('Backup juntado: 12 registro(s) atualizado(s).')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Resumo do arquivo' })).not.toBeInTheDocument();
    // o foco chega depois da renderização (assíncrono em máquina lenta)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Backup' })).toHaveFocus();
    });
    expect(await listarAtivos(banco, 'serie')).toHaveLength(1);
  });

  it('Substituir tudo pede confirmação com as contagens do aparelho e do arquivo', async () => {
    const { usuario, banco } = await montar();
    await criar(banco, 'treino', { nome: 'Antigo 1', dias_semana: [], observacao: null });
    await criar(banco, 'treino', { nome: 'Antigo 2', dias_semana: [], observacao: null });
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Substituir tudo'));

    const confirmacao = await screen.findByRole('group', { name: 'Apagar os dados deste aparelho?' });
    // o foco chega depois da renderização (assíncrono em máquina lenta)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Apagar os dados deste aparelho?' })).toHaveFocus();
    });
    expect(confirmacao).toHaveTextContent(/prepare um backup antes/);
    const linha = within(confirmacao).getByRole('row', { name: /Treinos/ });
    expect(within(linha).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2', '1']);
    // Nada foi apagado ainda.
    expect(await listarAtivos(banco, 'treino')).toHaveLength(2);

    await usuario.click(within(confirmacao).getByRole('button', { name: 'Apagar e substituir' }));
    expect(await screen.findByText(/os dados deste aparelho foram substituídos/)).toBeInTheDocument();
    expect(await listarAtivos(banco, 'treino')).toEqual([await obter(banco, 'treino', id(3))]);
    // o foco chega depois da renderização (assíncrono em máquina lenta)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Backup' })).toHaveFocus();
    });
  });

  it('Voltar na confirmação não apaga nada e volta ao resumo', async () => {
    const { usuario, banco } = await montar();
    await criar(banco, 'treino', { nome: 'Antigo', dias_semana: [], observacao: null });
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Substituir tudo'));
    await usuario.click(await livre('Voltar'));
    expect(status()).toHaveTextContent('Substituição cancelada. Nada foi apagado.');
    expect(screen.getByRole('heading', { name: 'Resumo do arquivo' })).toBeInTheDocument();
    // o foco chega depois da renderização (assíncrono em máquina lenta)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Substituir tudo' })).toHaveFocus();
    });
    expect(await listarAtivos(banco, 'treino')).toHaveLength(1);
  });

  it('Cancelar não aplica nada e devolve o foco ao título', async () => {
    const { usuario, banco, usar } = await montar();
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Cancelar'));
    expect(status()).toHaveTextContent('Importação cancelada.');
    expect(screen.queryByRole('button', { name: 'Juntar' })).not.toBeInTheDocument();
    // o foco chega depois da renderização (assíncrono em máquina lenta)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Backup' })).toHaveFocus();
    });
    expect(usar).not.toHaveBeenCalled();
    expect(await listarAtivos(banco, 'treino')).toEqual([]);
  });

  it('sem sessões ativas, o último treino é "nenhum"', async () => {
    const bruto = backupBruto() as { tabelas: { sessao: { excluido: boolean }[] } };
    for (const s of bruto.tabelas.sessao) s.excluido = true;
    const { usuario } = await montar();
    await escolher(usuario, JSON.stringify(bruto));
    const resumo = (await screen.findByRole('heading', { name: 'Resumo do arquivo' })).parentElement;
    expect(resumo).toHaveTextContent('Último treinonenhum');
  });

  it('arquivo inválido: mensagem em português e nenhum resumo', async () => {
    const { usuario } = await montar();
    await escolher(usuario, '{"formato": "forja-backup",');
    expect(await screen.findByText('Backup inválido. O arquivo não é um JSON válido.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Resumo do arquivo' })).not.toBeInTheDocument();
  });

  it('erro ao aplicar vira mensagem e mantém o resumo', async () => {
    const usuario = userEvent.setup();
    render(<SecaoBackup usar={falhaSempre(erroNomeado('QuotaExceededError'))} />);
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Juntar'));
    expect(await screen.findByText(/Não há espaço livre no aparelho/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Juntar' })).toBeEnabled();
  });

  it('Juntar além do limite: mostra a mensagem da recusa e nada muda', async () => {
    const { usuario, banco } = await montar();
    await encherTreinos(banco, 200);
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Juntar'));
    expect(await screen.findByText(/^Juntar passaria do limite de registros: Treinos ficaria com 201 \(máximo 200\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Juntar' })).toBeEnabled();
    expect(await listarAtivos(banco, 'serie')).toEqual([]);
  });

  it('ErroIntegridade vira a própria mensagem', async () => {
    const usuario = userEvent.setup();
    render(<SecaoBackup usar={falhaSempre(new ErroIntegridade('Mensagem clara.'))} />);
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Juntar'));
    expect(await screen.findByText('Mensagem clara.')).toBeInTheDocument();
  });

  it('erro ao contar os dados do aparelho não abre a confirmação', async () => {
    const usuario = userEvent.setup();
    render(<SecaoBackup usar={falhaSempre(new Error('x'))} />);
    await escolher(usuario, JSON.stringify(backupBruto()));
    await usuario.click(await livre('Substituir tudo'));
    expect(await screen.findByText('Não foi possível ler os dados do aparelho. Tente de novo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apagar e substituir' })).not.toBeInTheDocument();
  });

  it('seleção vazia não faz nada', () => {
    render(<SecaoBackup usar={falhaSempre(new Error('x'))} />);
    fireEvent.change(screen.getByLabelText(/Importar backup/), { target: { files: [] } });
    expect(status()).toBeEmptyDOMElement();
  });
});
