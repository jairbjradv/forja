import type { EntradaCatalogo } from './converter';

/**
 * Carrega o catálogo sob demanda: o JSON vira um chunk separado, fora do bundle inicial.
 * (As instruções ficam em `instrucoes.json`, que só será usado na fase 3.)
 */
export async function carregarCatalogo(): Promise<readonly EntradaCatalogo[]> {
  const modulo = await import('./catalogo.json');
  return modulo.default as readonly EntradaCatalogo[];
}
