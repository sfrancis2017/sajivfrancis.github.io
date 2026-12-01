// Listen on the writing pages (personal-chat plan 14): the post player.
// Ported from the docs site's narration-player.js. Asks the chat worker for
// this post's clips (site=writing: public, read-only); if any are ready it
// shows "Listen", a section list with ▶ per clip, Play all, a transcript
// toggle, ▶ beside the table-of-contents entries, and the "Copy listen link"
// share button. The playing section's heading is highlighted and scrolled to.
// No clips (or the worker unreachable) → nothing is shown; the page is unchanged.
//
// The post is read word for word; a long section is several audio parts,
// played back to back as one clip.
//
// `#listen` (S5): opens the player, scrolls to it and focuses Play all once the
// clips have loaded. It never autoplays. `#listen` always means the player: a
// heading that slugs to "listen" would lose that anchor (the build warns).
//
// Events for the reader avatar (S6): narration:play | narration:pause |
// narration:end on document, detail { audio, clip }.

const WORKER = 'https://chat-worker.sfrancis2017.workers.dev';
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

export function initNarration() {
  const mount = document.getElementById('narration-player');
  const btn = document.getElementById('listen-btn');
  if (!mount || !btn || mount.dataset.ready) return;
  mount.dataset.ready = '1';
  const slug = mount.dataset.slug || '';
  // `?narration_api=` lets a local page talk to a local worker (tests).
  const base = (new URLSearchParams(location.search).get('narration_api') || WORKER).replace(/\/$/, '');
  const q = (extra) => `site=writing&slug=${encodeURIComponent(slug)}${extra || ''}`;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let clips = []; let current = -1; let part = 0; let playAll = false; let showTranscript = false;
  const audio = document.createElement('audio');
  audio.preload = 'none';
  audio.crossOrigin = 'anonymous'; // the worker sends CORS for the site; lip-sync (S6) needs CORS-clean media
  const emit = (name) => document.dispatchEvent(new CustomEvent(`narration:${name}`, { detail: { audio, clip: clips[current] || null } }));
  const isPlaying = () => !audio.paused && !audio.ended;

  fetch(`${base}/__narration/manifest?${q()}`, { credentials: 'omit' })
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => {
      if (!m || !Array.isArray(m.clips)) return;
      clips = m.clips.filter((c) => c.status === 'ready');
      if (!clips.length) return;
      btn.hidden = false;
      document.querySelectorAll('[data-listen-only]').forEach((n) => { n.hidden = false; });
      render(); decorateToc();
      openFromHash();
      window.addEventListener('hashchange', openFromHash);
    })
    .catch(() => {});

  function render() {
    const total = clips.reduce((n, c) => n + (c.seconds || 0), 0);
    mount.innerHTML = '';
    const head = el('div', 'narration-head');
    head.append(
      el('span', 'narration-title', `Listen · ${clips.length} ${clips.length === 1 ? 'part' : 'parts'} · ${fmt(total)}`),
      button('narration-all', 'Play all', () => { playAll = true; play(0); }),
      button('narration-transcript-toggle', 'Transcript', (e) => { showTranscript = !showTranscript; e.currentTarget.setAttribute('aria-pressed', String(showTranscript)); update(); }),
      button('narration-close', 'Close', () => close()),
    );
    head.querySelector('.narration-transcript-toggle').setAttribute('aria-pressed', 'false');
    head.querySelector('.narration-close').setAttribute('aria-label', 'Stop and close the player');
    const list = el('ol', 'narration-list');
    clips.forEach((c, i) => {
      const li = el('li', `narration-clip level-${c.level}`); li.dataset.id = c.id;
      const playBtn = button('narration-play', '▶', () => { playAll = false; if (current === i && isPlaying()) audio.pause(); else if (current === i && audio.src) audio.play().catch(onPlayError); else play(i); });
      playBtn.setAttribute('aria-label', `Play: ${c.title}`);
      li.append(playBtn, el('span', 'narration-clip-title', c.title), el('span', 'narration-clip-time', fmt(c.seconds || 0)));
      list.append(li);
    });
    const transcript = el('p', 'narration-transcript'); transcript.hidden = true;
    const status = el('p', 'narration-status', 'Pick a part, or play all.');
    status.setAttribute('aria-live', 'polite');
    mount.append(head, list, transcript, status, audio);
    mount._els = { list, transcript, status, all: head.querySelector('.narration-all') };
    update();
  }

  const srcFor = (c, p) => `${base}/__narration/audio?${q(`&id=${encodeURIComponent(c.id)}&part=${p}&h=${encodeURIComponent(c.hash || '')}`)}`;
  function onPlayError(e) { if (e && e.name === 'AbortError') return; /* superseded by a newer play() */ if (mount._els) mount._els.status.textContent = `Could not play: ${e.message}`; }

  function play(i, p = 0) {
    if (i < 0 || i >= clips.length) { playAll = false; update(); return; }
    const c = clips[i];
    if (current !== i || part !== p || !audio.src) audio.src = srcFor(c, p);
    const changedClip = current !== i;
    current = i; part = p;
    audio.play().catch(onPlayError);
    if (changedClip || p === 0) focusHeading(c.id);
    update();
  }
  audio.addEventListener('ended', () => {
    const c = clips[current];
    if (c && part + 1 < (c.parts || 1)) { play(current, part + 1); return; }   // next part of the same clip
    if (playAll && current + 1 < clips.length) { play(current + 1); return; }
    playAll = false; update(); emit('end');
  });
  audio.addEventListener('pause', () => { update(); if (!audio.ended) emit('pause'); });
  audio.addEventListener('play', () => { update(); emit('play'); });

  function update() {
    if (!mount._els) return;
    const { list, transcript, status } = mount._els;
    [...list.children].forEach((li, i) => {
      li.classList.toggle('current', i === current);
      const b = li.querySelector('.narration-play');
      const on = i === current && isPlaying();
      b.textContent = on ? '❚❚' : '▶';
      b.setAttribute('aria-label', `${on ? 'Pause' : 'Play'}: ${clips[i].title}`);
    });
    document.querySelectorAll('.toc-play').forEach((b) => { b.classList.toggle('current', b.dataset.id === clips[current]?.id && isPlaying()); });
    const c = clips[current];
    transcript.hidden = !(showTranscript && c); transcript.textContent = c ? c.script : '';
    status.textContent = c ? `${isPlaying() ? 'Playing' : audio.ended ? 'Finished' : 'Paused'}: ${c.title}${playAll ? ' · playing all' : ''}` : 'Pick a part, or play all.';
  }

  function focusHeading(id) {
    document.querySelectorAll('.narration-current').forEach((h) => h.classList.remove('narration-current'));
    if (id === 'intro') return;
    const h = document.getElementById(id); if (!h || !/^H[23]$/.test(h.tagName)) return;
    h.classList.add('narration-current');
    try { h.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' }); } catch { h.scrollIntoView(); }
  }

  // Table of contents (wide screens): a ▶ beside every entry that has a clip.
  function decorateToc() {
    const byId = new Map(clips.map((c, i) => [c.id, i]));
    document.querySelectorAll('a[data-toc-link]').forEach((a) => {
      const id = a.dataset.tocLink; const i = byId.get(id);
      if (i == null || a.parentElement.querySelector('.toc-play')) return;
      const b = button('toc-play', '▶', (e) => { e.preventDefault(); playAll = false; open(false); play(i); });
      b.dataset.id = id; b.setAttribute('aria-label', `Listen to: ${clips[i].title}`); b.title = `Listen (${fmt(clips[i].seconds || 0)})`;
      a.parentElement.classList.add('has-toc-play');
      a.after(b);
    });
  }

  function open(focusAll) {
    mount.hidden = false; btn.setAttribute('aria-expanded', 'true');
    if (focusAll) {
      try { mount.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' }); } catch { mount.scrollIntoView(); }
      mount._els?.all?.focus({ preventScroll: true });
    }
  }
  function close() {
    const wasActive = current >= 0 && (isPlaying() || !audio.paused || audio.currentTime > 0);
    audio.pause(); playAll = false;
    mount.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus();
    document.querySelectorAll('.narration-current').forEach((h) => h.classList.remove('narration-current'));
    if (wasActive) emit('end'); // stop: the reader leaves
    update();
  }
  function openFromHash() { if (location.hash === '#listen') open(true); }

  btn.addEventListener('click', () => { if (mount.hidden) open(false); else close(); });
  mount.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  window.__narration = { get clips() { return clips; }, get current() { return current; }, get part() { return part; }, get playing() { return isPlaying(); }, play, audio };

  function el(tag, cls, text) { const n = document.createElement(tag); n.className = cls; if (text != null) n.textContent = text; return n; }
  function button(cls, text, onClick) { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; }
}
