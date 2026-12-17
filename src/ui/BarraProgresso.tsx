interface Props {
  readonly valor: number;
  readonly maximo: number;
  /** Nome para leitores de tela (o texto visível fica ao lado, no uso). */
  readonly rotulo: string;
}

/** Barra de progresso (<progress> nativo, estilizado por classe; sem estilo inline). */
export function BarraProgresso({ valor, maximo, rotulo }: Props) {
  const max = Math.max(1, maximo);
  return (
    <progress className="progresso" value={Math.min(Math.max(0, valor), max)} max={max} aria-label={rotulo}>
      {valor} de {maximo}
    </progress>
  );
}
