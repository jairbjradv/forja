/**
 * Saídas da edição de exercício que mexem no histórico do navegador sem deixar entradas repetidas
 * nem exercícios excluídos para o "voltar" do celular.
 *
 * A edição só é aberta pelo link da tela do exercício, então, quando o app já navegou, o passo
 * anterior do histórico é a tela do exercício. `voltar()` (de `ui`) dá esse passo; se a pessoa
 * abriu direto na edição, troca a entrada pelo destino. Limitação: se alguém digitar o endereço da
 * edição à mão depois de navegar, o passo atrás cai em outra tela (nada se perde).
 */
import { navegar, voltar } from "../../ui";

/** Milissegundos de espera pelo passo atrás antes de ir direto ao destino (o histórico pode não responder). */
const ESPERA_MS = 1500;

/** Espera o próximo `hashchange` (o passo atrás é assíncrono); se não vier, chama `semMudanca`. */
function aoMudarOHash(aoMudar: () => void, semMudanca: () => void): void {
  const parar = (): void => {
    window.clearTimeout(reserva);
    window.removeEventListener("hashchange", mudou);
  };
  const mudou = (): void => {
    parar();
    aoMudar();
  };
  const reserva = window.setTimeout(() => {
    parar();
    semMudanca();
  }, ESPERA_MS);
  window.addEventListener("hashchange", mudou);
}

/**
 * Volta um passo até `destino` (a tela de onde a edição foi aberta), sem criar entrada nova.
 * Sem passo anterior no app, troca a entrada atual por `destino`.
 */
export function voltarPara(destino: string): void {
  const antes = window.location.hash;
  voltar(destino);
  if (window.location.hash !== antes) return; // não havia passo anterior: já trocou a entrada
  aoMudarOHash(
    () => undefined,
    () => {
      navegar(destino, { substituir: true });
    },
  );
}

/**
 * Depois de excluir: vai ao treino sem deixar a tela do exercício excluído no histórico. Volta um
 * passo (para a tela do exercício) e troca essa entrada pelo treino; o voltar do celular passa a
 * levar ao que havia antes do exercício.
 */
export function irAoTreinoSemExcluido(
  caminhoExercicio: string,
  caminhoTreino: string,
): void {
  const antes = window.location.hash;
  voltar(caminhoTreino);
  if (window.location.hash !== antes) return; // não havia passo anterior: já trocou a entrada
  aoMudarOHash(
    () => {
      navegar(caminhoTreino, {
        substituir: window.location.hash === `#${caminhoExercicio}`,
      });
    },
    () => {
      navegar(caminhoTreino, { substituir: true });
    },
  );
}
