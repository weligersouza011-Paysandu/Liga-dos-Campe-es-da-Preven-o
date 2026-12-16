/** Iniciais de um nome (até 2 letras), ignorando conectivos como "de", "da". */
export function iniciais(nome = '') {
  const partes = String(nome)
    .trim()
    .split(/\s+/)
    .filter((p) => p && !/^(d[aeo]s?|e)$/i.test(p));
  if (!partes.length) return '?';
  const first = partes[0][0];
  const last = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/**
 * Foto do premiado preenchendo o contêiner pai (que define tamanho e recorte),
 * respeitando o enquadramento salvo (posição X/Y em % e zoom).
 * Sem foto: avatar elegante com as iniciais.
 */
export default function Foto({ foto, nome, x = 50, y = 50, zoom = 1, className = '', semAvatar = false }) {
  if (foto) {
    return (
      <img
        src={foto}
        alt={nome ? `Foto de ${nome}` : ''}
        draggable={false}
        className={`h-full w-full select-none object-cover ${className}`}
        style={{
          objectPosition: `${x}% ${y}%`,
          transform: `scale(${zoom})`,
          transformOrigin: `${x}% ${y}%`,
        }}
      />
    );
  }
  if (semAvatar) return null;
  return (
    <div
      className={`rc-avatar flex h-full w-full items-center justify-center ${className}`}
      aria-label={nome ? `Avatar de ${nome}` : 'Avatar'}
    >
      <span className="rc-avatar-text">{iniciais(nome)}</span>
    </div>
  );
}
