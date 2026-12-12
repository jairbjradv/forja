import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AVISO_MOLDURA, estaEmMoldura } from './seguranca/moldura';
import './estilos.css';

const raiz = document.getElementById('root');
if (!raiz) {
  throw new Error('Elemento #root não encontrado em index.html');
}

if (estaEmMoldura(window)) {
  // Anti-clickjacking: dentro de um iframe o app não é renderizado.
  const aviso = document.createElement('p');
  aviso.className = 'bloqueio-moldura';
  aviso.textContent = AVISO_MOLDURA;
  raiz.replaceChildren(aviso);
} else {
  createRoot(raiz).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
