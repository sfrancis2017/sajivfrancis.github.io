// Reader avatar "Mason" on the writing pages (personal-chat plan 14 S6, the
// docs placement of plan 11 §9 adapted to this layout). Mason reads the post's
// clips: he appears when a clip starts and leaves after the last one (or when
// the player is closed); his lips follow the clip's audio; idle motion between
// sentences; he never moves across the page.
//
// Seat, always OUTSIDE the article flow (position: fixed → zero reflow):
//   - wide screens (the table of contents is shown, ≥ 1280px): the right-hand
//     column under "Contents", same column and width as the contents list;
//     when the contents list is too long to leave room under it, or the post
//     has none, the mirror column on the left margin (empty on this layout);
//   - narrower screens: a small corner card, translucent only while it sits
//     over the post's text (the avatar-presence rule).
// Nothing (three.js, the model) loads before the first clip plays. The lab
// modules and the model are same-origin (public/lab/avatar); `three` resolves
// through the import map BlogPost.astro puts in <head> (same as the stage).
// If WebGL or a module fails, the seat goes away and the audio keeps playing.
// prefers-reduced-motion: no head sway or talking motion (blinks and lips stay).

export function initReaderAvatar() {
  const seat = document.getElementById('reader-seat');
  if (!seat || seat.dataset.ready) return;
  seat.dataset.ready = '1';
  const canvasHolder = seat.querySelector('.reader-canvas');
  const label = seat.querySelector('.reader-label');
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let rig = null; let loading = null; let hideTimer = null; let failed = false;

  const WIDE = 1280; // Tailwind xl: where the contents list is shown
  const SEAT_H = 300; // px, canvas + label (see .reader-seat[data-where="side"])
  function place() {
    if (window.innerWidth >= WIDE) {
      const toc = document.querySelector('aside[aria-label="Table of contents"]');
      // (offsetParent is always null for a fixed element, so test the box itself)
      const tr = toc && toc.getClientRects().length && getComputedStyle(toc).display !== 'none' ? toc.getBoundingClientRect() : null;
      const article = document.querySelector('[data-annotate]')?.closest('article') || document.querySelector('article');
      const ar = article ? article.getBoundingClientRect() : { left: window.innerWidth / 2 - 384, right: window.innerWidth / 2 + 384 };
      const width = tr ? tr.width : 208;
      const below = tr ? tr.bottom + 20 : 128;
      // Right column: under the contents list when it fits in the window.
      if (below + SEAT_H <= window.innerHeight - 16 && (!tr || tr.left >= ar.right)) {
        seat.dataset.where = 'side'; seat.dataset.side = 'right';
        seat.style.top = `${Math.round(below)}px`; seat.style.left = `${Math.round(tr ? tr.left : ar.right + 32)}px`; seat.style.width = `${Math.round(width)}px`;
      } else {
        // Mirror column on the left margin, clear of the text.
        const left = Math.max(16, ar.left - 32 - width);
        seat.dataset.where = 'side'; seat.dataset.side = 'left';
        seat.style.top = '128px'; seat.style.left = `${Math.round(left)}px`; seat.style.width = `${Math.round(Math.min(width, ar.left - 32 - 16))}px`;
      }
    } else {
      seat.dataset.where = 'corner'; delete seat.dataset.side;
      seat.style.top = ''; seat.style.left = ''; seat.style.width = '';
    }
  }

  async function ensure(audioEl) {
    if (rig) return rig;
    if (loading) return loading;
    loading = (async () => {
      const probe = document.createElement('canvas');
      if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('no WebGL');
      seat.classList.add('loading'); if (label) label.textContent = 'Mason is getting ready…';
      const lib = '/lab/avatar/lib';
      const [{ loadAvatar }, { createStage }, { createIdle }, { createLipsync }, { createTalk }] = await Promise.all([
        import(/* @vite-ignore */ `${lib}/avatar-loader.js`), import(/* @vite-ignore */ `${lib}/avatar-stage.js`),
        import(/* @vite-ignore */ `${lib}/avatar-idle.js`), import(/* @vite-ignore */ `${lib}/avatar-lipsync.js`),
        import(/* @vite-ignore */ `${lib}/avatar-talk.js`),
      ]);
      const stage = createStage(canvasHolder, { transparent: true, controls: false, pixelRatioCap: 1.5 });
      const avatar = await loadAvatar('/lab/avatar/model.glb');
      stage.add(avatar.root); stage.frameHead(avatar, { distance: 0.72, lift: 0.005, lookDown: 0.02 });
      const idle = createIdle(avatar, reduced ? { headYawDeg: 0, headPitchDeg: 0, headRollDeg: 0, breathDeg: 0 } : {});
      const lips = createLipsync(avatar, { gain: 2.2 }); lips.attach(audioEl);
      // Glances toward the text: left from the right column, right from the left margin / corner.
      const textOnRight = seat.dataset.where === 'corner' || seat.dataset.side === 'left';
      const talk = createTalk(avatar, lips, { glanceDir: textOnRight ? 1 : -1, glancePitchDeg: seat.dataset.where === 'corner' ? 2 : -1.5, enabled: !reduced });
      stage.onTick((dt, t) => { idle.tick(dt, t); lips.tick(dt); talk.tick(dt, t); }); stage.start();
      seat.classList.remove('loading'); if (label) label.textContent = 'Mason';
      rig = { stage, avatar, idle, lips, talk };
      window.__readerAvatar = rig;
      return rig;
    })().catch((e) => {
      console.warn('reader avatar unavailable', e);
      failed = true; seat.classList.remove('loading', 'on'); seat.classList.add('failed'); seat.hidden = true; loading = null; return null;
    });
    return loading;
  }

  document.addEventListener('narration:play', (ev) => {
    if (failed) return;
    clearTimeout(hideTimer); place(); seat.hidden = false;
    requestAnimationFrame(() => seat.classList.add('on'));
    const audio = ev.detail && ev.detail.audio; if (audio) ensure(audio);
    setTimeout(overText, 50);
  });
  document.addEventListener('narration:end', () => {
    seat.classList.remove('on');
    hideTimer = setTimeout(() => { if (!seat.classList.contains('on')) seat.hidden = true; }, reduced ? 0 : 700);
  });
  window.addEventListener('resize', () => { if (!seat.hidden) place(); });

  // Corner seat: translucent only while it sits over the post's text.
  let raf = 0;
  function overText() {
    if (seat.hidden || seat.dataset.where !== 'corner') { seat.classList.remove('over-text'); return; }
    const r = seat.getBoundingClientRect(); const content = document.querySelector('[data-annotate]')?.closest('article') || document.querySelector('article');
    const pts = [[r.left + 6, r.top + 6], [r.right - 6, r.top + 6], [r.left + r.width / 2, r.top + r.height / 2], [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6]];
    const hit = content && pts.some(([x, y]) => document.elementsFromPoint(x, y).some((el) => !seat.contains(el) && content.contains(el) && el !== content && (el.textContent || '').trim().length > 0));
    seat.classList.toggle('over-text', !!hit);
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (seat.dataset.where === 'side' && !seat.hidden) place(); overText(); }); };
  window.addEventListener('scroll', schedule, { passive: true }); window.addEventListener('resize', schedule);
}
