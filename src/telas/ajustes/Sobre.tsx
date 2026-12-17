import { useId } from 'react';
import { version } from '../../../package.json';
import { Cartao } from '../../ui';
import { AvisoLicencas } from './AvisoLicencas';

export const URL_CODIGO_FONTE = 'https://github.com/jairbjradv/forja';

/** Ajustes · Sobre: versão, código-fonte (AGPL) e créditos de terceiros. */
export function Sobre() {
  const idTitulo = useId();
  return (
    <Cartao como="section" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className="cartao__titulo">
        Sobre
      </h2>
      <p className="cartao__texto">Forja — cada série conta. Versão {version}.</p>
      <p className="cartao__texto">
        Licença: AGPL-3.0-or-later. O código-fonte completo é público:{' '}
        <a href={URL_CODIGO_FONTE} target="_blank" rel="noopener noreferrer">
          Código-fonte
        </a>
        .
      </p>
      <AvisoLicencas />
    </Cartao>
  );
}
