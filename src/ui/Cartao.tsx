import type { ReactNode } from 'react';

interface Props {
  readonly variante?: 'padrao' | 'destaque' | 'aviso';
  readonly como?: 'div' | 'section' | 'article' | 'li';
  readonly className?: string;
  readonly 'aria-labelledby'?: string;
  readonly children: ReactNode;
}

/** Cartão branco arredondado do protótipo. `destaque` = azul; `aviso` = âmbar. */
export function Cartao({ variante = 'padrao', como: Etiqueta = 'div', className, children, ...resto }: Props) {
  const classes = ['cartao', variante === 'padrao' ? '' : `cartao--${variante}`, className ?? ''].filter(Boolean).join(' ');
  return (
    <Etiqueta className={classes} {...resto}>
      {children}
    </Etiqueta>
  );
}
