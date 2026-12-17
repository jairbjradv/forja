/**
 * Check-in de energia e a escolha "Reduzir 5% ou Manter" (ESCOPO 4.1, regras 2, 3 e 6).
 *
 * Funções puras: só traduzem a resposta do check-in no booleano que vai em
 * `Sessao.reduzir_5`. Quem pergunta e grava é a tela.
 */
import type { Nota } from '../dados/tipos';

/** Texto do botão que aplica o −5% nas válidas de hoje. */
export const TEXTO_REDUZIR = 'Reduzir 5%';

/** Texto do botão que mantém a carga (o treino conta como referência normal). */
export const TEXTO_MANTER = 'Manter';

/** Resposta da pergunta feita quando a energia está baixa. */
export type EscolhaEnergia = 'reduzir' | 'manter';

/** Regra 2: a pergunta só aparece com energia 1 ou 2. Sem resposta (null) não pergunta. */
export function deveOferecerReducao(energia: Nota | null): boolean {
  return energia === 1 || energia === 2;
}

/**
 * Valor de `Sessao.reduzir_5`: true só com energia 1 ou 2 E escolha "reduzir".
 * Energia normal (3 a 5), energia sem resposta ou check-in pulado → false,
 * mesmo que chegue "reduzir" (a pergunta nem deveria ter aparecido).
 * Energia baixa + "manter" → false: conta como referência normal (regra 6).
 */
export function escolhaParaReduzir5(energia: Nota | null, escolha: EscolhaEnergia): boolean {
  return deveOferecerReducao(energia) && escolha === 'reduzir';
}
