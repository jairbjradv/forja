import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Avisa quando há uma nova versão do app (service worker em espera).
 *
 * Com `registerType: 'prompt'` a atualização nunca é aplicada sozinha: só quando
 * a pessoa toca em "Atualizar". Assim o app não recarrega no meio de um treino.
 *
 * A região role="status" fica sempre no DOM (para o leitor de tela anunciar a
 * mudança) e contém só o texto; os botões ficam fora dela.
 */
export function AvisoAtualizacao() {
  const {
    needRefresh: [precisaAtualizar, setPrecisaAtualizar],
    updateServiceWorker,
  } = useRegisterSW();

  return (
    <div className="aviso-atualizacao" data-visivel={precisaAtualizar}>
      <p role="status" className="aviso-atualizacao__texto">
        {precisaAtualizar ? 'Nova versão disponível' : ''}
      </p>
      {precisaAtualizar && (
        <div className="aviso-atualizacao__acoes">
          <button
            type="button"
            className="botao botao--primario"
            onClick={() => {
              void updateServiceWorker(true);
            }}
          >
            Atualizar
          </button>
          <button
            type="button"
            className="botao"
            onClick={() => {
              setPrecisaAtualizar(false);
            }}
          >
            Agora não
          </button>
        </div>
      )}
    </div>
  );
}
