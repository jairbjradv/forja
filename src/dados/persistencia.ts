/**
 * Pede ao navegador armazenamento persistente (`navigator.storage.persist()`),
 * para o sistema não apagar os dados do app quando faltar espaço.
 *
 * Chamado a cada abertura do app. Nunca lança: se a API não existir (navegador
 * antigo) ou a promessa rejeitar, devolve false e o app segue normalmente.
 */
export async function pedirPersistencia(
  navegador: { readonly storage?: Partial<Pick<StorageManager, 'persist'>> } = globalThis.navigator,
): Promise<boolean> {
  const persist = navegador.storage?.persist;
  if (typeof persist !== 'function') return false;
  try {
    return await persist.call(navegador.storage);
  } catch {
    return false;
  }
}
