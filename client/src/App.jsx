import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

import Music from './components/Music.jsx';
import PlayerMobile from './pages/PlayerMobile.jsx';
import AdminHost from './pages/AdminHost.jsx';
import Apresentacao from './pages/Apresentacao.jsx';
import Apresentador from './pages/Apresentador.jsx';

export default function App() {
  // A cerimônia de reconhecimentos tem seu próprio som: sem a música de fundo.
  const cerimonia = /^\/(cerimonia|reconhecimentos)/.test(useLocation().pathname);
  const { search } = useLocation();
  return (
    <>
    {!cerimonia && <Music />}
    <Routes>
      {/* Celular dos participantes */}
      <Route path="/" element={<PlayerMobile />} />
      {/* Telão do evento */}
      <Route path="/tv" element={<Navigate to="/admin" replace />} />
      {/* Mesa de controle do ADM */}
      <Route path="/admin" element={<AdminHost />} />
      {/* Cerimônia de reconhecimentos (tela cheia, sem menu) */}
      <Route path="/cerimonia/apresentar" element={<Apresentacao />} />
      <Route path="/cerimonia/apresentador" element={<Apresentador />} />
      {/* rota antiga: redireciona mantendo os parâmetros */}
      <Route path="/reconhecimentos/apresentar" element={<Navigate to={`/cerimonia/apresentar${search}`} replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
