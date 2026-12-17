/**
 * Hooks de dados da interface. Nenhum componente guarda a conexão do banco:
 * tudo passa por `usar` (do ProvedorDados).
 */
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { UsarBanco } from '../dados/banco';
import { ContextoDados } from './contexto';
import { mensagemDoErro } from './erros';
import { avisarMudanca, useVersaoDados } from './mudancas';

export function useUsarBanco(): UsarBanco {
  return useContext(ContextoDados).usar;
}

/** O relógio da interface (injetável nos testes). */
export function useAgora(): () => Date {
  return useContext(ContextoDados).agora;
}

/**
 * Como `usar`, mas avisa (`avisarMudanca`) quando a ação termina, para as telas
 * que leem esses dados atualizarem. Use para toda gravação.
 */
export function useGravar(): UsarBanco {
  const usar = useUsarBanco();
  return useCallback(
    async (acao) => {
      try {
        return await usar(acao);
      } finally {
        avisarMudanca();
      }
    },
    [usar],
  );
}

export type Leitura<T> =
  | { readonly estado: 'carregando' }
  | { readonly estado: 'erro'; readonly erro: unknown; readonly mensagem: string }
  | { readonly estado: 'pronto'; readonly dados: T };

interface Resultado<T> {
  readonly chave: string;
  readonly leitura: Leitura<T>;
}

/**
 * Lê dados do banco e lê de novo sempre que alguém grava (`avisarMudanca`).
 *
 * - `chave` identifica a leitura (ex.: `treino:${id}`); mudou a chave, volta a
 *   "carregando". `ler` pode ser uma função nova a cada render: vale a última.
 * - Na releitura os dados antigos continuam na tela até os novos chegarem.
 */
export function useLeitura<T>(chave: string, ler: (db: IDBDatabase) => Promise<T>): Leitura<T> {
  const usar = useUsarBanco();
  const versao = useVersaoDados();
  const ultimaLeitura = useRef(ler);
  const [resultado, setResultado] = useState<Resultado<T> | null>(null);

  // Declarado antes do efeito de leitura: roda primeiro e deixa `ler` em dia.
  useEffect(() => {
    ultimaLeitura.current = ler;
  });

  useEffect(() => {
    let ativo = true;
    usar((db) => ultimaLeitura.current(db)).then(
      (dados) => {
        if (ativo) setResultado({ chave, leitura: { estado: 'pronto', dados } });
      },
      (erro: unknown) => {
        if (ativo) {
          setResultado({ chave, leitura: { estado: 'erro', erro, mensagem: mensagemDoErro(erro, 'ler os dados') } });
        }
      },
    );
    return () => {
      ativo = false;
    };
  }, [chave, usar, versao]);

  return resultado?.chave === chave ? resultado.leitura : { estado: 'carregando' };
}
