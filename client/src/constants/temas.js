/** Temas da roleta (espelham `server/services/wheel.js`). */
import { BookOpenCheck, Building2, Cog, HardHat, Medal, Puzzle } from 'lucide-react';

export const TEMAS = [
  { value: 'RAC', label: 'RAC', color: '#d0103a', icon: HardHat },
  { value: 'OURO', label: 'Ouro', color: '#b8860b', icon: Medal },
  { value: 'NR', label: 'NRs', color: '#00875a', icon: BookOpenCheck },
  { value: 'ENGENHARIA', label: 'Engenharia', color: '#1f6feb', icon: Cog },
  { value: 'OMEGA', label: 'Omega', color: '#7a1028', icon: Building2 },
  { value: 'DINAMICA', label: 'Desafio', color: '#c4007a', icon: Puzzle },
];

export const temaInfo = (value) => TEMAS.find((t) => t.value === value) || TEMAS[3];

/** Cores das alternativas (estilo quiz). */
export const OPTION_COLORS = { A: '#b0103f', B: '#1552c4', C: '#8a6400', D: '#00704c', E: '#6a2fc0' };
