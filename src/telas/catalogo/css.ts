/**
 * Confere o CSS do catálogo: toda classe dele tem o prefixo `catalogo-` e nenhuma delas aparece em
 * outro CSS do projeto. Um nome genérico (`.opcoes`, `.campo`) repetido em outra folha vaza para as
 * outras telas assim que o chunk do catálogo carrega. Usado por `scripts/check-dist.ts`.
 */

export const PREFIXO_CATALOGO = 'catalogo-';

/** Classes citadas nos seletores da folha (comentários e valores de propriedades ficam de fora). */
export function classesDoCss(css: string): Set<string> {
  const semComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const classes = new Set<string>();
  for (const [, seletor = ''] of semComentarios.matchAll(/([^{};]+)\{/g)) {
    for (const [, classe = ''] of seletor.matchAll(/\.([a-zA-Z][\w-]*)/g)) classes.add(classe);
  }
  return classes;
}

/**
 * Problemas do CSS do catálogo. `folhas`: caminho → texto de cada .css do projeto;
 * `doCatalogo`: o caminho da folha do catálogo.
 */
export function problemasDoCssDoCatalogo(folhas: Readonly<Record<string, string>>, doCatalogo: string): string[] {
  const problemas: string[] = [];
  const texto = folhas[doCatalogo];
  if (texto === undefined) return [`${doCatalogo} não encontrado`];
  const minhas = classesDoCss(texto);
  for (const classe of minhas) {
    if (!classe.startsWith(PREFIXO_CATALOGO)) problemas.push(`.${classe} em ${doCatalogo} sem o prefixo ${PREFIXO_CATALOGO}`);
  }
  for (const [arquivo, css] of Object.entries(folhas)) {
    if (arquivo === doCatalogo) continue;
    for (const classe of classesDoCss(css)) {
      if (minhas.has(classe)) problemas.push(`.${classe} definida em ${doCatalogo} e em ${arquivo}`);
    }
  }
  return problemas;
}
