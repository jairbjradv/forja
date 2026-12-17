import avisos from '../../../NOTICE.md?raw';
import type { ReactNode } from 'react';
import { lerBlocos } from './blocosNotice';

/** Só `https://` vira link; qualquer outra coisa fica como texto. */
function ehLinkSeguro(url: string): boolean {
  return /^https:\/\/[^\s]+$/.test(url);
}

const INLINE = /\[([^\]]+)\]\(([^)\s]+)\)|<(https:\/\/[^>\s]+)>|\*\*([^*]+)\*\*|`([^`]+)`/g;

function Externo({ url, children }: { readonly url: string; readonly children: ReactNode }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** Texto com `[a](url)`, `<url>`, **negrito** e `código`, sempre como nós de texto do React. */
function renderInline(texto: string): ReactNode[] {
  const saida: ReactNode[] = [];
  let ultimo = 0;
  for (const achado of texto.matchAll(INLINE)) {
    if (achado.index > ultimo) saida.push(texto.slice(ultimo, achado.index));
    const [, rotulo, url, urlSimples, negrito, codigo] = achado;
    const chave = String(achado.index);
    if (rotulo !== undefined && url !== undefined) {
      saida.push(ehLinkSeguro(url) ? <Externo key={chave} url={url}>{rotulo}</Externo> : rotulo);
    } else if (urlSimples !== undefined) {
      saida.push(<Externo key={chave} url={urlSimples}>{urlSimples}</Externo>);
    } else if (negrito !== undefined) {
      saida.push(<strong key={chave}>{negrito}</strong>);
    } else if (codigo !== undefined) {
      saida.push(codigo);
    }
    ultimo = achado.index + achado[0].length;
  }
  if (ultimo < texto.length) saida.push(texto.slice(ultimo));
  return saida;
}

/** Créditos e licenças de terceiros (AGPL e MIT), lidos do NOTICE.md do repositório. */
/** `texto` só muda nos testes; o app usa o NOTICE.md. */
export function AvisoLicencas({ texto = avisos }: { readonly texto?: string }) {
  return (
    <details className="licencas">
      <summary>Créditos e licenças de terceiros</summary>
      <div className="licencas__corpo">
        {lerBlocos(texto).map((bloco, i) => {
          const chave = `${bloco.tipo}-${String(i)}`;
          if (bloco.tipo === 'titulo') return <h3 key={chave}>{bloco.texto}</h3>;
          if (bloco.tipo === 'licenca') return <pre key={chave}>{bloco.texto}</pre>;
          return <p key={chave}>{renderInline(bloco.texto)}</p>;
        })}
      </div>
    </details>
  );
}
