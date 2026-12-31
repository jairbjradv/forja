import { Link } from '../../ui';
import './recuperacao.css';

const PAGINAS = [
  { para: '/volume', rotulo: 'Volume semanal' },
  { para: '/musculos', rotulo: 'Músculos' },
  { para: '/prioridade', rotulo: 'Prioridade' },
] as const;

export function NavRecuperacao({ atual }: { readonly atual: (typeof PAGINAS)[number]['para'] }) {
  return (
    <nav className="recuperacao__nav" aria-label="Recuperação e volume">
      {PAGINAS.map(({ para, rotulo }) => (
        <Link key={para} para={para} className="botao" {...(para === atual ? { 'aria-current': 'page' as const } : {})}>
          {rotulo}
        </Link>
      ))}
    </nav>
  );
}
