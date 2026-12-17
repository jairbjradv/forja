import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UsarBanco } from '../dados/banco';
import { ErroBanco } from '../dados/banco';
import { ErroValidacao } from '../dados/esquema';
import { ErroIntegridade, RegistroDuplicado, RegistroNaoEncontrado } from '../dados/repositorio';
import { bancoDeTeste } from '../test/dados';
import { renderizar } from '../test/ui';
import { ContextoDados } from './contexto';
import { useAgora, useGravar, useLeitura, useUsarBanco } from './dados';
import { mensagemDoErro } from './erros';
import { avisarMudanca } from './mudancas';
import { ProvedorDados } from './ProvedorDados';

function Contador({ valor }: { readonly valor: { atual: number } }) {
  const leitura = useLeitura('contador', () => Promise.resolve(valor.atual));
  if (leitura.estado === 'carregando') return <p>carregando</p>;
  if (leitura.estado === 'erro') return <p>erro: {leitura.mensagem}</p>;
  return <p>valor {leitura.dados}</p>;
}

describe('useLeitura', () => {
  it('mostra carregando e depois os dados', async () => {
    await renderizar(<Contador valor={{ atual: 1 }} />);
    expect(screen.getByText('carregando')).toBeInTheDocument();
    expect(await screen.findByText('valor 1')).toBeInTheDocument();
  });

  it('lê de novo quando alguém avisa uma mudança, mantendo o valor antigo até chegar o novo', async () => {
    const valor = { atual: 1 };
    await renderizar(<Contador valor={valor} />);
    await screen.findByText('valor 1');
    valor.atual = 2;
    act(() => {
      avisarMudanca();
    });
    expect(await screen.findByText('valor 2')).toBeInTheDocument();
  });

  it('mostra a mensagem em português quando a leitura falha', async () => {
    const usar: UsarBanco = () => Promise.reject(new ErroBanco('banco indisponível'));
    render(
      <ProvedorDados usar={usar}>
        <Contador valor={{ atual: 1 }} />
      </ProvedorDados>,
    );
    expect(await screen.findByText(/erro: banco indisponível/)).toBeInTheDocument();
  });

  it('volta a "carregando" quando a chave muda', async () => {
    const banco = await bancoDeTeste();
    const usar: UsarBanco = (acao) => acao(banco);
    const lento = vi.fn(() => new Promise<string>(() => undefined));
    function Tela({ chave }: { readonly chave: string }) {
      const leitura = useLeitura(chave, chave === 'a' ? () => Promise.resolve('A') : lento);
      return <p>{leitura.estado === 'pronto' ? leitura.dados : leitura.estado}</p>;
    }
    const { rerender } = render(
      <ProvedorDados usar={usar}>
        <Tela chave="a" />
      </ProvedorDados>,
    );
    expect(await screen.findByText('A')).toBeInTheDocument();
    rerender(
      <ProvedorDados usar={usar}>
        <Tela chave="b" />
      </ProvedorDados>,
    );
    expect(screen.getByText('carregando')).toBeInTheDocument();
  });
});

describe('useGravar', () => {
  it('avisa as leituras quando a gravação termina, mesmo se falhar', async () => {
    const valor = { atual: 1 };
    const { usar } = await renderizar(<Contador valor={valor} />);
    await screen.findByText('valor 1');
    const { result } = renderHook(() => useGravar(), {
      wrapper: ({ children }) => <ProvedorDados usar={usar}>{children}</ProvedorDados>,
    });
    valor.atual = 5;
    await act(async () => {
      await result.current(() => Promise.resolve());
    });
    expect(await screen.findByText('valor 5')).toBeInTheDocument();
    valor.atual = 6;
    await act(async () => {
      await expect(result.current(() => Promise.reject(new Error('falhou')))).rejects.toThrow('falhou');
    });
    expect(await screen.findByText('valor 6')).toBeInTheDocument();
  });
});

describe('contexto padrão', () => {
  it('sem provedor usa o banco e o relógio reais', () => {
    const { result } = renderHook(() => ({ usar: useUsarBanco(), agora: useAgora() }));
    expect(typeof result.current.usar).toBe('function');
    expect(result.current.agora()).toBeInstanceOf(Date);
  });

  it('ProvedorDados entrega o que recebe', () => {
    const agora = () => new Date('2026-01-01T00:00:00Z');
    const { result } = renderHook(() => useAgora(), {
      wrapper: ({ children }) => <ProvedorDados agora={agora}>{children}</ProvedorDados>,
    });
    expect(result.current).toBe(agora);
    expect(ContextoDados).toBeDefined();
  });
});

describe('mensagemDoErro', () => {
  it('usa mensagens próprias para erros conhecidos e uma genérica para o resto', () => {
    expect(mensagemDoErro(new ErroBanco('Fechou'), 'salvar')).toBe('Fechou');
    expect(mensagemDoErro(new Error('x'), 'salvar')).toBe('Não foi possível salvar. Tente de novo.');
    expect(mensagemDoErro('texto', 'salvar')).toBe('Não foi possível salvar. Tente de novo.');
  });

  it('traduz os erros do repositório e a versão do banco', () => {
    expect(mensagemDoErro(new RegistroNaoEncontrado('x'), 'salvar')).toMatch(/Não encontrei/);
    expect(mensagemDoErro(new RegistroDuplicado('x'), 'salvar')).toMatch(/já existe/);
    expect(mensagemDoErro(new ErroIntegridade('Limite atingido'), 'salvar')).toBe('Limite atingido');
    expect(mensagemDoErro(new ErroValidacao('nome vazio'), 'salvar')).toMatch(/^Dado inválido\. nome vazio/);
    const versao = new Error('v');
    versao.name = 'VersionError';
    expect(mensagemDoErro(versao, 'salvar')).toMatch(/versão mais nova/);
  });

  it('explica falta de espaço', () => {
    const quota = new Error('cheio');
    quota.name = 'QuotaExceededError';
    expect(mensagemDoErro(quota, 'salvar')).toMatch(/espaço/i);
  });
});
