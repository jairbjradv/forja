import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

/** Limite exigido para as regras de treino, os dados e o backup. */
const LIMITE_CRITICO = { lines: 90, functions: 90, branches: 90, statements: 90 } as const;

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      // Fuso fixo: datas locais (nome do backup, AAAA-MM-DD) testadas sempre igual,
      // em qualquer máquina ou CI. São Paulo = UTC−3, sem horário de verão.
      env: { TZ: 'America/Sao_Paulo' },
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      restoreMocks: true,
      // Folga para máquinas lentas; o asyncUtilTimeout do Testing Library (5 s) fica abaixo disto.
      testTimeout: 15_000,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/**/*.d.ts'],
        reporter: ['text', 'html', 'lcov'],
        thresholds: {
          lines: 80,
          functions: 80,
          branches: 80,
          statements: 80,
          'src/regras/**': LIMITE_CRITICO,
          'src/dados/**': LIMITE_CRITICO,
          'src/backup/**': LIMITE_CRITICO,
          'src/catalogo/**': LIMITE_CRITICO,
        },
      },
    },
  }),
);
