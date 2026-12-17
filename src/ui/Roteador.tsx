import { useEffect } from "react";
import { NaoEncontrado } from "./NaoEncontrado";
import { acharRota, useCaminho, type Rota } from "./caminhos";

/** Mostra a tela do caminho atual (ou "não encontrado"). A barra de abas é da casca do app. */
export function Roteador({ rotas }: { readonly rotas: readonly Rota[] }) {
  const caminho = useCaminho();
  const achada = acharRota(rotas, caminho);

  // Tela nova começa no topo (o hash não zera a rolagem sozinho).
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [caminho]);

  // `key`: ao trocar de tela (mesmo com a mesma rota, outro id) o estado interno recomeça.
  return (
    <div key={caminho} className="roteador">
      {achada === null ? (
        <NaoEncontrado />
      ) : (
        achada.rota.elemento(achada.parametros)
      )}
    </div>
  );
}
