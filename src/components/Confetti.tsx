import { useEffect, useRef } from 'react';

const COLORS = ['#ff5d5d', '#ffb020', '#3ecf8e', '#4d8dff', '#b46cff', '#ff7ac6'];

/** 운동을 마쳤을 때 한 번 터지는 색종이. 움직임 줄이기 설정이면 그리지 않음 */
export function Confetti({ duration = 2600 }: { duration?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    // 화면 아래 양쪽에서 위로 쏘아 올림
    const parts = Array.from({ length: 140 }, (_, i) => {
      const left = i % 2 === 0;
      const angle = (left ? -60 : -120) + (Math.random() - 0.5) * 50;
      const speed = 9 + Math.random() * 9;
      return {
        x: left ? W * 0.05 : W * 0.95,
        y: H * 0.85,
        vx: Math.cos((angle * Math.PI) / 180) * speed,
        vy: Math.sin((angle * Math.PI) / 180) * speed,
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 8,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        color: COLORS[i % COLORS.length],
        delay: Math.random() * 250,
      };
    });

    const t0 = performance.now();
    let last = t0;
    let raf = 0;
    const tick = (t: number) => {
      // 프레임이 느린 기기에서도 같은 시간 안에 퍼지게 (너무 큰 간격만 자름)
      const dt = Math.min(100, t - last) / 16.7;
      last = t;
      const age = t - t0;
      ctx.clearRect(0, 0, W, H);
      const fade = age > duration - 600 ? Math.max(0, (duration - age) / 600) : 1;
      for (const p of parts) {
        if (age < p.delay) continue;
        p.vy += 0.32 * dt;
        p.vx *= 0.99;
        p.vy *= 0.99;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.rot * 2)); // 뒤집히며 펄럭이는 느낌
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (age < duration) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration]);

  return <canvas ref={ref} className="confetti" aria-hidden />;
}
