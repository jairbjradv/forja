/**
 * Regras de recuperação e volume (fase 4): funções puras, sem relógio interno, sem I/O.
 * Uso: `montarHistorico` uma vez com as tabelas lidas; as outras funções recebem o resultado.
 *
 * Premissas adotadas (uma por linha):
 * - Registros excluídos não contam; exercício excluído continua valendo nas séries antigas.
 * - Série com 0 repetição, de sessão desconhecida ou de exercício desconhecido é ignorada; o músculo `outros` não conta.
 * - Data inválida em sessão ou série ativa lança RangeError: a tela captura e segue sem sugestão.
 * - "Útil" = série válida com peso de estímulo acima de 0, ou seja, RIR 0 a 3 (RIR 3 conta meia).
 * - RIR vazio na válida: estimado (arredondado) pela melhor marca dos 90 dias até a sessão; sem estimativa, estímulo 0 e fadiga 1.
 * - RIR estimado vale para contar séries e fadiga, nunca para comparar desempenho.
 * - Músculo que aparece como principal e secundário no mesmo exercício conta como principal.
 * - O 1,5× vale para toda série feita quando o músculo já chegou ao teto, inclusive preparo e RIR 4 ou mais.
 * - Novidade = (7 dias + 4) / (28 dias ÷ 4 + 4), em dias do calendário, sobre a fadiga das sessões, entre 0,75 e 1,5.
 * - Novidade = 1 enquanto o app não tiver 28 dias de histórico, contados da 1ª sessão com série de qualquer músculo.
 * - Meia-vida: trapézio 30 h (costas); antebraço 24 h (braços); glúteos, panturrilha, adutores e abdutores 48 h (pernas).
 * - A fadiga decai a partir da última série do músculo na sessão; sessão com série depois de `agora` não conta.
 * - Painel semanal: 7 dias corridos pelo início da sessão; estímulo de músculo secundário também conta frequência e janela.
 * - Dias sem estímulo do painel = soma dos dias perdidos dentro dos 7; o aviso usa os dias desde a última útil.
 * - Sem registro de prioridade: Desenvolvimento, meta 8, teto 6.
 * - Fluxograma: avalia a semana passada, de segunda a domingo, no 1º treino da semana.
 * - Desempenho: só exercícios com o músculo como principal; cada um contra a vez anterior dele, mesmo em outro treino, se foi há no máximo 28 dias.
 * - Sessões com Reduzir 5% e de deload ficam fora das comparações de desempenho.
 * - Exercício sem carga compara repetições; com carga contra sem carga não se compara. Máquina de ajuda não é reconhecida.
 * - Sem resposta de dor articular ou de energia na semana, o volume não sobe (motivo `sem_checkin`).
 * - Manter sugere a própria meta. Reduzir tira 1 ou 2 da meta; quem fez menos que a meta − 1 mantém (motivo `abaixo_da_meta`).
 * - Alerta de recuperação ou deload sugerido impede aumentar, mesmo com a semana passada boa.
 * - Aumento parte do que foi feito, não da meta; Desenvolvimento para em 12 e só passa disso mudando para Foco.
 * - MVR = maior volume semanal (inteiro, para baixo) com progresso e recuperação controlada.
 * - Alerta 1 "caindo" = melhor e1RM da quinzena ≥ 2% abaixo da anterior em 60% dos exercícios do músculo.
 * - Alertas olham no máximo 28 dias (o de cansaço, 7) e nada anterior ao fim do último deload aceito.
 * - "2 ou mais alertas" = tipos diferentes: 1 e 2 juntos. Dois músculos com o alerta 1 não pedem deload; o alerta 2 sozinho só informa.
 * - Deload dura 7 dias a partir da sessão em que foi aceito; `Sugestao.tipo` precisa ser `SUGESTAO_DELOAD`.
 * - Respondida (sim ou não), a sugestão de deload só volta depois de 3 semanas.
 * - Calibração: energia ou sono sem resposta não conta; músculo já trabalhado em outra sessão do dia também não; sessão neutra zera os sinais; sinal extra na mesma semana espera.
 */
export { RIR_NO_DELOAD, alertaDesempenho, avaliarAlertas, deloadEmAndamento, seriesNoDeload, type Alertas } from './alertas';
export { aplicarSinal, calibracaoInicial, sinalDaSessao, type DadosCalibracao } from './calibracao';
export { SUGESTAO_DELOAD, montarHistorico, type CargaDaSessao, type EntradaHistorico, type Historico } from './historico';
export {
  MAX_GRUPOS_EM_FOCO,
  METAS,
  avisarFocoDemais,
  dadosParaNivel,
  prioridadeDe,
  situacaoDaMeta,
  type DadosPrioridade,
  type Meta,
  type SituacaoMeta,
} from './prioridade';
export { meiaVidaDe, recuperacaoDeTodos, recuperacaoDoMusculo, type EstadoMuscular, type Recuperacao } from './recuperacao';
export { ehPrimeiroTreinoDaSemana, painelSemanal, type PainelSemanal } from './semana';
export { e1rm, pesoDaSerie, type PesoSerie } from './series';
export {
  ajusteDoDia,
  quedaNoExercicio,
  resumoNoTreino,
  type AjusteDoDia,
  type QuedaNoExercicio,
  type ResumoNoTreino,
} from './treino';
export { avaliarVolume, type AcaoVolume, type AvaliacaoVolume, type MotivoVolume } from './volume';
