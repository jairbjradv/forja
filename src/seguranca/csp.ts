/**
 * Content Security Policy do Forja.
 *
 * O GitHub Pages não permite definir cabeçalhos HTTP, então a política vai numa
 * `<meta http-equiv="Content-Security-Policy">`, injetada SÓ no build de produção
 * (ver vite.config.ts). O servidor de desenvolvimento do Vite/React usa scripts
 * inline para o HMR e não funcionaria com esta política.
 *
 * Limitações de CSP via meta (não há como contornar sem cabeçalhos):
 * - `frame-ancestors`, `report-uri`/`report-to` e `sandbox` são ignorados em meta,
 *   por isso não aparecem aqui;
 * - a política só vale para o que vem depois da meta, por isso ela vem logo após
 *   o `<meta charset>`, antes de qualquer script, estilo ou link.
 *
 * Diretivas (todas partem de `default-src 'none'`, liberando só o necessário):
 * - script-src 'self': só o bundle do próprio app; sem inline, sem eval.
 * - style-src 'self': só o CSS gerado pelo Vite; nada de `style=` inline.
 * - img-src 'self': só imagens da própria origem; sem `data:` (o vite.config
 *   fixa assetsInlineLimit: 0, então o Vite nunca embute assets como data URI).
 * - font-src 'self': fontes locais, se um dia houver (nada de CDN).
 * - connect-src 'self': o app não fala com nenhum servidor; só a própria origem
 *   (o workbox-window consulta o service worker/arquivos do próprio site).
 * - manifest-src 'self' e worker-src 'self': manifesto e service worker do PWA.
 * - base-uri 'none', form-action 'none', object-src 'none': fecham vetores
 *   clássicos (troca de <base>, envio de formulário para fora, plugins).
 *
 * Atenção: 'self' é a origem jairbjradv.github.io inteira, compartilhada por TODOS
 * os projetos GitHub Pages da conta (e o IndexedDB também é por origem). Por isso
 * não publique outro projeto Pages nessa conta sem domínio próprio.
 */
export const DIRETIVAS_CSP = {
  'default-src': ["'none'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'"],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'manifest-src': ["'self'"],
  'worker-src': ["'self'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
  'object-src': ["'none'"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

/** Monta a política no formato da meta tag: `diretiva valor; diretiva valor`. */
export function montarCsp(diretivas: Readonly<Record<string, readonly string[]>> = DIRETIVAS_CSP): string {
  return Object.entries(diretivas)
    .map(([nome, valores]) => [nome, ...valores].join(' '))
    .join('; ');
}

/** Política pronta para a meta tag. */
export const CSP = montarCsp();

/** Política de referrer: nenhum dado de navegação sai do app. */
export const REFERRER_POLICY = 'no-referrer';
