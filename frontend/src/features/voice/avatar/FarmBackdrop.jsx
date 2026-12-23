// Soft farm scene behind a 3D model (sky, tree line, crop rows). Replace with your own picture by setting
// VITE_AVATAR_BACKGROUND_URL. Not used with the photo, which brings its own background.
export default function FarmBackdrop() {
  const url = import.meta.env.VITE_AVATAR_BACKGROUND_URL;
  if (url) return <img src={url} alt="" className="absolute inset-0 h-full w-full object-cover" draggable="false" />;
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fc3ee" /><stop offset="1" stopColor="#d9ecf7" /></linearGradient>
        <linearGradient id="field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7fb84a" /><stop offset="1" stopColor="#3f8a2a" /></linearGradient>
        <filter id="blur"><feGaussianBlur stdDeviation="2.2" /></filter>
      </defs>
      <rect width="400" height="300" fill="url(#sky)" />
      <g filter="url(#blur)" fill="#5f8f4a"><ellipse cx="40" cy="132" rx="55" ry="26" /><ellipse cx="130" cy="128" rx="60" ry="22" /><ellipse cx="240" cy="130" rx="70" ry="25" /><ellipse cx="350" cy="126" rx="65" ry="24" /></g>
      <rect y="136" width="400" height="164" fill="url(#field)" />
      <g stroke="#2f6e22" strokeOpacity="0.35" strokeWidth="1.4">
        {[-300, -200, -120, -50, 10, 70, 130, 190, 250, 320, 400, 480, 580, 700].map((x) => <line key={x} x1={200 + (x - 200) * 0.12} y1="136" x2={x} y2="300" />)}
      </g>
    </svg>
  );
}
