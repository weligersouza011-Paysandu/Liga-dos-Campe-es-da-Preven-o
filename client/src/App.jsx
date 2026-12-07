import { Navigate, Route, Routes } from 'react-router-dom';

import Music from './components/Music.jsx';
import PlayerMobile from './pages/PlayerMobile.jsx';
import AdminHost from './pages/AdminHost.jsx';

export default function App() {
  return (
    <>
    <Music />
    <Routes>
      {/* Celular dos participantes */}
      <Route path="/" element={<PlayerMobile />} />
      {/* Telão do evento */}
      <Route path="/tv" element={<Navigate to="/admin" replace />} />
      {/* Mesa de controle do ADM */}
      <Route path="/admin" element={<AdminHost />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
