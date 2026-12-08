import IntroBackdrop from './IntroBackdrop.jsx';
import { star } from './StarBall.jsx';

const ORBIT = 'M 14 92 a 166 62 0 1 0 332 0 a 166 62 0 1 0 -332 0';
const ORBIT_STARS = 8;
const LAP = 12; // segundos por volta

const BALLS = [
  { side: 'left', src: '/bola-omega.webp', alt: 'Bola Omega Service' },
  { side: 'right', src: '/bola-liga.webp', alt: 'Bola da Liga com o símbolo Omega' },
];

/** Abertura: as bolas Omega e Liga entram rolando, com luzes e estrelas em órbita. */
export default function BallDuo() {
  return (
    <>
      <IntroBackdrop />
      <div className="intro-stage">
        <div className="intro-rays" aria-hidden="true" />
        <svg viewBox="0 0 360 180" className="intro-orbit" aria-hidden="true">
          <path d={ORBIT} fill="none" stroke="rgba(160, 200, 255, 0.22)" />
          {Array.from({ length: ORBIT_STARS }, (_, i) => (
            <polygon key={i} points={star(0, 0, i % 2 ? 6 : 9)} fill="#fff">
              <animateMotion path={ORBIT} dur={`${LAP}s`} begin={`-${(i * LAP) / ORBIT_STARS}s`} repeatCount="indefinite" />
            </polygon>
          ))}
        </svg>
        {BALLS.map((ball) => (
          <div key={ball.side} className={`intro-ball-${ball.side}`}>
            <div className="intro-float">
              <img src={ball.src} alt={ball.alt} className="intro-ball" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
