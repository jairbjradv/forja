/**
 * Roteador por hash (`#/treino/abc`): funciona no subcaminho do GitHub Pages, no
 * offline e com o botão voltar do celular. Sem biblioteca.
 */
import { useSyncExternalStore, type ReactNode } from 'react';

/** Parâmetros do caminho (`:nome` do padrão), já decodificados. */
export type Parametros = Readonly<Record<string, string>>;

export interface CorrespondenciaRota {
  readonly parametros: Parametros;
}

export interface Rota {
  /** Ex.: "/treino/:treinoId". */
  readonly padrao: string;
  /** Mostrar a barra de abas nesta tela. */
  readonly abas?: boolean;
  readonly elemento: (parametros: Parametros) => ReactNode;
}

/** Caminho atual a partir do hash: "#/treino/abc" vira "/treino/abc"; vazio vira "/". */
export function caminhoDoHash(hash: string): string {
  const bruto = hash.startsWith('#') ? hash.slice(1) : hash;
  const semBusca = bruto.split(/[?#]/, 1)[0] ?? '';
  const caminho = semBusca.startsWith('/') ? semBusca : `/${semBusca}`;
  return caminho.length > 1 && caminho.endsWith('/') ? caminho.slice(0, -1) : caminho;
}

/**
 * Casa um caminho com um padrão (`/treino/:treinoId/exercicio/:exercicioId`).
 * Devolve os parâmetros, ou null se não casar. Segmento mal codificado não casa.
 */
export function casarCaminho(padrao: string, caminho: string): CorrespondenciaRota | null {
  const partesPadrao = padrao.split('/').filter(Boolean);
  const partesCaminho = caminho.split('/').filter(Boolean);
  if (partesPadrao.length !== partesCaminho.length) return null;
  const parametros: Record<string, string> = {};
  for (const [i, parte] of partesPadrao.entries()) {
    const atual = partesCaminho[i] ?? '';
    if (parte.startsWith(':')) {
      try {
        parametros[parte.slice(1)] = decodeURIComponent(atual);
      } catch {
        return null;
      }
    } else if (parte !== atual) {
      return null;
    }
  }
  return { parametros };
}

/** Procura a rota do caminho (a primeira que casar). */
export function acharRota(rotas: readonly Rota[], caminho: string): { rota: Rota; parametros: Parametros } | null {
  for (const rota of rotas) {
    const casou = casarCaminho(rota.padrao, caminho);
    if (casou !== null) return { rota, parametros: casou.parametros };
  }
  return null;
}

/** Monta um caminho com um segmento seguro (ids e nomes viram texto codificado). */
export function segmento(valor: string): string {
  return encodeURIComponent(valor);
}

/** Houve alguma navegação dentro do app nesta aba? (então há para onde voltar) */
let jaNavegou = false;

window.addEventListener('hashchange', () => {
  jaNavegou = true;
});

function assinar(ouvinte: () => void): () => void {
  window.addEventListener('hashchange', ouvinte);
  return () => {
    window.removeEventListener('hashchange', ouvinte);
  };
}

/** O caminho atual, e a tela atualiza quando ele muda. */
export function useCaminho(): string {
  return useSyncExternalStore(assinar, () => caminhoDoHash(window.location.hash));
}

/** Vai para outro caminho. `substituir` troca a entrada atual (não cria passo no voltar). */
export function navegar(caminho: string, { substituir = false }: { readonly substituir?: boolean } = {}): void {
  jaNavegou = true;
  const destino = `#${caminho}`;
  if (substituir) {
    window.location.replace(destino);
  } else {
    window.location.hash = destino;
  }
}

/**
 * Volta um passo no histórico. Se a pessoa abriu direto nesta tela (nada do app
 * antes), vai para `alternativa` em vez de sair do app.
 */
export function voltar(alternativa = '/'): void {
  if (jaNavegou) {
    window.history.back();
  } else {
    navegar(alternativa, { substituir: true });
  }
}
