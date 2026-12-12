/**
 * Proteção contra clickjacking.
 *
 * `frame-ancestors` não funciona em CSP via meta e o GitHub Pages não envia
 * X-Frame-Options, então o próprio app se recusa a rodar dentro de um iframe
 * de outro site.
 */
export function estaEmMoldura(janela: { readonly top: unknown; readonly self: unknown }): boolean {
  return janela.top !== janela.self;
}

export const AVISO_MOLDURA = 'O Forja não pode ser aberto dentro de outro site.';
