import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// Máquinas lentas ou frias (primeira rodada, CI) demoram a abrir o banco em memória e a carregar telas
// sob demanda: findBy*/waitFor esperam até 5 s (o padrão, 1 s, causava testes intermitentes).
configure({ asyncUtilTimeout: 5000 });
