/* DOM overlay: health, timer, rounds, meters, announcements and touch controls.
   Every class starts with f3d- so nothing leaks into the rest of the site. */
const CSS = `
.f3d-gl{position:absolute;inset:0;width:100%;height:100%;display:block}
#view .f3d-gl~#cv{z-index:1}
.f3d-hud{position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden;font-family:Inter,system-ui,sans-serif;color:#f4f0e6}
.f3d-top{display:grid;grid-template-columns:1fr auto 1fr;gap:10px;align-items:start;padding:10px 12px;max-width:1200px;margin:0 auto}
.f3d-side{display:flex;gap:9px;min-width:0}.f3d-side.r{flex-direction:row-reverse;text-align:right}
.f3d-face{width:58px;height:58px;flex:none;border:2px solid #b89a62;border-radius:6px;background:#14161c;box-shadow:0 0 14px #0009,inset 0 0 0 1px #000}
.f3d-face canvas{width:100%;height:100%;display:block;border-radius:4px}.f3d-side.r canvas{transform:scaleX(-1)}
.f3d-col{flex:1;min-width:0}
.f3d-name{font:600 1.05rem/1.2 "Cormorant Garamond",Georgia,serif;letter-spacing:.14em;text-shadow:0 2px 6px #000;white-space:nowrap;overflow:hidden}
.f3d-bar{position:relative;height:18px;margin-top:3px;background:linear-gradient(#0b0c10,#22252e);border:1px solid #8d8f9a;border-radius:3px;transform:skewX(-14deg);overflow:hidden;box-shadow:0 0 12px #000a}
.f3d-side.r .f3d-bar{transform:skewX(14deg)}
.f3d-bar i,.f3d-bar b{position:absolute;inset:0;transform-origin:left}.f3d-side.r .f3d-bar i,.f3d-side.r .f3d-bar b{transform-origin:right}
.f3d-bar b{background:#f2f0ea}.f3d-bar i{background:linear-gradient(#ffe7a3,#e5a92f 45%,#a8650f)}
.f3d-bar.low i{background:linear-gradient(#ff9a7a,#d63a24 45%,#7a160c)}
.f3d-bar.en{height:8px;width:72%;margin-top:5px}.f3d-side.r .f3d-bar.en{margin-left:auto}
.f3d-bar.en i{background:var(--c);box-shadow:0 0 8px var(--c)}
.f3d-bar.full{border-color:#fff;box-shadow:0 0 12px var(--c);animation:f3d-pulse .7s infinite alternate}
.f3d-pips{display:flex;gap:5px;margin-top:5px;font-size:.62rem;align-items:center;letter-spacing:.06em;white-space:nowrap}.f3d-side.r .f3d-pips{justify-content:flex-end}
.f3d-pips u{width:11px;height:11px;border:1px solid #d9bd80;transform:rotate(45deg);margin:0 2px}.f3d-pips u.on{background:#ffd070;box-shadow:0 0 8px #ffb030}
.f3d-mid{text-align:center}
.f3d-clock{font:800 2rem/1.1 "Playfair Display",Georgia,serif;width:66px;padding:5px 0;background:linear-gradient(#2a2d37,#0d0e13);border:2px solid #b89a62;border-radius:8px 8px 30px 30px;box-shadow:0 0 18px #000b}
.f3d-tools{display:flex;gap:4px;justify-content:center;margin-top:5px}
.f3d-tools button{pointer-events:auto;width:31px;height:31px;border-radius:5px;border:1px solid #8d8f9a88;background:#101218cc;font-size:.72rem;cursor:pointer}
.f3d-combo,.f3d-note{position:absolute;top:118px;font:italic 800 2rem/1 "Playfair Display",Georgia,serif;color:#ffd978;text-shadow:0 3px 0 #000,0 0 18px #ff7a1a99;opacity:0;transition:opacity .15s}
.f3d-combo small,.f3d-note{font:700 .8rem Inter,sans-serif;letter-spacing:.14em}.f3d-note{top:158px;color:#fff}
.f3d-s0{left:16px}.f3d-s1{right:16px}
.f3d-banner{position:absolute;left:0;right:0;top:34%;text-align:center;font:800 clamp(2.4rem,9vw,5.6rem)/1 "Playfair Display",Georgia,serif;letter-spacing:.06em;text-shadow:0 4px 0 #000,0 0 34px #ff7a1aaa}
.f3d-banner span{display:inline-block;text-shadow:none;background:linear-gradient(#fff,#f3d38c 55%,#a87428);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 4px 2px #000c);animation:f3d-slam .35s cubic-bezier(.2,1.5,.4,1) both}
.f3d-card{position:absolute;bottom:24%;padding:10px 26px;background:linear-gradient(90deg,#0a0b10f2,#0a0b1000);border-left:4px solid var(--c);animation:f3d-slide .4s both}
.f3d-card strong{display:block;font:800 2.6rem/1 "Playfair Display",Georgia,serif;letter-spacing:.12em}.f3d-card span{color:#d9bd80;font-size:.85rem;letter-spacing:.08em}
.f3d-card.r{right:0;text-align:right;border-left:0;border-right:4px solid var(--c);background:linear-gradient(270deg,#0a0b10f2,#0a0b1000)}
.f3d-help{position:absolute;bottom:8px;left:0;right:0;text-align:center;font-size:.72rem;color:#e6dcc4;text-shadow:0 1px 3px #000;padding:0 8px}
.f3d-load{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:radial-gradient(#242634,#08090d);text-align:center;padding:24px}
.f3d-load div{width:min(260px,70%);height:6px;background:#ffffff1a;border-radius:3px;overflow:hidden}.f3d-load i{display:block;height:100%;width:100%;background:#d9bd80;transform-origin:left;transform:scaleX(0)}
.f3d-touch{position:relative;z-index:3;display:flex;justify-content:space-between;align-items:flex-end;gap:8px;padding:8px 10px;user-select:none;-webkit-user-select:none;touch-action:none}
.f3d-stick{width:128px;height:128px;flex:none;border-radius:50%;border:2px solid #d9bd8088;background:radial-gradient(#1a1c2699,#0a0b10bb);position:relative;touch-action:none}
.f3d-stick i{position:absolute;left:36px;top:36px;width:52px;height:52px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#f4f0e6,#8d8f9a);pointer-events:none}
.f3d-pad{display:grid;grid-template-columns:repeat(3,56px);gap:6px}
.f3d-pad button{height:52px;border-radius:50%;width:52px;justify-self:center;border:2px solid #d9bd8099;background:#101218b0;color:#f4f0e6;font:700 .68rem Inter,sans-serif;touch-action:none}
.f3d-pad button.on{background:#f4f0e6;color:#101218}.f3d-pad .s{border-color:#ff8a3c}.f3d-pad .u{border-color:#6fdcff}
.f3d-pad button.deny{border-color:#ff5d5d}
.overlay #ctr .f3d-touch{pointer-events:none}
.f3d-narrow .f3d-face{width:38px;height:38px}.f3d-narrow .f3d-top{gap:6px;padding:8px 6px}.f3d-narrow .f3d-name{font-size:.8rem}.f3d-narrow .f3d-clock{width:48px;font-size:1.4rem}.f3d-narrow .f3d-tools button{width:23px;height:26px}
.f3d-short .f3d-face{width:42px;height:42px}.f3d-short .f3d-clock{font-size:1.4rem;width:52px}.f3d-short .f3d-combo{top:84px}.f3d-short .f3d-note{top:120px}
@media(max-height:500px){.f3d-stick{width:108px;height:108px}.f3d-stick i{left:27px;top:27px}.f3d-pad{grid-template-columns:repeat(3,50px);gap:4px}.f3d-pad button{width:46px;height:44px}}
@media(max-width:360px){.f3d-pad{grid-template-columns:repeat(3,48px);gap:4px}.f3d-pad button{width:46px;height:46px}.f3d-stick{width:112px;height:112px}.f3d-stick i{left:29px;top:29px}}
@keyframes f3d-pulse{to{filter:brightness(1.7)}}
@keyframes f3d-slam{from{opacity:0;transform:scale(2.2)}}
@keyframes f3d-slide{from{opacity:0;transform:translateX(-40px)}}
@media(orientation:portrait){#stage.f3d-land{.f3d-stick{width:108px;height:108px}.f3d-stick i{left:27px;top:27px}.f3d-pad{grid-template-columns:repeat(3,50px);gap:4px}.f3d-pad button{width:46px;height:44px}}}
/* phones: the top bar already has pause and sound (restart is in the pause menu), so free the view */
@media(pointer:coarse) and (max-height:500px),(pointer:coarse) and (max-width:500px){.f3d-tools{display:none}.f3d-pad button.s{font-size:.54rem;padding:0}#stage.f3d-land .bar{padding-block:2px}#stage.f3d-land .bar button{min-height:38px}}
@media(prefers-reduced-motion:reduce){.f3d-hud *{animation:none!important}}
`;

const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

export function createHud(env, io) {
  if (!document.getElementById('f3d-css')) { const s = el('style'); s.id = 'f3d-css'; s.textContent = CSS; document.head.append(s); }
  const root = el('div', 'f3d-hud'), load = el('div', 'f3d-load'), fill = el('i'), track = el('div'), label = el('p', '', 'Loading fighters and arena…');
  track.append(fill); load.append(label, track); root.append(load); env.view.append(root);
  let sides = [], clockEl, banner, card, bannerText = '', introFighter = null, shownClock = '';
  const combos = [], notes = [], noteT = [0, 0], callT = [0, 0];

  /* touch controller */
  const bar = el('div', 'f3d-touch'), stick = el('div', 'f3d-stick'), knob = el('i'), pad = el('div', 'f3d-pad');
  stick.append(knob); stick.setAttribute('aria-label', 'Movement stick');
  let sid = null, wasUp = false;
  const move = e => {
    const r = stick.getBoundingClientRect(), sx = e.clientX - r.left - r.width / 2, sy = e.clientY - r.top - r.height / 2, turned = stick.closest('.f3d-land') && matchMedia('(orientation: portrait)').matches, dx = turned ? sy : sx, dy = turned ? -sx : sy, m = Math.min(1, 44 / (Math.hypot(dx, dy) || 1));
    knob.style.transform = `translate(${dx * m}px,${dy * m}px)`;
    io.touch.x = Math.abs(dx) > 16 ? Math.sign(dx) : 0; io.touch.down = dy > 28; io.touch.run = Math.abs(dx) > 58;
    const up = dy < -34; if (up && !wasUp) io.press('jump'); wasUp = up;
  };
  const drop = () => { sid = null; wasUp = false; knob.style.transform = ''; Object.assign(io.touch, { x: 0, down: false, run: false }); };
  stick.addEventListener('pointerdown', e => { e.preventDefault(); sid = e.pointerId; try { stick.setPointerCapture(sid); } catch {} move(e); });
  stick.addEventListener('pointermove', e => { if (e.pointerId === sid) move(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(t, e => { if (e.pointerId === sid) drop(); });
  const buttons = {};
  for (const [k, text, cls, name] of [['lp', 'LP', '', 'Light punch'], ['hp', 'HP', '', 'Heavy punch'], ['sp', 'SPECIAL', 's', 'Special attack'], ['lk', 'LK', '', 'Light kick'], ['hk', 'HK', '', 'Heavy kick'], ['ult', 'ULT', 'u', 'Ultimate attack'], ['block', 'BLOCK', '', 'Block'], ['dodge', 'DODGE', '', 'Dodge'], ['jump', 'JUMP', '', 'Jump']]) {
    const b = el('button', cls, text); b.type = 'button'; b.setAttribute('aria-label', name); buttons[k] = b;
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} b.classList.add('on'); if (k === 'block') io.touch.block = true; else io.press(k); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { b.classList.remove('on'); if (k === 'block') io.touch.block = false; });
    pad.append(b);
  }
  bar.append(stick, pad);
  let touchShown = false;
  const showTouch = () => { if (!touchShown) { touchShown = true; env.controls(bar); } };
  if (env.touch()) showTouch();
  addEventListener('touchstart', showTouch, { passive: true });

  function side(f, face, i, rounds) {
    const s = el('div', 'f3d-side' + (i ? ' r' : '')), pic = el('div', 'f3d-face'), col = el('div', 'f3d-col');
    s.style.setProperty('--c', f.info.color); pic.append(face);
    const hp = el('div', 'f3d-bar'), lag = el('b'), now = el('i'), en = el('div', 'f3d-bar en'), eg = el('i'), pips = el('div', 'f3d-pips');
    hp.setAttribute('role', 'meter'); hp.setAttribute('aria-label', f.info.name + ' health');
    hp.append(lag, now); en.append(eg);
    const marks = Array.from({ length: rounds }, () => el('u')), tag = el('span', '', i ? 'CPU' : 'YOU');
    pips.append(tag, ...marks);
    col.append(el('div', 'f3d-name', f.info.name), hp, en, pips); s.append(pic, col);
    return { node: s, hp, lag, now, en, eg, marks, lagV: 1 };
  }

  return {
    loading(p) { fill.style.transform = `scaleX(${p})`; },
    error(msg) { label.textContent = msg; track.remove(); },
    ready(fighters, faces, rounds) {
      load.remove();
      const top = el('div', 'f3d-top'), mid = el('div', 'f3d-mid'), tools = el('div', 'f3d-tools');
      sides = fighters.map((f, i) => side(f, faces[i], i, rounds));
      clockEl = el('div', 'f3d-clock', '60');
      for (const [text, name, fn] of [['❚❚', 'Pause', io.pause], ['↻', 'Restart match', io.restart], ['🔊', 'Sound', () => { const on = env.toggleSound(); tools.lastChild.textContent = on ? '🔊' : '🔇'; }]]) {
        const b = el('button', '', text); b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.onclick = () => { b.blur(); fn(); }; tools.append(b);
      }
      tools.lastChild.textContent = env.soundOn() ? '🔊' : '🔇';
      mid.append(clockEl, tools); top.append(sides[0].node, mid, sides[1].node);
      banner = el('div', 'f3d-banner'); banner.setAttribute('aria-live', 'polite');
      for (let i = 0; i < 2; i++) { combos[i] = el('div', 'f3d-combo f3d-s' + i); notes[i] = el('div', 'f3d-note f3d-s' + i); }
      root.append(top, banner, ...combos, ...notes);
      if (!env.touch()) { const help = el('div', 'f3d-help', 'A D move · W jump · S crouch · J K punch · U I kick · L block · Space dodge · O special · S+O second special · H ultimate (full bar)'); root.append(help); setTimeout(() => help.remove(), 12000); }
    },
    layout(w, h) { root.classList.toggle('f3d-narrow', w < 560); root.classList.toggle('f3d-short', h < 420); },
    intro(f, i) {
      if (f === introFighter) return; introFighter = f; card?.remove(); card = null;
      if (!f) return;
      card = el('div', 'f3d-card' + (i ? ' r' : '')); card.style.setProperty('--c', f.info.color);
      card.append(el('strong', '', f.info.name), el('span', '', `${f.info.title} · ${f.info.moves.ult.name}`)); root.append(card);
    },
    banner(text) { if (!banner || text === bannerText) return; bannerText = text; banner.replaceChildren(); if (text) banner.append(el('span', '', text)); },
    note(i, text) { notes[i].textContent = text; noteT[i] = 1; },
    callout(i, text) { notes[i].textContent = text.toUpperCase(); noteT[i] = 1.3; },
    deny() { for (const k of ['sp', 'ult']) { buttons[k].classList.add('deny'); setTimeout(() => buttons[k].classList.remove('deny'), 250); } },
    update(match, clock, dt) {
      const c = String(Math.ceil(clock)); if (c !== shownClock) clockEl.textContent = shownClock = c;
      match.f.forEach((f, i) => {
        const s = sides[i], v = Math.max(0, f.hp / f.info.hp);
        s.lagV = v > s.lagV ? v : Math.max(v, s.lagV - dt * .35);
        s.now.style.transform = `scaleX(${v})`; s.lag.style.transform = `scaleX(${s.lagV})`; s.eg.style.transform = `scaleX(${f.meter / 100})`;
        s.hp.classList.toggle('low', v < .25); s.en.classList.toggle('full', f.meter >= 100);
        s.marks.forEach((m, k) => m.classList.toggle('on', k < f.wins));
        const show = f.combo > 1 && f.comboT > 0;
        if (show) combos[i].innerHTML = `${f.combo}<small> HIT COMBO</small>`;
        combos[i].style.opacity = show ? 1 : 0;
        noteT[i] -= dt; notes[i].style.opacity = noteT[i] > 0 ? 1 : 0;
      });
    },
    release() { drop(); io.touch.block = false; },
    destroy() { removeEventListener('touchstart', showTouch); root.remove(); },
  };
}
