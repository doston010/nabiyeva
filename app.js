/* ================================================================
   Nabiyeva AI v1.1 — asosiy skript
   Algebra va geometriya savollariga Gemini orqali javob beradi.
   Dizayn: ochilishda yozish maydoni ekran markazida (hero);
   suhbat boshlanishi bilan forma pastga (dock) ko'chadi.
   Qadam-baqadam yechim + chizmalar (GEO) + KaTeX formulalar.
   ================================================================ */
"use strict";

/* ------------------------- Konfiguratsiya ------------------------- */
const LS = {
  chats: "nabiyeva_chats_v1",
  active: "nabiyeva_active_v1",
  opts: "nabiyeva_opts_v1",
  iosHint: "nabiyeva_ios_hint_v1",
  boot: "nabiyeva_boot_v1"
};

const CONFIG = {
  model: "gemini-2.0-flash",
  maxTurns: 8,
  maxChars: 2000,
  temperature: 0.4
};

/* ------------------------- Yordamchi ------------------------- */
const $ = (s, p) => (p || document).querySelector(s);
const $$ = (s, p) => Array.from((p || document).querySelectorAll(s));

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function fmtTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" });
}
function fmtDate(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString("uz-UZ", { day: "numeric", month: "short" }) + " · " + fmtTime(ts);
}
function store(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* xotira to'lgan */ }
}
function load(k, def) {
  try {
    const raw = localStorage.getItem(k);
    return raw == null ? def : JSON.parse(raw);
  } catch (e) { return def; }
}

/* ------------------------- Holat ------------------------- */
const state = {
  keySource: "none",      // none | builtin | user
  apiVersion: "v1beta",
  ready: false,
  busy: false,
  chats: [],
  activeId: null,
  opts: { steps: true, draw: true, lang: true },
  pending: null           // AbortController
};

/* ------------------------- UI elementlar ------------------------- */
const els = {
  splash: $("#splash"),
  status: $("#status-dot"),
  statusText: $("#status-dot span"),
  messages: $("#messages"),
  input: $("#input"),
  send: $("#send-btn"),
  counter: $("#counter"),
  form: $("#composer-form"),
  stage: $("#stage"),
  welcome: $("#welcome"),
  thread: $("#thread"),
  dock: $("#dock"),
  sugs: $$(".sug"),
  errBanner: $("#err-banner"),
  errText: $("#err-text"),
  errClose: $("#err-close"),
  drawer: $("#drawer"),
  overlay: $("#overlay"),
  menuBtn: $("#menu-btn"),
  closeDrawer: $("#close-drawer"),
  newChat: $("#new-chat"),
  history: $("#history"),
  toast: $("#toast"),
  installBtn: $("#install-btn"),
  installDrawer: $("#install-drawer"),
  shareApp: $("#share-app"),
  optSteps: $("#opt-steps"),
  optDraw: $("#opt-draw"),
  optLang: $("#opt-lang")
};

/* ------------------------- Status / toast / banner ------------------------- */
function setStatus(mode, text) {
  els.status.className = "status" + (mode === "ok" ? "" : " " + mode);
  els.statusText.textContent = text || "Tayyor";
}
let toastTimer = null;
function toast(msg, ms) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, ms || 2600);
}
function showBanner(text) {
  els.errText.textContent = text;
  els.errBanner.hidden = false;
}
els.errClose.addEventListener("click", () => { els.errBanner.hidden = true; });

/* ------------------------- Rejimlar: welcome (hero) / chat (dock) -------------------------
   Forma ochilishda hero ichida (ekran markazi). Birinchi xabar yuborilganda
   hero yopiladi, forma #dock ga ko'chadi va suhbat (#thread) ko'rsatiladi. */
const DOM = { heroComposerSlot: null };

function showWelcome() {
  els.welcome.hidden = false;
  els.thread.hidden = true;
  els.dock.hidden = true;
  // formani hero ichidagi joyiga qaytarish
  if (DOM.heroComposerSlot && els.form.parentNode !== DOM.heroComposerSlot) {
    DOM.heroComposerSlot.appendChild(els.form);
  }
  try { els.input.focus({ preventScroll: true }); } catch (e) {}
}

function showThread() {
  els.welcome.hidden = true;
  els.thread.hidden = false;
  els.dock.hidden = false;
  if (els.form.parentNode !== els.dock) els.dock.appendChild(els.form);
}

/* ------------------------- Suhbatlar (tarix) ------------------------- */
function getActive() {
  return state.chats.find(c => c.id === state.activeId) || null;
}
function ensureChat() {
  let c = getActive();
  if (!c) {
    c = { id: uid(), title: "Yangi suhbat", createdAt: Date.now(), messages: [] };
    state.chats.unshift(c);
    state.activeId = c.id;
    persistChats();
  }
  return c;
}
function persistChats() {
  store(LS.chats, state.chats);
  store(LS.active, state.activeId);
}
function deleteChat(id, ev) {
  ev.stopPropagation();
  if (!confirm("Bu suhbat o'chirilsinmi?")) return;
  state.chats = state.chats.filter(c => c.id !== id);
  if (state.activeId === id) state.activeId = (state.chats[0] && state.chats[0].id) || null;
  persistChats();
  renderHistory();
  renderActive();
}
function renderHistory() {
  if (!state.chats.length) {
    els.history.innerHTML = '<div class="hist-empty">Hozircha suhbat yo\'q</div>';
    return;
  }
  els.history.innerHTML = state.chats.map(c =>
    '<div class="hist-item" data-id="' + c.id + '" tabindex="0">' +
      '<div class="ht"><b>' + esc(c.title) + '</b><small>' + fmtDate(c.createdAt) + " · " + c.messages.filter(m => m.role === "user").length + ' savol</small></div>' +
      '<button class="del" title="O\'chirish" aria-label="O\'chirish">&times;</button>' +
    "</div>"
  ).join("");
  $$(".hist-item", els.history).forEach(item => {
    item.addEventListener("click", () => {
      state.activeId = item.dataset.id;
      persistChats();
      renderActive();
      closeDrawer();
    });
    $(".del", item).addEventListener("click", (e) => deleteChat(item.dataset.id, e));
  });
}
function newChat() {
  state.activeId = null;
  ensureChat();
  renderHistory();
  renderActive();
  closeDrawer();
  showWelcome();
}

/* ------------------------- Gemini API proxy ------------------------- */
async function testProxy() {
  try {
    const r = await fetch("/api/gemini", { method: "GET" });
    if (r.ok) return { ok: true };
    const body = await r.json().catch(() => ({}));
    return { ok: false, error: body.error || ("HTTP " + r.status) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function callGemini(question, history, onChunk) {
  const sys = buildSystemPrompt();
  const contents = [];
  for (const m of history.slice(-CONFIG.maxTurns)) {
    contents.push({ role: m.role === "ai" ? "model" : "user", parts: [{ text: m.text }] });
  }
  contents.push({ role: "user", parts: [{ text: question }] });

  const body = {
    contents,
    systemInstruction: { parts: [{ text: sys }] },
    generationConfig: { temperature: CONFIG.temperature, maxOutputTokens: 3072 }
  };

  const ctrl = new AbortController();
  state.pending = ctrl;
  const res = await fetch("/api/gemini", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: ctrl.signal
  });
  state.pending = null;

  if (!res.ok) {
    let msg = "HTTP " + res.status;
    try {
      const j = await res.json();
      if (j.error) msg = typeof j.error === "string" ? j.error : (j.error.message || msg);
    } catch (e) { /* json emas */ }
    const err = new Error(msg);
    err.apiMessage = msg;
    err.status = res.status;
    throw err;
  }

  const payload = await res.json();
  if (payload.error) {
    const em = payload.error.message || "API xatosi";
    const err = new Error(em);
    err.apiMessage = em;
    throw err;
  }

  const parts = payload.candidates && payload.candidates[0]
    && payload.candidates[0].content && payload.candidates[0].content.parts;
  let full = "";
  if (parts) {
    for (const p of parts) {
      if (p.text) full += p.text;
    }
  }
  if (!full) throw new Error("Javob bo'sh qaytdi");
  onChunk(full);
  return full;
}

function diagnoseError(err) {
  const m = String(err.apiMessage || err.message || "");
  if (/location is not supported|User location/i.test(m)) {
    return {
      title: "Google bu hudud ichida API ishlatishga ruxsat bermayapti",
      fix: "Vercel deployment hududini o'zgartiring yoki Google API uchun boshqa rayoni qo'llab-quvvatlaydigan kalit ishlating."
    };
  }
  if (/API key not valid|invalid/i.test(m)) {
    return {
      title: "Server API kaliti yaroqsiz",
      fix: "Google AI Studio'da yangi kalit olib, Vercel → Settings → Environment Variables bo'limidagi GEMINI_API_KEY ni yangilang."
    };
  }
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(m)) {
    return {
      title: "So'rovlar limiti tugadi",
      fix: "Biroz kuting yoki Google Cloud loyihadagi billing va quota limitlarini tekshiring."
    };
  }
  return {
    title: "AI ga ulanmadi",
    fix: "Internetni tekshirib, qaytadan yuboring. Server yoki API xatosi bo'lishi mumkin."
  };
}

/* ------------------------- Server aloqasi ------------------------- */
async function boot() {
  const t = await testProxy();
  if (t.ok) {
    state.keySource = "server";
    state.ready = true;
    store(LS.boot, { ok: true, src: "server", at: Date.now() });
    setStatus("ok", "Tayyor");
    toast("Gemini ulandi ✅");
    return;
  }

  state.ready = false;
  store(LS.boot, { ok: false, at: Date.now() });
  setStatus("err", "Server ulanmadi");
  showBanner("AI serveri ulanmagan. Vercel Environment Variables ichida GEMINI_API_KEY sozlanganini tekshiring.");
}

function buildSystemPrompt() {
  const rules = [];
  rules.push("Siz — Nabiyeva AI, algebra va geometriya fanidan o'zbek tilida javob beradigan tajribali o'qituvchi.");
  rules.push("Har doim o'zbek tilida (lotin alifbosida) javob berasiz.");
  if (state.opts.steps) {
    rules.push("Yechimni QADAM-BAQADAM tushuntiring: «1-qadam», «2-qadam» ... har bir qatorda. Har qadamdan keyin qisqa izoh: nega shunday qilindi.");
    rules.push("Oxirida «Javob:» qatorida yakuniy natijani aniq yozing.");
  }
  if (state.opts.draw) {
    rules.push("Agar savol shakl, chizma yoki joylashuvga tegishli bo'lsa, javob oxirida chizma blokini yozing (qoidalar pastda).");
  }
  if (state.opts.lang) {
    rules.push("Terminlarni o'zbekcha yozing, qavs ichida rus/inglizcha ham berishingiz mumkin (masalan: median (mediana)).");
  }
  rules.push("Matematik ifodalarni KaTeX uchun yozing: cheklangan — \\( ... \\), alohida qatorda — \\[ ... \\]. Hech qachon $ belgisidan foydalanmang.");
  rules.push("Matnni qisqa, aniq va do'stona yozing. O'quvchi maktab o'quvchisi bo'lishi mumkin — murakkab so'zlarni tushuntiring.");
  rules.push("Faqat algebra, geometriya va umumiy matematika (arifmetika, trigonometriya, funksiyalar, statistika) savollariga javob bering. Boshqa mavzudagi savol bo'lsa, odob bilan qaytarib, matematika savollariga yo'naltiring.");
  if (state.opts.draw) {
    rules.push(
      "CHIZMA QOIDALARI: Agar chizma kerak bo'lsa, javobing oxiriga quyidagi formatda blok yozing:\n" +
      "GEO:\n" +
      "point(A, 0, 0)\n" +
      "point(B, 4, 0)\n" +
      "segment(A, B)\n" +
      "label(AB, '4 cm')\n" +
      "ENDGEO\n" +
      "Yo'riqnoma: har bir buyruq alohida qatorda. Mavjud buyruqlar: point(N, x, y), segment(P1, P2), line(P1, P2), ray(P1, P2), circle(M, r), triangle(P1, P2, P3), rect(P1, P3), polygon(P1..Pn), angle(P1, P2, deg) — P2 burchak cho'qqisida, angle(P1, P2, 'right') to'g'ri burchak, anglemark(P1, P2, marks=2) yoy/kesish belgilari, label(name, 'matn'), parallel(S1, S2), perpendicular(S1, S2), arrow(P1, P2). Koordinatalar o'zgarmas (x o'ngga, y yuqoriga). Chizmadan keyin qisqa izoh yozing."
    );
  }
  return rules.join("\n");
}

/* ------------------------- Service Worker ------------------------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => { /* SW muhim emas */ });
  });
}

/* ------------------------- Matnni HTML ga aylantirish ------------------------- */
function mdToHtml(raw) {
  let t = esc(raw);

  // 1) Kod bloklari — placeholder ga ajratamiz (ichida \n bo'lgani uchun)
  const codeBlocks = [];
  t = t.replace(/```(\w*)\n([\s\S]*?)```/g, (m, lang, code) => {
    const id = "cb" + uid();
    const ph = "\x00" + codeBlocks.length + "\x00";
    codeBlocks.push('<div class="code-block"><div class="cb-bar"><span>' + (lang || "kod") + '</span><button data-copy="' + id + '">Nusxa olish</button></div><pre id="' + id + '">' + code.replace(/\n$/, "") + '</pre></div>');
    return ph;
  });

  // 2) Sarlavha, bold, italic, tsitat
  t = t.replace(/^#{1,6}\s+(.+)$/gm, "<h4>$1</h4>");
  t = t.replace(/\*\*([^*\n][^*]*?)\*\*/g, "<b>$1</b>");
  t = t.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<i>$2</i>");
  t = t.replace(/^&gt;\s?(.*)$/gm, "<blockquote>$1</blockquote>");

  // 3) Ro'yxatlar
  t = t.replace(/^[-•]\s+(.*)$/gm, "<li>$1</li>");
  t = t.replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, (m) => "<ul>" + m + "</ul>");
  t = t.replace(/^\d+[.)]\s+(.*)$/gm, "<oli>$1</oli>");
  t = t.replace(/(<oli>[\s\S]*?<\/oli>)(?!\s*<oli>)/g, (m) => "<ol>" + m.replace(/oli>/g, "li>") + "</ol>");

  // 4) Qatorlarni guruhlash: oddiy qatorlar <p> ga, bloklar o'z holida
  const isBlockLine = (s) => /^<(h4|ul|ol|li|blockquote|div|pre|figure)/.test(s.trim()) || /^\x00\d+\x00$/.test(s.trim()) || s.trim() === "";
  const rawLines = t.split(/\n/);
  while (rawLines.length && rawLines[0].trim() === "") rawLines.shift();
  while (rawLines.length && rawLines[rawLines.length - 1].trim() === "") rawLines.pop();
  const out = [];
  let para = [];
  const flush = () => { if (para.length) { out.push("<p>" + para.join("<br>") + "</p>"); para = []; } };
  for (const line of rawLines) {
    if (isBlockLine(line)) {
      flush();
      if (line.trim() !== "") out.push(line.trim());
    } else {
      para.push(line);
    }
  }
  flush();

  // 5) Yig'ish va tozalash
  let html = out.join("\n");
  html = html.replace(/<li>\s*<\/li>|<p>\s*<\/p>/g, "");
  // 6) Kod bloklarini qaytarish
  html = html.replace(/\x00(\d+)\x00/g, (m, i) => codeBlocks[+i] || "");
  return html;
}

/* KaTeX ishlatilsa, formulalarni chizish */
function mathIn(container) {
  if (!window.renderMathInElement) return false;
  try {
    renderMathInElement(container, {
      delimiters: [
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false }
      ],
      throwOnError: false
    });
    return true;
  } catch (e) { return false; }
}

/* ------------------------- GEO: chizma renderlash ------------------------- */
function renderGeo(code) {
  const cmds = code.split(/\n/).map(s => s.trim()).filter(s => s && !s.startsWith("#"));
  const pts = {};
  const segs = [];
  const lines = [];
  const rays = [];
  const circles = [];
  const polys = [];
  const marks = [];
  const rightAngles = [];
  const marksOn = [];
  const labels = [];   // { name, text }
  const arrows = [];
  let minX = 0, maxX = 10, minY = 0, maxY = 10;
  const P = (n) => pts[n];

  for (const c of cmds) {
    const m = c.match(/^(\w+)\s*\((.*)\)\s*$/);
    if (!m) continue;
    const fn = m[1].toLowerCase();
    const args = (m[2].match(/'[^']*'|"[^"]*"|[^,]+/g) || []).map(a => {
      a = a.trim();
      if (/^['"]/.test(a)) return a.slice(1, -1);
      return a;
    });
    switch (fn) {
      case "point": {
        if (args.length < 3) break;
        pts[args[0]] = { x: +args[1] || 0, y: +args[2] || 0 };
        break;
      }
      case "segment": {
        if (args.length < 2) break;
        segs.push([args[0], args[1]]);
        break;
      }
      case "line": {
        if (args.length < 2) break;
        lines.push([args[0], args[1]]);
        break;
      }
      case "ray": {
        if (args.length < 2) break;
        rays.push([args[0], args[1]]);
        break;
      }
      case "circle": {
        if (args.length < 2) break;
        circles.push([args[0], +args[1] || 1]);
        break;
      }
      case "triangle": case "polygon": {
        if (args.length < 3) break;
        polys.push(args.slice());
        break;
      }
      case "rect": case "rectangle": {
        if (args.length < 3) break;
        polys.push([args[0], args[0] + "__tmp2", args[1], args[1] + "__tmp1"]);
        pts[args[0] + "__tmp1"] = { x: pts[args[0]].x, y: pts[args[1]].y };
        pts[args[0] + "__tmp2"] = { x: pts[args[1]].x, y: pts[args[0]].y };
        break;
      }
      case "angle": {
        if (args.length < 3) break;
        if (args[2] === "right" || args[2] === "'right'") rightAngles.push([args[0], args[1]]);
        else marks.push([args[0], args[1], +args[2] || 0]);
        break;
      }
      case "anglemark": {
        if (args.length < 2) break;
        marksOn.push([args[0], args[1], +args[2] || 1]);
        break;
      }
      case "parallel": {
        if (args.length < 2) break;
        // parallel belgisi (>) segment o'rtasida
        const a = pts[args[0]], b = pts[args[1]];
        if (a && b) labels.push({ name: "__par" + uid(), text: "∥", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        break;
      }
      case "perpendicular": {
        if (args.length < 2) break;
        const a = pts[args[0]], b = pts[args[1]];
        if (a && b) labels.push({ name: "__perp" + uid(), text: "⊥", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        break;
      }
      case "label": {
        if (args.length < 2) break;
        labels.push({ name: args[0], text: args[1] });
        break;
      }
      case "arrow": {
        if (args.length < 2) break;
        arrows.push([args[0], args[1]]);
        break;
      }
    }
  }

  // Nuqtalar to'plami bo'yicha chegaralar
  const xs = [0], ys = [0];
  for (const n in pts) { xs.push(pts[n].x); ys.push(pts[n].y); }
  for (const [cn, r] of circles) {
    const c = pts[cn];
    if (c) { xs.push(c.x + r, c.x - r); ys.push(c.y + r, c.y - r); }
  }
  for (const l of labels) if (l.x != null) { xs.push(l.x); ys.push(l.y); }
  minX = Math.min(...xs); maxX = Math.max(...xs);
  minY = Math.min(...ys); maxY = Math.max(...ys);
  if (maxX - minX < 4) { maxX += 2; minX -= 2; }
  if (maxY - minY < 4) { maxY += 2; minY -= 2; }
  const padX = (maxX - minX) * 0.12 + 0.6;
  const padY = (maxY - minY) * 0.12 + 0.6;
  minX -= padX; maxX += padX; minY -= padY; maxY += padY;

  const W = 360, H = 300;
  const sx = (x) => 24 + (x - minX) / (maxX - minX) * (W - 48);
  const sy = (y) => H - 24 - (y - minY) / (maxY - minY) * (H - 48);

  const C = {
    main: "#e8eaf2",
    acc: "#a78bfa",
    grid: "#232839",
    text: "#c9d0e4",
    dim: "#8b93ab"
  };
  let s = "";
  const st = (w, col, dash) => 'stroke="' + col + '" stroke-width="' + w + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + ' fill="none"';

  // to'r
  for (let gx = Math.ceil(minX); gx <= maxX; gx++) s += '<line x1="' + sx(gx) + '" y1="' + sy(minY) + '" x2="' + sx(gx) + '" y2="' + sy(maxY) + '" ' + st(1, C.grid) + "/>";
  for (let gy = Math.ceil(minY); gy <= maxY; gy++) s += '<line x1="' + sx(minX) + '" y1="' + sy(gy) + '" x2="' + sx(maxX) + '" y2="' + sy(gy) + '" ' + st(1, C.grid) + "/>";
  s += '<line x1="' + sx(minX) + '" y1="' + sy(0) + '" x2="' + sx(maxX) + '" y2="' + sy(0) + '" ' + st(1.6, C.dim) + "/>";
  s += '<line x1="' + sx(0) + '" y1="' + sy(minY) + '" x2="' + sx(0) + '" y2="' + sy(maxY) + '" ' + st(1.6, C.dim) + "/>";

  const seg2 = (a, b, w, col, dash) => {
    const A = pts[a], B = pts[b];
    if (!A || !B) return "";
    return '<line x1="' + sx(A.x) + '" y1="' + sy(A.y) + '" x2="' + sx(B.x) + '" y2="' + sy(B.y) + '" ' + st(w, col, dash) + "/>";
  };
  const arrowHead = (a, b) => {
    const A = pts[a], B = pts[b];
    if (!A || !B) return "";
    const x1 = sx(A.x), y1 = sy(A.y), x2 = sx(B.x), y2 = sy(B.y);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const L = 9;
    return '<path d="M' + x2 + " " + y2 + " L" + (x2 - L * Math.cos(ang - .45)) + " " + (y2 - L * Math.sin(ang - .45)) + " L" + (x2 - L * Math.cos(ang + .45)) + " " + (y2 - L * Math.sin(ang + .45)) + ' Z" fill="' + C.acc + '"/>';
  };

  for (const [a, b] of lines) {
    const A = pts[a], B = pts[b];
    if (!A || !B) continue;
    const dx = B.x - A.x, dy = B.y - A.y;
    const ext = 40;
    const L = Math.hypot(dx, dy) || 1;
    const ox = dx / L * ext, oy = dy / L * ext;
    s += '<line x1="' + sx(A.x - ox) + '" y1="' + sy(A.y - oy) + '" x2="' + sx(B.x + ox) + '" y2="' + sy(B.y + oy) + '" ' + st(1.8, C.main, "6 5") + "/>";
  }
  for (const [a, b] of rays) {
    const A = pts[a], B = pts[b];
    if (!A || !B) continue;
    const dx = B.x - A.x, dy = B.y - A.y;
    const L = Math.hypot(dx, dy) || 1;
    const ex = B.x + dx / L * 60, ey = B.y + dy / L * 60;
    s += '<line x1="' + sx(A.x) + '" y1="' + sy(A.y) + '" x2="' + sx(ex) + '" y2="' + sy(ey) + '" ' + st(1.8, C.main) + "/>";
  }
  for (const [a, b] of segs) s += seg2(a, b, 2.2, C.main);
  for (const [a, b] of arrows) { s += seg2(a, b, 2, C.acc); s += arrowHead(a, b); }
  for (const p of polys) {
    if (p.some(n => !pts[n])) continue;
    const d = p.map((n, i) => (i ? "L" : "M") + sx(pts[n].x) + " " + sy(pts[n].y)).join(" ") + " Z";
    s += '<path d="' + d + '" ' + st(2.2, C.main) + ' fill="rgba(139,92,246,.08)"/>';
  }
  for (const [cn, r] of circles) {
    const c = pts[cn];
    if (!c) continue;
    // aylana yumaloq qolishi uchun: kichik masshtabni olamiz
    const k = Math.min((W - 48) / (maxX - minX), (H - 48) / (maxY - minY));
    const rpx = r * k;
    s += '<circle cx="' + sx(c.x) + '" cy="' + sy(c.y) + '" r="' + Math.abs(rpx) + '" ' + st(2, C.main) + "/>";
  }

  // to'g'ri burchak belgisi
  for (const [a, b] of rightAngles) {
    const A = pts[a], V = pts[b];
    if (!A || !V) continue;
    const d1 = Math.hypot(A.x - V.x, A.y - V.y) || 1;
    const u1 = [(A.x - V.x) / d1, (A.y - V.y) / d1];
    // ikkinchi tomonni topish (V dan chiqadigan boshqa segment)
    let u2 = null;
    const cand = [...segs, ...polys.flat().map((n, i, arr) => i % 3 === 0 ? null : null)];
    for (const [x, y] of segs) {
      if (x === b && y !== a) { const B = pts[y]; if (B) { const d2 = Math.hypot(B.x - V.x, B.y - V.y) || 1; u2 = [(B.x - V.x) / d2, (B.y - V.y) / d2]; } break; }
      if (y === b && x !== a) { const B = pts[x]; if (B) { const d2 = Math.hypot(B.x - V.x, B.y - V.y) || 1; u2 = [(B.x - V.x) / d2, (B.y - V.y) / d2]; } break; }
    }
    if (!u2) u2 = [0, 1];
    const sz = 14;
    const p1x = sx(V.x + u1[0] * sz / (W - 48) * (maxX - minX));
    const p1y = sy(V.y + u1[1] * sz / (H - 48) * (maxY - minY));
    const p2x = sx(V.x + u2[0] * sz / (W - 48) * (maxX - minX));
    const p2y = sy(V.y + u2[1] * sz / (H - 48) * (maxY - minY));
    const cx = sx(V.x + (u1[0] + u2[0]) * sz / (W - 48) * (maxX - minX));
    const cy = sy(V.y + (u1[1] + u2[1]) * sz / (H - 48) * (maxY - minY));
    s += '<path d="M' + p1x + " " + p1y + " L" + cx + " " + cy + " L" + p2x + " " + p2y + '" ' + st(1.6, C.acc) + "/>";
  }

  // nuqtalar va nomlari
  for (const n in pts) {
    if (n.startsWith("__")) continue;
    s += '<circle cx="' + sx(pts[n].x) + '" cy="' + sy(pts[n].y) + '" r="3.6" fill="' + C.acc + '"/>';
    s += '<text x="' + (sx(pts[n].x) + 7) + '" y="' + (sy(pts[n].y) - 7) + '" font-size="13" font-weight="700" fill="' + C.text + '" font-family="Georgia, serif">' + esc(n) + "</text>";
  }
  // belgilar (label)
  for (const l of labels) {
    let x, y;
    if (l.x != null) { x = sx(l.x); y = sy(l.y); }
    else {
      const ref = pts[l.name];
      if (!ref) continue;
      x = sx(ref.x) + 10; y = sy(ref.y) + 18;
    }
    s += '<text x="' + x + '" y="' + y + '" font-size="13.5" fill="#f0abfc" font-family="Georgia, serif" font-style="italic">' + esc(l.text) + "</text>";
  }

  return '<figure class="geo-figure"><svg viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Geometrik chizma">' + s + "</svg><figcaption>Chizma: Nabiyeva AI tomonidan avtomatik chizildi</figcaption></figure>";
}

/* ------------------------- Xabar renderlash ------------------------- */
function addMessage(role, text, opts) {
  const chat = getActive() || ensureChat();
  const wrap = document.createElement("div");
  wrap.className = "msg " + (role === "user" ? "user" : "ai");
  wrap.innerHTML =
    '<div class="avatar">' + (role === "user" ? "S" : "N") + "</div>" +
    '<div class="bubble-wrap"><div class="bubble"></div>' +
    '<div class="meta"><span class="tm">' + fmtTime(Date.now()) + "</span>" +
    (role === "ai" ? '<span class="acts"><button class="cp">Nusxa</button><button class="rg">Qayta</button></span>' : "") +
    "</div></div>";
  const bubble = $(".bubble", wrap);
  els.messages.querySelector(".msg-col").appendChild(wrap);
  fillBubble(bubble, role, text, opts);
  scrollDown();
  return { wrap, bubble };
}

function fillBubble(bubble, role, text, opts) {
  opts = opts || {};
  if (role === "user") {
    bubble.textContent = text;
    return;
  }
  // GEO blokini ajratish
  let geoHtml = null;
  let main = text;
  const gi = text.indexOf("GEO:");
  if (gi >= 0) {
    const gj = text.indexOf("ENDGEO", gi);
    if (gj > gi) {
      main = text.slice(0, gi);
      geoHtml = renderGeo(text.slice(gi + 4, gj));
    } else {
      main = text.slice(0, gi);
      geoHtml = renderGeo(text.slice(gi + 4));
    }
  }
  // Javob: qatorini ajratib chiqarish
  let html = mdToHtml(main);
  if (geoHtml) html += geoHtml;
  bubble.innerHTML = html;
  if (role === "ai") mathIn(bubble);
  if (opts && opts.streaming) {
    // streaming paytida KaTeX ishlatmaymiz — tugagach ishlaydi
  }
  return bubble;
}

function scrollDown() {
  els.messages.scrollTop = els.messages.scrollHeight;
}
function nearBottom() {
  return els.messages.scrollHeight - els.messages.scrollTop - els.messages.clientHeight < 120;
}

/* ------------------------- Yuborish ------------------------- */
async function send(question) {
  question = String(question || "").trim();
  if (!question || state.busy) return;
  if (!state.ready) {
    toast("AI hali ulanmadi — biroz kutib turing");
    return;
  }
  if (question.length > CONFIG.maxChars) {
    toast("Savol juda uzun (max " + CONFIG.maxChars + " belgi)");
    return;
  }

  const chat = ensureChat();
  const firstMsg = chat.messages.length === 0;
  if (firstMsg) {
    chat.title = question.slice(0, 38) + (question.length > 38 ? "…" : "");
    renderHistory();
  }

  // Birinchi xabar: hero -> thread (forma pastga ko'chadi)
  if (firstMsg) showThread();

  // Foydalanuvchi xabari
  addMessage("user", question);
  chat.messages.push({ role: "user", text: question, at: Date.now() });
  persistChats();

  // AI javobi (typing)
  state.busy = true;
  els.send.disabled = true;
  setStatus("think", "Javob yozilmoqda…");
  const col = els.messages.querySelector(".msg-col");
  const typingEl = document.createElement("div");
  typingEl.className = "msg ai";
  typingEl.innerHTML = '<div class="avatar">N</div><div class="bubble-wrap"><div class="bubble"><span class="typing"><span></span><span></span><span></span></span></div></div>';
  col.appendChild(typingEl);
  scrollDown();

  let acc = "";
  let lastRender = 0;
  const active = chat;
  try {
    await callGemini(question, active.messages.filter(m => m.role === "user" || m.role === "ai").slice(0, -1), (sofar) => {
      acc = sofar;
      const now = Date.now();
      if (now - lastRender > 90) {
        lastRender = now;
        const tb = $(".bubble", typingEl);
        if (tb) {
          tb.innerHTML = "<p>" + esc(acc.slice(-600)).replace(/\n/g, "<br>") + "</p>";
          if (nearBottom()) scrollDown();
        }
      }
    });
    typingEl.remove();
    const { wrap } = addMessage("ai", acc);
    active.messages.push({ role: "ai", text: acc, at: Date.now() });
    persistChats();
    setStatus("ok", "Tayyor");
  } catch (err) {
    typingEl.remove();
    if (err.name === "AbortError") {
      addMessage("ai", "⏹ Savol bekor qilindi.");
      setStatus("ok", "Tayyor");
    } else {
      const d = diagnoseError(err);
      const wrapEl = document.createElement("div");
      wrapEl.className = "msg ai";
      wrapEl.innerHTML = '<div class="avatar">N</div><div class="bubble-wrap"><div class="bubble error"><div class="etitle">' + esc(d.title) + '</div><div class="efix">' + d.fix + '</div></div></div>';
      col.appendChild(wrapEl);
      showBanner(d.title);
      setStatus("err", "Xato");
    }
  } finally {
    state.busy = false;
    els.send.disabled = false;
    els.input.focus();
  }
}

/* ------------------------- Tugmalar ------------------------- */
els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = els.input.value.trim();
  if (!q) return;
  els.input.value = "";
  autoGrow();
  updateCounter();
  send(q);
});

function autoGrow() {
  const t = els.input;
  t.style.height = "auto";
  t.style.height = Math.min(t.scrollHeight, 140) + "px";
}
function updateCounter() {
  const n = els.input.value.length;
  els.counter.textContent = n + " / " + CONFIG.maxChars;
  els.counter.classList.toggle("warn", n > CONFIG.maxChars);
  els.send.disabled = state.busy || n === 0;
}
els.input.addEventListener("input", () => { autoGrow(); updateCounter(); });
els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    els.form.requestSubmit();
  }
});

els.sugs.forEach(ch => ch.addEventListener("click", () => send(ch.dataset.q)));

/* Nusxa / Qayta tugmalari */
els.messages.addEventListener("click", (e) => {
  const cp = e.target.closest(".cp");
  if (cp) {
    const text = cp.closest(".bubble-wrap").querySelector(".bubble").innerText;
    navigator.clipboard.writeText(text).then(() => toast("Nusxa olindi ✓")).catch(() => {});
    return;
  }
  const rg = e.target.closest(".rg");
  if (rg) {
    const chat = getActive();
    if (!chat) return;
    const lastUser = [...chat.messages].reverse().find(m => m.role === "user");
    if (lastUser) send(lastUser.text);
    return;
  }
  const cbtn = e.target.closest("[data-copy]");
  if (cbtn) {
    const pre = document.getElementById(cbtn.dataset.copy);
    if (pre) navigator.clipboard.writeText(pre.innerText).then(() => { cbtn.textContent = "Olindi ✓"; setTimeout(() => cbtn.textContent = "Nusxa olish", 1500); }).catch(() => {});
  }
});

/* ------------------------- Drawer ------------------------- */
function openDrawer() {
  els.drawer.classList.add("open");
  els.drawer.setAttribute("aria-hidden", "false");
  els.menuBtn.setAttribute("aria-expanded", "true");
  els.overlay.hidden = false;
  renderHistory();
}
function closeDrawer() {
  els.drawer.classList.remove("open");
  els.drawer.setAttribute("aria-hidden", "true");
  els.menuBtn.setAttribute("aria-expanded", "false");
  els.overlay.hidden = true;
}
els.menuBtn.addEventListener("click", openDrawer);
els.closeDrawer.addEventListener("click", closeDrawer);
els.overlay.addEventListener("click", closeDrawer);
els.newChat.addEventListener("click", newChat);

/* ------------------------- Imkoniyatlar (opts) ------------------------- */
function saveOpts() { store(LS.opts, state.opts); }
els.optSteps.addEventListener("change", () => { state.opts.steps = els.optSteps.checked; saveOpts(); toast("Qadam-baqadam rejimi: " + (state.opts.steps ? "yon" : "off")); });
els.optDraw.addEventListener("change", () => { state.opts.draw = els.optDraw.checked; saveOpts(); toast("Chizma rejimi: " + (state.opts.draw ? "yon" : "off")); });
els.optLang.addEventListener("change", () => { state.opts.lang = els.optLang.checked; saveOpts(); toast("O'quv tili rejimi: " + (state.opts.lang ? "yon" : "off")); });

/* ------------------------- O'rnatish (PWA) ------------------------- */
let installEvent = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvent = e;
  els.installBtn.hidden = false;
});
els.installBtn.addEventListener("click", promptInstall);
els.installDrawer.addEventListener("click", promptInstall);
function promptInstall() {
  closeDrawer();
  if (installEvent) {
    installEvent.prompt();
    installEvent.userChoice.then(() => { installEvent = null; els.installBtn.hidden = true; });
  } else {
    // iOS Safari uchun ko'rsatma
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIOS) {
      toast("Safari dagi «Ulashish» → «Bosh ekranga qo'shish» ni bosing", 4200);
    } else {
      toast("Chrome: manzil panelidagi «O'rnatish» tugmasini bosing (yoki menyu ⟶ O'rnatish)", 4200);
    }
  }
}
els.shareApp.addEventListener("click", (e) => {
  e.preventDefault();
  const url = location.href;
  const data = { title: "Nabiyeva AI", text: "Algebra va geometriya yordamchisi — Nabiyeva AI", url };
  if (navigator.share) navigator.share(data).catch(() => {});
  else { navigator.clipboard.writeText(url).then(() => toast("Havola nusxalandi ✓")); }
});

/* ------------------------- IOS hint ------------------------- */
function maybeIOSHint() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!isIOS || load(LS.iosHint, false)) return;
  const el = document.createElement("div");
  el.className = "install-hint";
  el.innerHTML = '<span class="ih-ic">⬇️</span><span><b>Nabiyeva AI</b> ni bosh ekranga qo\'shing: Safari da <b>Ulashish</b> ⟶ <b>Bosh ekranga qo\'shish</b></span><button aria-label="Yopish">&times;</button>';
  document.body.appendChild(el);
  const close = () => { el.remove(); store(LS.iosHint, true); };
  $("button", el).addEventListener("click", close);
  setTimeout(close, 15000);
}

/* ------------------------- Suhbatni ko'rsatish ------------------------- */
function renderActive() {
  const chat = getActive();
  const col = document.createElement("div");
  col.className = "msg-col";
  if (!chat || !chat.messages.length) {
    els.messages.innerHTML = "";
    els.messages.appendChild(col);
    showWelcome();
    return;
  }
  for (const m of chat.messages) {
    const el = document.createElement("div");
    el.className = "msg " + (m.role === "user" ? "user" : "ai");
    el.innerHTML = '<div class="avatar">' + (m.role === "user" ? "S" : "N") + "</div>" +
      '<div class="bubble-wrap"><div class="bubble"></div>' +
      '<div class="meta"><span>' + fmtTime(m.at || Date.now()) + "</span></div></div>";
    fillBubble($(".bubble", el), m.role, m.text);
    col.appendChild(el);
  }
  els.messages.innerHTML = "";
  els.messages.appendChild(col);
  scrollDown();
  showThread();
}

/* ------------------------- Boshlanish ------------------------- */
window.addEventListener("DOMContentLoaded", () => {
  // hero ichidagi forma joyi (rejim almashtirilganda qaytish uchun)
  DOM.heroComposerSlot = $("#hero-form-slot");

  // opts
  const saved = load(LS.opts, null);
  if (saved) state.opts = Object.assign(state.opts, saved);
  els.optSteps.checked = state.opts.steps;
  els.optDraw.checked = state.opts.draw;
  els.optLang.checked = state.opts.lang;

  // chats
  state.chats = load(LS.chats, []);
  state.activeId = load(LS.active, null);
  if (!state.chats.length) ensureChat();
  renderHistory();
  renderActive();

  // fokus
  setTimeout(() => { try { els.input.focus(); } catch (e) {} }, 400);

  // splash yopish
  setTimeout(() => {
    els.splash.classList.add("hide");
    maybeIOSHint();
  }, 900);

  // AI ulanishi
  boot().catch(() => {
    setStatus("err", "Ulanish xatosi");
    showBanner("Gemini bilan ulanishda muammo. Internetni tekshirib, sahifani yangilang (F5).");
  });
});
