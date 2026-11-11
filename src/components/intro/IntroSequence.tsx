import React, { useState, useEffect, useRef } from 'react';
import { soundSynth } from '../../utils/soundAmbience';

interface IntroSequenceProps {
  onComplete: () => void;
  reducedMotion?: boolean;
}

// Brand letters: "Purvaphalguni"
const NAME_LETTERS = ['P', 'U', 'R', 'V', 'A', 'P', 'H', 'A', 'L', 'G', 'U', 'N', 'I'];
const SUBTITLE_TEXT = 'Medical astrology & Cartomancy';

export const IntroSequence: React.FC<IntroSequenceProps> = ({
  onComplete,
  reducedMotion = false
}) => {
  const [isOut, setIsOut] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const finished = useRef(false);
  const skipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    finished.current = false;
    const complete = () => {
      if (finished.current) return;
      finished.current = true;
      completeRef.current();
    };
    const skip = () => {
      if (skipTimer.current || finished.current) return;
      setIsOut(true);
      skipTimer.current = setTimeout(complete, reducedMotion ? 0 : 400);
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') skip();
    };
    if (!reducedMotion) soundSynth.playCelestialChime();
    const fade = setTimeout(() => setIsOut(true), reducedMotion ? 300 : 4595);
    const finish = setTimeout(complete, reducedMotion ? 400 : 6595);
    window.addEventListener('keydown', keydown);
    return () => {
      clearTimeout(fade);
      clearTimeout(finish);
      clearTimeout(skipTimer.current);
      skipTimer.current = undefined;
      window.removeEventListener('keydown', keydown);
    };
  }, [reducedMotion]);

  // Atmospheric Canvas: Starlight & Drifting Celestial Motes
  useEffect(() => {
    if (reducedMotion || isOut) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = Math.min(window.innerWidth, 1280));
    let height = (canvas.height = Math.min(window.innerHeight, 900));

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = Math.min(window.innerWidth, 1280);
      height = canvas.height = Math.min(window.innerHeight, 900);
    };
    window.addEventListener('resize', handleResize);

    // Generate stars with diverse depths, speeds and celestial hues
    const starCount = window.innerWidth < 600 ? 45 : 85;
    const stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: Math.random() * 1.4 + 0.4,
      alpha: Math.random() * 0.7 + 0.15,
      twinkleSpeed: 0.015 + Math.random() * 0.025,
      phase: Math.random() * Math.PI * 2,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.18,
      color: Math.random() > 0.4 ? 'rgba(233, 217, 176,' : 'rgba(170, 178, 214,'
    }));

    let time = 0;

    let lastFrame = 0;
    const render = (timestamp: number) => {
      animationFrameId = requestAnimationFrame(render);
      if (document.hidden || timestamp - lastFrame < 1000 / 30) return;
      const step = Math.min((timestamp - (lastFrame || timestamp)) / 16.667, 4);
      lastFrame = timestamp;
      time += 0.02 * step;
      ctx.clearRect(0, 0, width, height);

      // Render drifting stars
      stars.forEach((star) => {
        star.x += star.vx * step;
        star.y += star.vy * step;

        // Wrap around viewport boundaries
        if (star.x < 0) star.x = width;
        if (star.x > width) star.x = 0;
        if (star.y < 0) star.y = height;
        if (star.y > height) star.y = 0;

        const currentAlpha = star.alpha * (0.65 + 0.35 * Math.sin(time * star.twinkleSpeed * 10 + star.phase));
        ctx.fillStyle = `${star.color} ${currentAlpha})`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fill();
      });

    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
    };
  }, [reducedMotion, isOut]);

  return (
    <div
      id="intro"
      className={`${isOut ? 'out' : ''} ${reducedMotion ? 'reduced-motion' : ''}`}
      role="region"
      aria-label="Purvaphalguni Celestial Opening"
    >
      {/* Background Celestial Canvas */}
      <canvas ref={canvasRef} />

      {/* Title Container matching exact user markup: .title, #name, #sub */}
      <div className="title">
        <div id="name" aria-label="Purvaphalguni">
          {NAME_LETTERS.map((char, index) => (
            <span
              key={`${char}-${index}`}
              style={{ animationDelay: `${180 + index * 155}ms` }}
            >
              {char}
            </span>
          ))}
        </div>

        <div id="sub">
          {SUBTITLE_TEXT}
        </div>
      </div>
    </div>
  );
};
