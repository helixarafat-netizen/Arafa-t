import { Heart } from 'lucide-react';

interface FloatingHeartsOverlayProps {
  active?: boolean;
  density?: 'subtle' | 'rich';
}

const HEART_POSITIONS = [
  { left: '12%', delay: '0s', duration: '3.2s', size: 12 },
  { left: '28%', delay: '0.9s', duration: '3.8s', size: 15 },
  { left: '52%', delay: '1.6s', duration: '3.1s', size: 11 },
  { left: '74%', delay: '0.4s', duration: '3.6s', size: 14 },
  { left: '88%', delay: '1.9s', duration: '3.4s', size: 12 },
];

export function FloatingHeartsOverlay({
  active = true,
  density = 'subtle',
}: FloatingHeartsOverlayProps) {
  if (!active) return null;
  const items = density === 'rich' ? HEART_POSITIONS : HEART_POSITIONS.slice(0, 3);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden z-10"
    >
      {items.map((item, idx) => (
        <span
          key={idx}
          style={{
            left: item.left,
            bottom: '10%',
            animationDelay: item.delay,
            animationDuration: item.duration,
          }}
          className="animate-float-heart absolute text-[#e11d48]/70 drop-shadow-sm"
        >
          <Heart
            style={{ width: item.size, height: item.size }}
            className="fill-[#e11d48]/55 text-[#be123c]"
          />
        </span>
      ))}
    </div>
  );
}
