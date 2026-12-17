import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from './Link';

interface Props {
  readonly titulo: string;
  /** Linha pequena acima do título (ex.: data, "Treino de hoje"). */
  readonly sobretitulo?: string;
  readonly subtitulo?: string;
  /** Caminho do link "‹ voltar" (omita nas telas principais). */
  readonly voltarPara?: string;
  /** Texto do link voltar (padrão "Início"). */
  readonly voltarRotulo?: string;
  readonly children?: ReactNode;
}

/**
 * Cabeçalho de toda tela: link voltar opcional e o título (h1). Ao abrir a tela
 * o foco vai para o título, para o leitor de tela anunciar onde a pessoa está.
 */
export function CabecalhoTela({ titulo, sobretitulo, subtitulo, voltarPara, voltarRotulo = 'Início', children }: Props) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <header className="cabecalho">
      {voltarPara !== undefined && (
        <Link para={voltarPara} className="cabecalho__voltar" aria-label={`Voltar para ${voltarRotulo}`}>
          <span aria-hidden="true">‹</span> {voltarRotulo}
        </Link>
      )}
      {sobretitulo !== undefined && <p className="cabecalho__sobretitulo">{sobretitulo}</p>}
      <h1 ref={tituloRef} tabIndex={-1} className="cabecalho__titulo">
        {titulo}
      </h1>
      {subtitulo !== undefined && <p className="cabecalho__subtitulo">{subtitulo}</p>}
      {children}
    </header>
  );
}
