/* -------------------------------------------------------------------------- */
/* Nexus Assistent — the portal's assistant, made portable                      */
/*                                                                              */
/* Lifted from story-entry.html, where it lives as inline markup, CSS and        */
/* script. Packaged here so the debate room uses the same assistant the rest of  */
/* the journey does, rather than its own tooltip: same orb, same blink, same     */
/* dialog, same /api/nexus/chat endpoint.                                        */
/*                                                                              */
/* It builds its own DOM, so a page only has to load the script. Two additions   */
/* the original does not need:                                                   */
/*                                                                              */
/*   · a context provider, so the room can tell the assistant what is on screen  */
/*     — the topic, the round, what has just been said                           */
/*   · NexusAssistant.say(), so the room's own prompts surface through the       */
/*     assistant instead of a separate tooltip                                   */
/*                                                                              */
/* Opened from disk with no server behind it, the chat falls back to a local     */
/* reply rather than showing a connection error.                                 */
/* -------------------------------------------------------------------------- */

(function () {
  if (window.NexusAssistant) return;

  const CSS = `
  .nxa-orb-wrap {
    position: fixed; bottom: 26px; right: 26px; z-index: 60;
    width: 68px; height: 68px; cursor: pointer; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    animation: nxaBounce 2.6s cubic-bezier(0.36, 0.07, 0.19, 0.97) infinite;
  }
  .nxa-canvas { position: absolute; inset: 0; border-radius: 50%; width: 100%; height: 100%; }
  .nxa-eyes { position: relative; z-index: 2; display: flex; gap: 12px; align-items: center; margin-top: -10px; }
  .nxa-eye {
    width: 8px; height: 8px; border-radius: 50%;
    background: radial-gradient(circle at 35% 35%, #b0e8ff, #00C8FF 60%, #0090cc);
    box-shadow: 0 0 8px 3px rgba(0, 200, 255, 0.7);
    transform-origin: center center; transition: transform 0.06s ease;
  }
  .nxa-pulse {
    position: absolute; inset: -4px; border-radius: 50%; z-index: 0;
    border: 1.5px solid rgba(123, 92, 229, 0.35);
    animation: nxaPulse 2.4s ease-in-out infinite;
  }
  @keyframes nxaBounce {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-7px); }
  }
  @keyframes nxaPulse {
    0%, 100% { transform: scale(1); opacity: 0.6; }
    50% { transform: scale(1.16); opacity: 0; }
  }

  /* A word from the assistant, unprompted — the room's own guidance, spoken
     by the same character rather than by a separate tooltip. */
  .nxa-bubble {
    position: fixed; bottom: 104px; right: 26px; z-index: 60;
    max-width: 290px; padding: 13px 15px; border-radius: 14px 14px 4px 14px;
    background: rgba(20, 24, 44, 0.82);
    border: 1px solid rgba(255, 255, 255, 0.16);
    backdrop-filter: blur(16px) saturate(140%);
    -webkit-backdrop-filter: blur(16px) saturate(140%);
    color: rgba(255, 255, 255, 0.9); font-size: 13px; line-height: 1.5;
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.5);
    opacity: 0; transform: translateY(6px); pointer-events: none;
    transition: opacity 0.35s ease, transform 0.35s cubic-bezier(.22,.9,.3,1);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  }
  .nxa-bubble.show { opacity: 1; transform: translateY(0); pointer-events: auto; }
  /* A question is wider, brighter and rimmed in the round's colour, so it
     reads as something to answer rather than something to notice. */
  .nxa-bubble.asking {
    max-width: 340px; padding: 16px 18px 15px;
    background: rgba(11, 14, 26, 0.9);
    border-color: var(--ask-accent, #ff9db8);
    box-shadow: 0 22px 60px rgba(0, 0, 0, 0.6);
  }
  .nxa-bubble.nudged { transform: translateY(-6px) scale(1.015); }
  .nxa-bubble .ask-title {
    display: block; margin-top: 2px; font-size: 19px; font-weight: 600; color: #fff;
  }
  .nxa-bubble .ask-detail {
    display: block; margin-top: 5px; font-size: 13px; line-height: 1.5;
    color: rgba(255, 255, 255, 0.62);
  }
  .nxa-bubble .ask-note {
    display: block; margin-top: 9px; font-size: 11.5px;
    color: var(--ask-accent, #ffd166);
  }
  .nxa-bubble .ask-btn {
    margin-top: 13px; width: 100%; padding: 11px 16px;
    border: none; border-radius: 11px; cursor: pointer;
    background: var(--ask-accent, #ff9db8); color: #080c16;
    font-family: inherit; font-size: 12.5px; font-weight: 700; letter-spacing: 0.05em;
    transition: filter 0.2s ease, transform 0.2s ease;
  }
  .nxa-bubble .ask-btn:hover { filter: brightness(1.09); transform: translateY(-1px); }
  .nxa-bubble .ask-btn:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
  .nxa-bubble .tag {
    display: block; margin-bottom: 5px;
    font-size: 9px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase;
    color: #7b5ce5;
  }

  .nxa-dialog {
    position: fixed; bottom: 104px; right: 26px; z-index: 61;
    width: 340px; max-width: calc(100vw - 40px);
    border-radius: 18px; overflow: hidden;
    background: rgba(14, 17, 32, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.14);
    backdrop-filter: blur(22px) saturate(150%);
    -webkit-backdrop-filter: blur(22px) saturate(150%);
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.6);
    opacity: 0; transform: translateY(10px) scale(0.98); pointer-events: none;
    transition: opacity 0.3s ease, transform 0.3s cubic-bezier(.22,.9,.3,1);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
    color: #fff;
  }
  .nxa-dialog.open { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; }
  .nxa-dialog-header {
    display: flex; align-items: center; gap: 8px;
    padding: 13px 14px; border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  }
  .nxa-dialog-title { font-size: 10px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: rgba(255,255,255,0.55); }
  .nxa-ai-badge {
    font-size: 9px; font-weight: 700; letter-spacing: 0.1em; padding: 3px 8px; border-radius: 999px;
    background: rgba(123, 92, 229, 0.22); color: #c4b5fd; border: 1px solid rgba(123, 92, 229, 0.4);
  }
  .nxa-close {
    margin-left: auto; background: none; border: none; cursor: pointer;
    color: rgba(255, 255, 255, 0.5); font-size: 15px; line-height: 1; padding: 2px 4px;
  }
  .nxa-close:hover { color: #fff; }
  .nxa-dialog-body { padding: 14px; }
  .nxa-chat-history { max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 9px; }
  .nxa-chat-ai, .nxa-chat-user {
    font-size: 13px; line-height: 1.5; padding: 9px 12px; border-radius: 12px; max-width: 88%;
  }
  .nxa-chat-ai { background: rgba(255, 255, 255, 0.07); color: rgba(255,255,255,0.88); align-self: flex-start; border-bottom-left-radius: 4px; }
  .nxa-chat-user { background: rgba(123, 92, 229, 0.3); color: #fff; align-self: flex-end; border-bottom-right-radius: 4px; }
  .nxa-typing { font-size: 12px; color: rgba(255,255,255,0.45); font-style: italic; padding: 4px 2px; }
  .nxa-suggest-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 11px; }
  .nxa-chip {
    font-size: 11.5px; padding: 6px 11px; border-radius: 999px; cursor: pointer;
    background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.14);
    color: rgba(255, 255, 255, 0.66); font-family: inherit;
  }
  .nxa-chip:hover { color: #fff; border-color: rgba(255, 255, 255, 0.4); }
  .nxa-input-row { display: flex; gap: 8px; padding: 12px 14px; border-top: 1px solid rgba(255, 255, 255, 0.09); }
  .nxa-input {
    flex: 1; background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 11px; padding: 9px 12px; color: #fff; font-size: 13px; font-family: inherit; outline: none;
  }
  .nxa-input:focus { border-color: rgba(123, 92, 229, 0.6); }
  .nxa-input::placeholder { color: rgba(255, 255, 255, 0.34); }
  .nxa-send {
    background: linear-gradient(135deg, #7b5ce5, #4aa8ff); border: none; border-radius: 11px;
    width: 38px; cursor: pointer; color: #fff; font-size: 15px; line-height: 1;
  }
  .nxa-send:hover { filter: brightness(1.12); }
  `;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.innerHTML = `
    <div class="nxa-orb-wrap" id="nxaOrb" role="button" tabindex="0"
         aria-haspopup="dialog" aria-expanded="false" aria-label="Nexus Assistent öffnen">
      <canvas class="nxa-canvas" id="nxaCanvas"></canvas>
      <div class="nxa-eyes"><div class="nxa-eye"></div><div class="nxa-eye"></div></div>
      <div class="nxa-pulse"></div>
    </div>
    <div class="nxa-bubble" id="nxaBubble"></div>
    <div class="nxa-dialog" id="nxaDialog" role="dialog" aria-modal="false"
         aria-label="Nexus Assistent" aria-hidden="true">
      <div class="nxa-dialog-header">
        <span class="nxa-dialog-title">Nexus Assistent</span>
        <span class="nxa-ai-badge">AI</span>
        <button class="nxa-close" id="nxaClose" aria-label="Schließen">&#10005;</button>
      </div>
      <div class="nxa-dialog-body">
        <div class="nxa-chat-history" id="nxaChatHistory"></div>
        <div class="nxa-suggest-chips" id="nxaSuggestChips"></div>
      </div>
      <div class="nxa-input-row">
        <input class="nxa-input" id="nxaInput" type="text" placeholder="Frag mich etwas…" />
        <button class="nxa-send" id="nxaSendBtn" aria-label="Senden">&#8593;</button>
      </div>
    </div>`;
  while (root.firstElementChild) document.body.appendChild(root.firstElementChild);

  const orbEl = document.getElementById('nxaOrb');
  const dialog = document.getElementById('nxaDialog');
  const bubble = document.getElementById('nxaBubble');
  const history = document.getElementById('nxaChatHistory');
  const chips = document.getElementById('nxaSuggestChips');
  const input = document.getElementById('nxaInput');
  const sendBtn = document.getElementById('nxaSendBtn');

  /* ── The orb, drawn exactly as the portal draws it ── */
  (function () {
    const c = document.getElementById('nxaCanvas');
    const cx = c.getContext('2d');
    c.width = 68; c.height = 68;
    const cx2 = 34, cy2 = 34, r = 30;
    let tf = 0;
    (function draw() {
      cx.clearRect(0, 0, 68, 68);
      const base = cx.createRadialGradient(28, 22, 2, cx2, cy2, r);
      base.addColorStop(0, 'rgba(110,70,200,0.7)');
      base.addColorStop(0.4, 'rgba(60,30,130,0.85)');
      base.addColorStop(1, 'rgba(8,6,40,0.95)');
      cx.beginPath(); cx.arc(cx2, cy2, r, 0, Math.PI * 2);
      cx.fillStyle = base; cx.fill();

      const glow = cx.createRadialGradient(38, 46, 2, 38, 46, 22);
      glow.addColorStop(0, `rgba(0,180,255,${0.3 + 0.1 * Math.sin(tf)})`);
      glow.addColorStop(1, 'rgba(0,100,200,0)');
      cx.beginPath(); cx.arc(cx2, cy2, r, 0, Math.PI * 2);
      cx.fillStyle = glow; cx.fill();

      const spec = cx.createRadialGradient(24, 18, 1, 24, 18, 13);
      spec.addColorStop(0, 'rgba(255,255,255,0.5)');
      spec.addColorStop(1, 'rgba(255,255,255,0)');
      cx.beginPath(); cx.arc(cx2, cy2, r, 0, Math.PI * 2);
      cx.fillStyle = spec; cx.fill();

      tf += 0.045;
      requestAnimationFrame(draw);
    })();
  })();

  /* ── Blinking, at the portal's rhythm ── */
  (function () {
    const eyes = document.querySelectorAll('.nxa-eye');
    function blink() {
      eyes.forEach((e) => { e.style.transform = 'scaleY(0.08)'; });
      setTimeout(() => eyes.forEach((e) => { e.style.transform = 'scaleY(1)'; }), 100);
    }
    (function next() {
      setTimeout(() => {
        blink();
        if (Math.random() < 0.3) setTimeout(blink, 260);
        next();
      }, 2200 + Math.random() * 4500);
    })();
  })();

  /* ── Open / close ── */
  function toggle(force) {
    const open = force === undefined ? !dialog.classList.contains('open') : force;
    dialog.classList.toggle('open', open);
    dialog.setAttribute('aria-hidden', String(!open));
    orbEl.setAttribute('aria-expanded', String(open));
    if (open) { hideBubble(); setTimeout(() => input.focus(), 120); }
  }
  orbEl.addEventListener('click', () => toggle());
  orbEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
  });
  document.getElementById('nxaClose').addEventListener('click', () => toggle(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dialog.classList.contains('open')) toggle(false);
  });

  /* ── An unprompted word, replacing the room's own tooltip ── */
  let bubbleTimer = 0;
  let holding = false;          /* a prompt waiting on the reader stays put */

  function hideBubble() {
    if (holding) return;        /* a passing remark can go; a question cannot */
    bubble.classList.remove('show');
  }

  function say(tag, text, ms) {
    if (holding) return;        /* never talk over a question already asked */
    if (dialog.classList.contains('open')) return;
    bubble.classList.remove('asking');
    bubble.innerHTML = (tag ? `<span class="tag">${tag}</span>` : '') + text;
    bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(hideBubble, ms || 7000);
  }

  /* A question rather than a remark: it holds until answered, and carries the
     action with it. This is what lets the assistant run navigation — the
     reader is being asked something by a character, not by a floating panel. */
  function ask({ tag, title, detail, note, action, accent }) {
    holding = true;
    clearTimeout(bubbleTimer);
    if (accent) bubble.style.setProperty('--ask-accent', accent);
    bubble.innerHTML =
      (tag ? `<span class="tag">${tag}</span>` : '') +
      (title ? `<span class="ask-title">${title}</span>` : '') +
      (detail ? `<span class="ask-detail">${detail}</span>` : '') +
      (note ? `<span class="ask-note">${note}</span>` : '') +
      (action ? `<button class="ask-btn" id="nxaAskBtn">${action.label}</button>` : '');
    bubble.classList.add('show', 'asking');
    if (action) {
      const btn = document.getElementById('nxaAskBtn');
      btn.addEventListener('click', (e) => { e.stopPropagation(); action.onClick(); });
      setTimeout(() => btn.focus(), 200);
    }
  }

  function stopAsking() {
    holding = false;
    bubble.classList.remove('asking', 'show');
  }

  /* Pushing against something the assistant is holding leans the bubble, so
     the input is always answered even when nothing else moves. */
  function nudge() {
    bubble.classList.add('nudged');
    clearTimeout(nudge._t);
    nudge._t = setTimeout(() => bubble.classList.remove('nudged'), 240);
  }

  bubble.addEventListener('click', () => { if (!holding) hideBubble(); });

  /* ── Chat ── */
  let contextProvider = () => ({});
  let convo = [];

  function add(cls, text) {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    history.appendChild(d);
    history.scrollTop = history.scrollHeight;
    return d;
  }

  async function send(preset) {
    const text = (preset !== undefined ? preset : input.value).trim();
    if (!text) return;
    input.value = '';
    chips.style.display = 'none';
    add('nxa-chat-user', text);
    const typing = add('nxa-typing', 'Analysiere…');

    const ctx = contextProvider() || {};
    try {
      const res = await fetch('/api/nexus/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          segmentContext: ctx.context || '',
          history: convo,
        }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      typing.remove();
      const reply = data.result || 'Entschuldigung, ich konnte nicht antworten.';
      add('nxa-chat-ai', reply);
      convo.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
      if (convo.length > 6) convo = convo.slice(-6);
    } catch (e) {
      /* Opened straight off disk, or the server is not running — answer from
         the room's own state rather than showing a connection error. */
      typing.remove();
      add('nxa-chat-ai', localReply(text, ctx));
    }
  }

  function localReply(text, ctx) {
    const bits = [];
    if (ctx.topic) bits.push(`Wir sind bei „${ctx.topic}".`);
    if (ctx.round) bits.push(`Aktuell: ${ctx.round}.`);
    bits.push('Ich bin hier offline — ohne laufenden Server kann ich nur den Raum beschreiben, nicht antworten.');
    return bits.join(' ');
  }

  sendBtn.addEventListener('click', () => send());
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });

  function setChips(list) {
    chips.innerHTML = '';
    chips.style.display = 'flex';
    (list || []).forEach((q) => {
      const b = document.createElement('button');
      b.className = 'nxa-chip';
      b.type = 'button';
      b.textContent = q;
      b.addEventListener('click', () => send(q));
      chips.appendChild(b);
    });
  }

  window.NexusAssistant = {
    say,
    ask,
    stopAsking,
    nudge,
    isAsking: () => holding,
    open: () => toggle(true),
    close: () => toggle(false),
    toggle,
    greet: (text) => add('nxa-chat-ai', text),
    suggest: setChips,
    setContext: (fn) => { contextProvider = fn; },
  };
})();
