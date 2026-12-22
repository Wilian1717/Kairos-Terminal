// Made by a script from the Kairos logo: the clock with a spear hand and a winged tail.
// The full logo (with the Greek key ring) is public/kairos-logo.svg; this simple mark is for small sizes.
export function KairosMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <circle cx="50" cy="50" r="44" fill="none" stroke="#C8A24A" strokeWidth="7" />
      <line x1="50.00" y1="20.00" x2="50.00" y2="14.00" stroke="#C8A24A" strokeWidth="6" strokeLinecap="round" />
      <line x1="80.00" y1="50.00" x2="86.00" y2="50.00" stroke="#C8A24A" strokeWidth="6" strokeLinecap="round" />
      <line x1="50.00" y1="80.00" x2="50.00" y2="86.00" stroke="#C8A24A" strokeWidth="6" strokeLinecap="round" />
      <line x1="20.00" y1="50.00" x2="14.00" y2="50.00" stroke="#C8A24A" strokeWidth="6" strokeLinecap="round" />
      <path transform="translate(50 50)" d="M-1.64,0.82 Q-17.68,-1.42 -26.24,-15.17 Q-15.11,-5.37 -1.64,0.82Z M-1.64,1.84 Q-15.92,3.41 -25.42,-7.38 Q-14.40,-0.53 -1.64,1.84Z M-1.64,2.87 Q-13.08,7.53 -22.55,-0.41 Q-12.50,3.84 -1.64,2.87Z M-1.64,3.89 Q-8.78,11.09 -17.63,6.15 Q-9.23,7.88 -1.64,3.89Z" fill="#C8A24A" />
      <g transform="translate(50 50) rotate(8)">
      <line x1="0" y1="0" x2="0" y2="-24.52" stroke="#C8A24A" strokeWidth="5.2" strokeLinecap="round" />
      <polygon points="0.00,-31.85 2.18,-25.93 0.85,-23.95 -0.85,-23.95 -2.18,-25.93" fill="#C8A24A" />
      </g>
      <circle cx="50" cy="50" r="6.2" fill="#C8A24A" />
    </svg>
  );
}
