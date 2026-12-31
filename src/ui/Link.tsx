import type { MouseEvent, ReactNode } from 'react';
import { navegar } from './caminhos';

interface Props {
  /** Caminho do app, ex.: "/treino/abc" (sem o "#"). */
  readonly para: string;
  readonly className?: string;
  readonly children: ReactNode;
  readonly 'aria-label'?: string;
  readonly 'aria-current'?: 'page';
  /** Roda antes de navegar; `preventDefault()` cancela. */
  readonly onClick?: (evento: MouseEvent<HTMLAnchorElement>) => void;
}

/** Link interno (`<a href="#/...">`). Clique com Ctrl/Cmd ou botão do meio segue o padrão do navegador. */
export function Link({ para, className, children, onClick, ...resto }: Props) {
  function aoClicar(evento: MouseEvent<HTMLAnchorElement>): void {
    onClick?.(evento);
    if (evento.defaultPrevented || evento.button !== 0) return;
    if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    navegar(para);
  }
  return (
    <a href={`#${para}`} className={className} onClick={aoClicar} {...resto}>
      {children}
    </a>
  );
}
