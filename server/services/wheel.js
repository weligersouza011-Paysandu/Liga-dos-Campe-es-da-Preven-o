/**
 * Roleta: o servidor sorteia o tema e a pergunta, para que telão, mesa e
 * celulares animem a MESMA roleta e parem no mesmo lugar.
 */
import { query } from '../config/db.js';

export const TEMAS = ['RAC', 'OURO', 'NR', 'ENGENHARIA', 'OMEGA', 'DINAMICA'];

/** Tema de uma linha de `activities` (desafios sem tema caem num padrão). */
export function temaDe(row) {
  if (TEMAS.includes(row?.tema)) return row.tema;
  if (row?.activity_type === 'REGRA_OURO') return 'OURO';
  if (row?.activity_type === 'PUZZLE_RAC') return 'DINAMICA';
  return 'ENGENHARIA';
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * Sorteia um tema entre os que ainda têm perguntas e depois uma pergunta dele.
 * Marca a pergunta como jogada. Retorna null quando não resta nenhuma.
 */
export async function drawActivity() {
  const { rows } = await query(
    `SELECT a.id, a.tema, a.activity_type
       FROM activities a
      WHERE NOT a.jogada AND NOT a.eh_final
        AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.activity_id = a.id)`
  );
  if (!rows.length) return null;

  const tema = pick([...new Set(rows.map(temaDe))]);
  const chosen = pick(rows.filter((r) => temaDe(r) === tema));
  await query('UPDATE activities SET jogada = TRUE WHERE id = $1', [chosen.id]);

  return { activityId: chosen.id, tema, restantes: rows.length - 1 };
}
