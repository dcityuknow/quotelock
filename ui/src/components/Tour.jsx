import React, { useLayoutEffect, useState } from 'react';

/** Spotlight guide over the elements with ids s1 to s4. */
export default function Tour({ t, step, setStep }) {
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    if (step < 0) return setBox(null);
    const el = document.getElementById('s' + (step + 1));
    if (!el) return setStep(-1);   // before setup only the first step has something to point at
    el.scrollIntoView({ block: 'center' });
    const measure = () => setBox(el.getBoundingClientRect());
    measure(); addEventListener('resize', measure); addEventListener('scroll', measure, true);
    const esc = e => e.key === 'Escape' && setStep(-1); addEventListener('keydown', esc);
    return () => { removeEventListener('resize', measure); removeEventListener('scroll', measure, true); removeEventListener('keydown', esc); };
  }, [step]);
  if (step < 0 || !box) return null;
  const below = box.bottom + 180 < innerHeight;
  return <><div className="pointer-events-none fixed z-40 rounded-2xl shadow-[0_0_0_9999px_rgb(2_6_18/.72)] ring-2 ring-accent" style={{ left: box.left - 6, top: box.top - 6, width: box.width + 12, height: box.height + 12 }} />
    <div role="dialog" className="glass fixed z-50 w-80 !bg-card p-5" style={{ left: Math.max(12, Math.min(box.left, innerWidth - 332)), top: below ? box.bottom + 16 : Math.max(12, box.top - 172) }}>
      <p className="text-sm">{t('g' + (step + 1))}</p><div className="mt-4 flex items-center gap-2"><span className="mr-auto text-xs text-mute">{step + 1}/4</span>
        <button className="btn" onClick={() => setStep(-1)}>{t('skip')}</button><button className="btn primary" onClick={() => setStep(step === 3 ? -1 : step + 1)}>{t(step === 3 ? 'done' : 'next')}</button></div></div></>;
}
