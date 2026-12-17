import { useId, useState } from 'react';
import { version } from '../../../package.json';
import { Cartao } from '../../ui';
import { AvisoLicencas } from './AvisoLicencas';
import { versaoCurta } from './versao';

export const URL_CODIGO_FONTE = 'https://github.com/jairbjradv/forja';

/**
 * Ajustes · Sobre: autoria, versão e, discretos, o aviso AGPL com o link do
 * código-fonte e os créditos de terceiros (exigidos pela AGPL e pelas licenças MIT).
 */
export function Sobre() {
  const idTitulo = useId();
  const idCreditos = useId();
  const [creditosAbertos, setCreditosAbertos] = useState(false);
  return (
    <Cartao como="section" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className="cartao__titulo">
        Sobre
      </h2>
      <p className="cartao__texto">Desenvolvido por Jairbjr · © 2026 · {versaoCurta(version)}</p>
      <p className="sobre__legal">
        <a href={URL_CODIGO_FONTE} target="_blank" rel="noopener noreferrer">
          Código aberto (AGPL)
        </a>
        <span aria-hidden="true"> · </span>
        <button
          type="button"
          className="sobre__creditos"
          aria-expanded={creditosAbertos}
          aria-controls={idCreditos}
          onClick={() => { setCreditosAbertos((aberto) => !aberto); }}
        >
          Créditos
        </button>
      </p>
      <div id={idCreditos} hidden={!creditosAbertos}>
        <AvisoLicencas />
      </div>
    </Cartao>
  );
}
