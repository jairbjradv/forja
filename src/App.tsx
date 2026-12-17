import { SecaoBackup } from './backup/SecaoBackup';
import { AvisoAtualizacao } from './pwa/AvisoAtualizacao';

const URL_CODIGO_FONTE = 'https://github.com/jairbjradv/forja';

export function App() {
  return (
    <>
      <main className="conteudo">
        <h1 className="titulo">Forja</h1>
        <p className="lema">cada série conta</p>
        <p className="aviso">
          App em construção. Por enquanto esta é só a fundação: o registro de treinos chega nas
          próximas versões.
        </p>
        <SecaoBackup />
      </main>
      <AvisoAtualizacao />
      <footer className="rodape">
        <a href={URL_CODIGO_FONTE} target="_blank" rel="noopener noreferrer">
          Código-fonte
        </a>{' '}
        <span>· AGPL-3.0-or-later</span>
      </footer>
    </>
  );
}
