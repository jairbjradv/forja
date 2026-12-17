import { useId, useState } from 'react';

interface Props {
  /** Rótulo visível e nome do campo (ex.: "Peso"). */
  readonly rotulo: string;
  readonly valor: number;
  readonly onChange: (valor: number) => void;
  /** Quanto os botões − e + somam (ex.: o incremento do aparelho). */
  readonly passo: number;
  readonly minimo?: number;
  readonly maximo?: number;
  /** Texto depois do número (ex.: "kg", "s"). */
  readonly unidade?: string;
  /** Aceita vírgula (kg). Sem isto o teclado é numérico e só inteiros valem. */
  readonly decimal?: boolean;
}

/** Evita 0,1 + 0,2 = 0,30000000000000004. */
function arredondar(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function formatar(n: number): string {
  return String(n).replace('.', ',');
}

/** Lê "82,5" ou "82.5"; null se não for um número válido. */
function lerNumero(texto: string, decimal: boolean): number | null {
  const limpo = texto.trim().replace(',', '.');
  if (limpo === '' || !/^\d+(\.\d+)?$/.test(limpo)) return null;
  const n = Number(limpo);
  if (!Number.isFinite(n)) return null;
  return decimal || Number.isInteger(n) ? n : null;
}

/**
 * Campo numérico com − e + (alvos de 44 px). Digitar vale; só chama `onChange`
 * com número válido dentro de `minimo`/`maximo`. Ao sair do campo, volta ao
 * último valor válido. Sugestões (ex.: peso sugerido) entram só como `valor`
 * inicial: a pessoa sempre pode editar.
 */
export function Stepper({
  rotulo,
  valor,
  onChange,
  passo,
  minimo = 0,
  maximo = Number.POSITIVE_INFINITY,
  unidade,
  decimal = false,
}: Props) {
  const id = useId();
  // Texto que a pessoa está digitando; null = mostrar o valor formatado.
  const [rascunho, setRascunho] = useState<string | null>(null);

  function ir(novo: number): void {
    setRascunho(null);
    onChange(Math.min(maximo, Math.max(minimo, arredondar(novo))));
  }

  function digitar(texto: string): void {
    setRascunho(texto);
    const n = lerNumero(texto, decimal);
    if (n !== null && n >= minimo && n <= maximo) onChange(n);
  }

  // aria-disabled (e não `disabled`): o botão apertado até o limite não pode perder o foco.
  const noMinimo = valor <= minimo;
  const noMaximo = valor >= maximo;

  return (
    <div className="stepper">
      <label htmlFor={id} className="stepper__rotulo">
        {rotulo}
        {unidade !== undefined && <span className="stepper__unidade"> ({unidade})</span>}
      </label>
      <div className="stepper__controles">
        <button
          type="button"
          className="stepper__botao"
          aria-label={`Diminuir ${rotulo}`}
          aria-disabled={noMinimo ? 'true' : undefined}
          onClick={() => {
            if (!noMinimo) ir(valor - passo);
          }}
        >
          −
        </button>
        <input
          id={id}
          className="stepper__campo"
          type="text"
          inputMode={decimal ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={rascunho ?? formatar(valor)}
          onChange={(evento) => {
            digitar(evento.currentTarget.value);
          }}
          onBlur={() => {
            setRascunho(null);
          }}
        />
        <button
          type="button"
          className="stepper__botao"
          aria-label={`Aumentar ${rotulo}`}
          aria-disabled={noMaximo ? 'true' : undefined}
          onClick={() => {
            if (!noMaximo) ir(valor + passo);
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}
