import React, { useEffect, useRef } from 'react';

const STEP = 60, SIZE = 19, REACH = 160;
/** How strongly a lock may shine on content, and the distance over which it recovers. */
const QUIET = .2, FADE = 48;

/** The logo's padlock in a 36 x 46 box: shackle, body, and two quote marks cut out of the body. */
const shackle = new Path2D('M8 18v-8a10 10 0 0 1 20 0v8');
const body = new Path2D('M7 17h22a7 7 0 0 1 7 7v11a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7V24a7 7 0 0 1 7-7z'
  + 'M9 25v7h4q0 3-3 4l1 3q6-1 6-6v-8z' + 'M20 25v7h4q0 3-3 4l1 3q6-1 6-6v-8z');

/** A wall of faint padlocks. Those near the pointer light up, and now and then one flares. Decoration only. */
export default function Backdrop() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current, g = canvas.getContext('2d');
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    let locks = [], frame = 0, timer = 0, flare = null, width = 0, height = 0;
    const pointer = { x: -999, y: -999, on: 0, target: 0 };

    const colour = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim().replaceAll(' ', ',');
    let brand, accent, dark, boxes = [];

    const measure = () => {
      const hero = document.querySelector('.hero')?.parentElement;
      boxes = [...document.querySelectorAll('header, .glass'), ...(hero ? [hero] : [])].map(e => e.getBoundingClientRect());
    };
    /** 1 in open space, QUIET on top of content, in between next to it. */
    function clear({ x, y }) {
      let gap = FADE;
      for (const b of boxes) gap = Math.min(gap, Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)));
      return QUIET + (1 - QUIET) * gap / FADE;
    }

    function lock(x, y, rgb, alpha, scale = 1, blur = 0) {
      const k = SIZE / 36 * scale;
      g.save();
      g.translate(x - 18 * k, y - 21 * k);
      g.scale(k, k);
      g.strokeStyle = g.fillStyle = `rgba(${rgb},${alpha})`;
      if (blur) { g.shadowColor = `rgb(${rgb})`; g.shadowBlur = blur; }
      g.lineWidth = 4.5;
      g.stroke(shackle);
      g.fill(body, 'evenodd');
      g.restore();
    }

    function draw(now = performance.now()) {
      frame = 0;
      g.clearRect(0, 0, width, height);
      measure();
      pointer.on += (pointer.target - pointer.on) * .12;
      if (Math.abs(pointer.target - pointer.on) < .01) pointer.on = pointer.target;
      for (const l of locks) {
        const quiet = clear(l), near = Math.max(0, 1 - Math.hypot(l.x - pointer.x, l.y - pointer.y) / REACH) * pointer.on * quiet;
        lock(l.x, l.y, near > .05 ? accent : brand, (dark ? .09 : .08) * (.5 + quiet / 2) + near * .7, 1 + near * .18, near > .35 ? 12 * near : 0);
      }
      if (flare) {
        const age = Math.max(0, now - flare.start) / 1800; // a frame can be stamped just before the flare began
        if (age >= 1) flare = null;
        else {
          const quiet = clear(flare), power = Math.sin(Math.PI * age) ** .7 * quiet;
          const halo = g.createRadialGradient(flare.x, flare.y, 0, flare.x, flare.y, 68);
          halo.addColorStop(0, `rgba(${accent},${.55 * power})`);
          halo.addColorStop(1, `rgba(${accent},0)`);
          g.fillStyle = halo;
          g.fillRect(flare.x - 68, flare.y - 68, 136, 136);
          lock(flare.x, flare.y, accent, power, 1 + .45 * power, 24 * power);
          if (dark) lock(flare.x, flare.y, '255,255,255', .9 * power, 1 + .45 * power, 10 * power);
        }
      }
      if (flare || pointer.on !== pointer.target) wake();
    }
    const wake = () => { frame ||= requestAnimationFrame(draw); };

    function layout() {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      width = innerWidth; height = innerHeight;
      canvas.width = width * ratio; canvas.height = height * ratio;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      locks = [];
      for (let row = 0, y = STEP / 2; y < height + STEP; row++, y += STEP)
        for (let x = row % 2 ? STEP : STEP / 2; x < width + STEP / 2; x += STEP) locks.push({ x, y });
      paint();
    }
    function paint() {
      brand = colour('--brand'); accent = colour('--accent'); dark = document.documentElement.classList.contains('dark');
      wake();
    }

    /** Picks a lock away from the content, so the flare is seen and hides nothing; falls back to any lock. */
    function ignite() {
      if (document.hidden || calm.matches || !locks.length) return;
      const inside = locks.filter(l => l.x > 0 && l.x < width && l.y > 0 && l.y < height);
      measure();
      const open = inside.filter(l => clear(l) === 1), from = open.length ? open : inside;
      const pick = from[Math.random() * from.length | 0];
      if (pick) { flare = { ...pick, start: performance.now() }; wake(); }
    }
    const schedule = () => { timer = setTimeout(() => { ignite(); schedule(); }, 2200 + Math.random() * 3200); };

    const move = e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.target = 1; wake(); };
    const leave = () => { pointer.target = 0; wake(); };
    const themes = new MutationObserver(paint);
    themes.observe(document.documentElement, { attributeFilter: ['class'] });
    addEventListener('resize', layout);
    addEventListener('scroll', wake, { passive: true });
    const resized = new ResizeObserver(wake);
    resized.observe(document.body);
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerup', e => e.pointerType === 'touch' && leave(), { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    layout(); schedule();
    return () => {
      clearTimeout(timer); cancelAnimationFrame(frame); themes.disconnect(); resized.disconnect();
      removeEventListener('scroll', wake);
      removeEventListener('resize', layout); removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, []);
  return <div className="backdrop" aria-hidden="true"><i className="aurora a1" /><i className="aurora a2" /><i className="aurora a3" /><canvas ref={ref} /></div>;
}
