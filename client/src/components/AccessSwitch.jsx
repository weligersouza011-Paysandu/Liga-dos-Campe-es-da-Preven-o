import { Link } from 'react-router-dom';
import { Smartphone, Tv } from 'lucide-react';

/** Escolha de acesso na entrada: Jogador (padrão) ou ADM / TV. */
export default function AccessSwitch({ active }) {
  const item = (key, to, Icon, label) => (
    <Link
      to={to}
      aria-current={active === key ? 'page' : undefined}
      className={`display flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-3 font-bold transition ${
        active === key ? 'bg-white text-night-900' : 'text-white/80'
      }`}
    >
      <Icon className="h-5 w-5" /> {label}
    </Link>
  );
  return (
    <nav className="anim-intro flex gap-1 rounded-full bg-black/25 p-1" style={{ '--d': '600ms' }}>
      {item('player', '/', Smartphone, 'Jogador')}
      {item('adm', '/admin', Tv, 'ADM / TV')}
    </nav>
  );
}
