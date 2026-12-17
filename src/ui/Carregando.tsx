/** Fallback acessível de carregamento (Suspense e leituras do banco). */
export function Carregando({ texto = 'Carregando…' }: { readonly texto?: string }) {
  return (
    <p role="status" className="carregando">
      {texto}
    </p>
  );
}
