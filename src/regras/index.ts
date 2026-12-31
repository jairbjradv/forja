/**
 * Regras de treino (ESCOPO 4.1 e 4.2): funções puras, sem relógio interno, sem I/O.
 *
 * Premissas adotadas (uma por linha):
 * - Só série Válida, ativa (`excluido = false`), do mesmo `exercicio_id` vira referência; Aquecimento e Preparo nunca.
 * - Sessão excluída é ignorada junto com as séries dela; série cuja sessão não foi passada também.
 * - Histórico = sessões com `inicio` estritamente anterior ao da sessão atual; a atual, as do mesmo instante e as futuras ficam de fora.
 * - Datas são comparadas como instantes (Date.parse), não como texto: "08:00-03:00" vem depois de "10:00Z".
 * - Referência histórica = última válida (maior `feita_em`) da sessão mais recente (maior `inicio`) com `reduzir_5 = false` que tenha válida do exercício.
 * - Preferir sessões com `reduzir_5 = false` cobre as regras 4 e 5; energia baixa + Manter grava `reduzir_5 = false` e conta normal (regra 6).
 * - Sem sessão normal com o exercício (decisão do dono, 17/12/2026): vale a última válida da sessão Reduzir mais recente com o exercício, peso e reps como registrados.
 * - Ordem de preferência da referência: sessão normal mais recente com válida; senão, sessão Reduzir mais recente com válida; senão, nenhuma.
 * - Desempate de horário (mesmo `feita_em` ou mesmo `inicio`): vence o maior id, para o resultado não depender da ordem de entrada.
 * - Sessão atual com Reduzir (leitura literal da regra 3): TODA válida de hoje sugere referência histórica −5%, mesmo depois de já haver válida hoje.
 * - Em dia de Reduzir, as séries seguintes voltam a "referência −5%" mesmo que a pessoa suba a carga no meio do treino (leitura literal da regra 3).
 * - Com Reduzir, as repetições são as da referência histórica.
 * - Com Reduzir e sem nenhuma referência histórica (nem normal nem Reduzir): vale a última válida de hoje sem desconto; sem ela, null.
 * - Com normal disponível o desconto não se compõe: dois Reduzir seguidos partem do último treino normal.
 * - Caso extremo: só Reduzir no histórico e Reduzir hoje → o −5% incide sobre a carga já reduzida (consequência literal da regra 3, não regra nova).
 * - Sessão atual normal: a sugestão é a última válida do exercício, incluindo as de hoje.
 * - Arredondamento do −5%: múltiplo mais próximo do incremento; empate vai para baixo (o objetivo é reduzir).
 * - Alcance real do −5% num peso na grade: só muda com peso ≥ 10 passos (5% ≥ meio passo); passo 2,5 mantém até 22,5 kg, halter (2 kg) até 18 kg.
 * - A tela (Etapa 4) deve comparar sugestão com referência e, se iguais com Reduzir ativo, avisar "5% é menos que um passo, carga mantida".
 * - O −5% nunca devolve mais que o peso de entrada: peso fora da grade e abaixo de 10 passos que subiria fica no próprio peso (4 kg, passo 2,5 → 4).
 * - O −5% nunca zera uma carga positiva: se arredondaria para 0, devolve o próprio peso (1,3 kg, passo 2,5 → 1,3); peso 0 continua 0.
 * - Entradas inválidas (peso < 0, incremento ≤ 0, NaN, Infinity) lançam RangeError.
 * - Datas inválidas (`inicio` da atual e de sessões não excluídas, `feita_em` de válidas ativas do exercício) lançam RangeError, em qualquer ordem de entrada.
 * - Data corrompida em qualquer sessão derruba a sugestão: a tela deve capturar o RangeError e seguir sem sugestão, sem travar o registro.
 * - Validação e decisão custam O(sessões + séries) por chamada.
 * - `reduzir_5` = true só com energia 1 ou 2 E escolha "Reduzir 5%"; energia 3 a 5, sem resposta ou check-in pulado = false.
 * - Timer: estado `{ iniciado_em_ms, duracao_ms }` em epoch ms (JSON puro); tudo derivado de `agora_ms - iniciado_em_ms`.
 * - O ESCOPO não define duração padrão do descanso: a duração é parâmetro (a tela decide).
 * - Restante em segundos arredonda para cima e nunca fica negativo; restante zero = terminou.
 * - Relógio que volta para trás (agora < início) conta como nada decorrido: restante = duração inteira, nunca mais.
 * - +30 s soma ao fim mantendo o início; se o timer já terminou, recomeça com novo fim = agora + 30 s.
 * - Energia sugerida (decisão do dono): série a série, a carga vale antes das repetições; o exercício sobe ou cai pelo saldo; séries a mais não contam.
 * - "Maioria" = mais da metade dos exercícios comparáveis. Comparação: última sessão do mesmo treino com válida, fora as de Reduzir e de deload.
 */
export { TEXTO_MANTER, TEXTO_REDUZIR, deveOferecerReducao, escolhaParaReduzir5, type EscolhaEnergia } from './energia';
export { sugerirEnergia, type EntradaEnergiaSugerida } from './energiaSugerida';
export { deveSubirCarga, type EntradaProgressao } from './progressao';
export {
  pesoSugerido,
  reduzirCincoPorCento,
  type CargaSugerida,
  type EntradaPesoSugerido,
  type SerieParaPeso,
  type SessaoParaPeso,
} from './pesoSugerido';
export {
  ACRESCIMO_PADRAO_S,
  adicionarTempo,
  fimEmMs,
  iniciarTimer,
  restanteMs,
  restanteSegundos,
  terminou,
  type TimerDescanso,
} from './timer';
