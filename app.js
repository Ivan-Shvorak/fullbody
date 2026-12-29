(function(){
"use strict";
const BASE = { id: "base", name: "Базова", days: window.PROGRAM }, BASE_EX = window.EX, MUSCLES = window.MUSCLES, FIGURES = window.FIGURES || {};
let P = [], EX = {}; /* дні поточної програми та всі вправи, див. refresh() */

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const toTop = () => { $("#main").scrollTop = 0; };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num = v => { if (v === "" || v == null) return NaN; const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) ? n : NaN; };
const fmt = v => { if (v === "" || v == null || !isFinite(v)) return ""; return String(Math.round(v * 100) / 100).replace(".", ","); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, "0");
const mmss = s => `${Math.floor(s / 60)}:${pad(Math.abs(s % 60))}`;
const dur = ms => { const m = Math.floor(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} год ${m % 60} хв` : `${m} хв`; };
const durClock = ms => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); return (h ? h + ":" + pad(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)) + ":" + pad(s % 60); };
const DOW = ["нд","пн","вт","ср","чт","пт","сб"];
const MON = ["січ","лют","бер","квіт","трав","черв","лип","серп","вер","жовт","лист","груд"];
const dateLabel = t => { const d = new Date(t); return `${DOW[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear() === new Date().getFullYear() ? "" : " " + d.getFullYear()}`; };
const isoDate = d => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const dayStart = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const e1rm = (w, r) => (!isFinite(w) || !isFinite(r) || r <= 0) ? 0 : (r === 1 ? w : w * (1 + r / 30));
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`; };
const workouts = n => plural(n, "тренування", "тренування", "тренувань");
const setTxt = (ex, x) => {
  const w = num(x.w), r = fmt(num(x.r));
  return (ex.bw ? (w > 0 ? `+${fmt(w)}×${r}` : r) : `${fmt(w)}×${r}`) + (isFinite(num(x.rir)) ? ` (RIR ${fmt(num(x.rir))})` : "");
};
const doneSets = e => e && e.sets ? e.sets.filter(x => x.done) : [];

/* ---------- state ---------- */
const LS_KEY = "fullbody_tracker_v1";
const emptyState = () => ({ settings: { sound: true }, sessions: [], active: null, programs: [], exs: [], current: null, draft: null, edit: null, deleted: {}, updatedAt: 0 });
let S = emptyState();
let view = "today";
const ui = { progEx: "bench", openHist: null, confirmDel: null, confirmReset: false, notes: {}, pick: null, progTab: "ex", weekOpen: null, ai: { m: 0, prog: true } };

const Local = {
  load() { try { const j = localStorage.getItem(LS_KEY); return j ? JSON.parse(j) : null; } catch (e) { return null; } },
  save() { try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { toast("Не вдалося зберегти дані"); } }
};

/* Перевірка записів з копії чи хмари: пошкоджений запис не має ламати апку */
const okId = x => !!x && typeof x === "object" && /^[\w-]+$/.test(x.id);
const isList = (l, f) => Array.isArray(l) && l.every(f);
const VALID = {
  sessions: x => okId(x) && isFinite(x.startedAt) && (!x.entries || (typeof x.entries === "object" && Object.values(x.entries).every(e => e && isList(e.sets, y => y && typeof y === "object")))),
  programs: x => okId(x) && typeof x.name === "string" && isList(x.days, d => okId(d) && typeof d.name === "string" && isList(d.blocks, b => b && isList(b.ex, e => typeof e === "string"))) && x.days.length > 0,
  exs: x => okId(x) && typeof x.name === "string" && x.sets > 0 && isList(x.reps, r => r > 0) && x.reps.length === 2 && x.inc > 0 && x.rest > 0
};

function save() {
  clearTimeout(saveT); saveT = null;
  /* інша вкладка могла зберегти новіше: об'єднуємо, а не перезаписуємо */
  const other = Local.load();
  if (other && other.updatedAt > S.updatedAt) {
    Object.assign(S, mergeData(S, other)); refresh();
    if (S.active && S.sessions.some(x => x.id === S.active.id)) S.active = null;
  }
  S.updatedAt = Math.max(Date.now(), S.updatedAt + 1); Local.save();
}
let saveT = null;
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(save, 150); }
function flushSave() { if (saveT) save(); }
function loadState(saved) {
  S = emptyState();
  if (saved && saved.settings) S = Object.assign(S, saved, { settings: Object.assign({}, S.settings, saved.settings) });
  Object.keys(VALID).forEach(k => { S[k] = Array.isArray(S[k]) ? S[k].filter(VALID[k]) : []; });
  if (S.edit && !VALID.sessions(S.edit)) S.edit = null;
  refresh();
}

/* ---------- programs & exercises ---------- */
/* S.programs і S.exs зберігають лише створене або змінене в апці; решта береться з data.js.
   Вправи не видаляються, лише ховаються, щоб історія завжди мала назви. */
const clone = x => JSON.parse(JSON.stringify(x));
function programs() {
  const own = S.programs.find(p => p.id === "base");
  const list = (own ? [own] : S.deleted.base ? [] : [BASE]).concat(S.programs.filter(p => p.id !== "base"));
  return list.length ? list : [BASE];
}
function curProgram() { const l = programs(); return l.find(p => S.current && p.id === S.current.id) || l[0]; }
function refresh() {
  EX = {};
  Object.keys(BASE_EX).forEach(id => { EX[id] = Object.assign({ id }, BASE_EX[id]); });
  S.exs.forEach(x => {
    const b = BASE_EX[x.id], e = EX[x.id] = Object.assign({}, b, x);
    /* збережене до поділу плечей на три дельти */
    if (b && (e.main === "shoulders" || (e.sup || []).includes("shoulders"))) { e.main = b.main; e.sup = b.sup; }
  });
  P = curProgram().days.map(d => {
    const blocks = d.blocks.map(b => ({ name: b.name, ex: b.ex.filter(id => EX[id]) })).filter(b => b.ex.length);
    return { id: d.id, name: d.name, blocks, ex: blocks.flatMap(b => b.ex) };
  });
  if (!EX[ui.progEx]) ui.progEx = "bench";
}
function upsert(list, x) { x.rev = Date.now(); const i = list.findIndex(y => y.id === x.id); if (i < 0) list.push(x); else list[i] = x; }
/* зберегти зміни програм або вправ і відправити в хмару */
function commit() { save(); refresh(); Sync.push(); }
const sessName = s => { const d = BASE.days.find(x => x.id === s.dayId); return s.name || (d ? d.name : s.dayId); };

/* Чернетка програми: заголовки груп і вправи йдуть одним списком, щоб їх можна було рухати */
function openDraft(p, isNew) {
  S.draft = { id: isNew ? uid() : p.id, isNew: !!isNew, name: p.name, days: p.days.map(d => ({
    id: isNew ? uid() : d.id, name: d.name, items: d.blocks.flatMap(b => (b.name ? [{ h: b.name }] : []).concat(b.ex.map(ex => ({ ex })))) })) };
  view = "edit"; save(); render(); toTop();
}
function saveDraft(sure) {
  const d = S.draft, days = [], empty = [];
  if (!d.name.trim()) { toast("Вкажи назву програми"); return; }
  if (!d.days.length) { toast("Додай хоча б одне тренування"); return; }
  for (const x of d.days) {
    if (!x.name.trim()) { toast("Вкажи назву кожного тренування"); return; }
    const blocks = [];
    x.items.forEach(it => {
      if (it.ex) { if (!blocks.length) blocks.push({ name: "", ex: [] }); blocks[blocks.length - 1].ex.push(it.ex); }
      else blocks.push({ name: it.h.trim(), ex: [] });
    });
    const full = blocks.filter(b => b.ex.length);
    blocks.forEach(b => { if (!b.ex.length && b.name) empty.push(esc(b.name)); });
    if (!full.length) { toast(`Додай вправи: ${x.name.trim()}`); return; }
    days.push({ id: x.id, name: x.name.trim(), blocks: full });
  }
  if (empty.length && !sure) { ask("Є порожні групи", `У них немає вправ, тому вони не збережуться: ${empty.join(", ")}`, "Зберегти без них", 'data-act="draftsaveyes"'); return; }
  upsert(S.programs, { id: d.id, name: d.name.trim(), days });
  if (d.isNew) S.current = { id: d.id, rev: Date.now() };
  S.draft = null; commit();
  view = "today"; render(); toTop(); toast("Програму збережено");
}
const exType = ex => ex.bw ? "bw" : ex.perHand ? "hand" : "std";
function pickSheet(di) {
  const used = new Set(S.draft.days[di].items.map(it => it.ex));
  const list = Object.values(EX).filter(x => !used.has(x.id)).sort((a, b) => !!a.hidden - !!b.hidden || a.name.localeCompare(b.name, "uk"));
  openSheet(`<h2 style="margin-top:0">Додати вправу</h2><button class="btn pri full" data-act="exnew" data-di="${di}">+ Своя вправа</button>
    <div style="margin-top:10px">${list.map(x => `<div class="edrow"><button class="nm ${x.hidden ? "mut" : ""}" data-act="pick" data-di="${di}" data-ex="${x.id}">${esc(x.name)}<div class="mut xs">${planTxt(x)}${x.hidden ? " · прихована" : ""}</div></button><button class="btn sm" data-act="exedit" data-ex="${x.id}">Змінити</button></div>`).join("")}</div>
    <button class="btn full" style="margin-top:16px" data-act="closeov">Закрити</button>`);
}
function exSheet(id, di) {
  const x = id ? EX[id] : { name: "", icon: "barbell", sets: 4, reps: [8, 12], rir: 3, rest: 120, inc: 2.5 };
  const locked = id && S.sessions.some(s => s.entries && doneSets(s.entries[id]).length);
  const inp = (k, l, v) => `<div class="field sp"><label class="mut sm" for="xf-${k}">${l}</label><input id="xf-${k}" inputmode="decimal" autocomplete="off" value="${v}"></div>`;
  const sel = (k, l, o, v, dis) => `<div class="field"><label class="mut sm" for="xf-${k}">${l}</label><select id="xf-${k}" ${dis ? "disabled" : ""}>${o.map(([a, b]) => `<option value="${a}" ${a === v ? "selected" : ""}>${b}</option>`).join("")}</select></div>`;
  openSheet(`<h2 style="margin-top:0">${id ? "Змінити вправу" : "Своя вправа"}</h2>
    <div class="field"><label class="mut sm" for="xf-name">Назва</label><input id="xf-name" autocomplete="off" value="${esc(x.name)}"></div>
    ${sel("type", "Як рахувати вагу", [["std", "Загальна вага"], ["hand", "Вага на одну руку"], ["bw", "Власна вага"]], exType(x), locked)}
    ${locked ? `<div class="mut xs">Не можна змінити: у вправи вже є історія.</div>` : ""}
    ${sel("main", "Основна група м'язів", [["", "Не вказано"]].concat(MUSCLES), x.main || "")}
    <div class="field"><span class="mut sm">Допоміжні групи</span><div class="chips">${MUSCLES.map(([m, n]) => `<button class="chip ${(x.sup || []).includes(m) ? "on" : ""}" aria-pressed="${(x.sup || []).includes(m)}" data-act="supt" data-m="${m}">${n}</button>`).join("")}</div></div>
    ${sel("icon", "Іконка", (FIGURES[id] ? [["fig", "Фігура вправи"]] : []).concat([["barbell", "Штанга"], ["dumbbell", "Гантелі"], ["cable", "Блок"], ["machine", "Тренажер"], ["pullup", "Турнік"]]), hasFig(x) ? "fig" : x.icon)}
    <div class="row">${inp("sets", "Підходи", x.sets)}${inp("rmin", "Повт. від", x.reps[0])}${inp("rmax", "Повт. до", x.reps[1])}</div>
    <div class="row">${inp("rir", "RIR", x.rir)}${inp("rest", "Відпоч., с", x.rest)}${inp("inc", "Крок, кг", fmt(x.inc))}</div>
    ${id ? `<div class="mut xs">Зміни діють в усіх програмах. Записи в історії не змінюються.</div>` : ""}
    <button class="btn pri full" style="margin-top:14px" data-act="exsave" data-ex="${id || ""}" data-di="${di == null ? "" : di}">Зберегти</button>
    ${id ? `<button class="btn full" style="margin-top:8px" data-act="exhide" data-ex="${id}">${x.hidden ? "Повернути у список" : "Приховати зі списку"}</button>` : ""}
    <button class="btn full" style="margin-top:8px" data-act="closeov">Скасувати</button>`, true);
}
function saveEx(id, di) {
  const v = k => $("#xf-" + k).value, n = k => num(v(k)), int = (k, a, b) => Number.isInteger(n(k)) && n(k) >= a && n(k) <= b;
  const name = v("name").trim();
  if (!name) { toast("Вкажи назву вправи"); return; }
  if (Object.values(EX).some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) { toast("Така вправа вже є"); return; }
  if (!int("sets", 1, 20)) { toast("Підходи: від 1 до 20"); return; }
  if (!int("rmin", 1, 200) || !int("rmax", 1, 200) || n("rmin") > n("rmax")) { toast("Перевір повторення"); return; }
  if (!int("rir", 0, 10)) { toast("RIR: від 0 до 10"); return; }
  if (!int("rest", 5, 1800)) { toast("Відпочинок: від 5 до 1800 секунд"); return; }
  if (!(n("inc") > 0)) { toast("Крок ваги має бути більшим за 0"); return; }
  const x = Object.assign({}, id ? EX[id] : { id: uid() }, { name, icon: v("icon") === "fig" ? EX[id].icon : v("icon"), noFig: !!FIGURES[id] && v("icon") !== "fig", sets: n("sets"), reps: [n("rmin"), n("rmax")], rir: n("rir"), rest: n("rest"), inc: n("inc"), main: v("main"), sup: [...document.querySelectorAll(".chip.on[data-m]")].map(b => b.dataset.m).filter(m => m !== v("main")), bw: v("type") === "bw", perHand: v("type") === "hand" });
  upsert(S.exs, x);
  if (di !== "" && S.draft) S.draft.days[+di].items.push({ ex: x.id });
  commit(); closeSheet(); render(); toast("Вправу збережено");
}

/* ---------- muscle load ---------- */
const setsN = n => Number.isInteger(n) ? plural(n, "підхід", "підходи", "підходів") : `${fmt(n)} підходу`;
/* основна група 1, допоміжна 0,5. Підходи за планом або, якщо в дня є n, фактичні: n[id вправи] */
function muscleLoad(days) {
  const by = {}, none = [];
  MUSCLES.forEach(([id]) => { by[id] = { sets: 0, ex: new Map() }; });
  days.forEach(d => d.ex.forEach(id => {
    const x = EX[id], sets = x ? (d.n ? d.n[id] : x.sets) : 0; if (!sets) return;
    if (!by[x.main]) { if (!none.includes(id)) none.push(id); return; }
    const add = (m, k) => { if (!by[m]) return; by[m].sets += sets * k; const o = by[m].ex.get(id) || { sets: 0, main: k === 1 }; o.sets += sets * k; by[m].ex.set(id, o); };
    add(x.main, 1);
    (x.sup || []).forEach(m => { if (m !== x.main) add(m, 0.5); });
  }));
  return { by, none };
}
function loadDays() {
  if (ui.load.id === "draft") return S.draft.days.map(d => ({ name: d.name, ex: d.items.filter(i => i.ex).map(i => i.ex) }));
  return (programs().find(p => p.id === ui.load.id) || curProgram()).days.map(d => ({ name: d.name, ex: d.blocks.flatMap(b => b.ex) }));
}
const byExercise = m => `<table class="mini">${[...m.ex].sort((a, b) => b[1].main - a[1].main || b[1].sets - a[1].sets).map(([x, o]) => `<tr><td>${esc(EX[x].name)}<div class="mut xs">${o.main ? "основна" : "допоміжна, × 0,5"}</div></td><td style="text-align:right">${setsN(o.sets)}</td></tr>`).join("")}</table>`;
const untagged = none => none.length ? `<div class="banner warn">Не враховано, бо не вказано групу м'язів. Натисни, щоб вказати:<div class="chips">${none.map(id => `<button class="chip" data-act="exedit" data-ex="${id}">${esc(EX[id].name)}</button>`).join("")}</div></div>` : "";
/* k-й період із 7 днів, рахуючи назад: 0 це сьогодні й шість днів до того */
function weekWindow(k) {
  const a = dayStart(Date.now()), b = new Date(a);
  a.setDate(a.getDate() - 6 - 7 * k); b.setDate(b.getDate() + 1 - 7 * k);
  return [a.getTime(), b.getTime()];
}
function weekLoad(k) {
  const [a, b] = weekWindow(k), list = finished().filter(s => s.startedAt >= a && s.startedAt < b);
  return Object.assign(muscleLoad(list.map(s => ({ ex: Object.keys(s.entries), n: Object.fromEntries(Object.entries(s.entries).map(([id, e]) => [id, doneSets(e).length])) }))), { count: list.length });
}
function weekView() {
  const W = [0, 1, 2, 3].map(weekLoad), max = Math.max(1, ...W.slice(0, 2).flatMap(w => Object.values(w.by).map(m => m.sets)));
  const range = k => { const [a, b] = weekWindow(k), z = new Date(b); z.setDate(z.getDate() - 1); const f = d => `${d.getDate()} ${MON[d.getMonth()]}`; return `${f(new Date(a))} – ${f(z)}`; };
  const rows = MUSCLES.map(([id, name]) => {
    const m = W[0].by[id], was = W[1].by[id].sets, open = ui.weekOpen === id;
    return `<button class="mus" data-act="weekopen" data-id="${id}" aria-expanded="${open}">
      <span class="row"><b class="sp">${name}</b><span class="mut sm">було ${fmt(was)}</span><b class="val">${fmt(m.sets)}</b></span>
      <span class="track"><span class="fill" style="width:${m.sets / max * 100}%"></span>${was ? `<span class="was" style="left:${was / max * 100}%"></span>` : ""}</span></button>
      ${open ? `${m.ex.size ? byExercise(m) : ""}<table class="mini" style="margin:6px 0 10px">${W.map((w, k) => `<tr><td class="mut">${range(k)}</td><td style="text-align:right">${setsN(w.by[id].sets)}</td></tr>`).join("")}</table>` : ""}`;
  }).join("");
  return `<div class="card"><h3>Останні 7 днів</h3><div class="mut sm">${range(0)}: ${workouts(W[0].count)}. Попередні 7 днів: ${W[1].count}.</div>
    <div class="mut sm" style="margin:6px 0">Лише виконані підходи. Основна група рахується за 1, допоміжна за 0,5. Біла риска: попередні 7 днів.</div>${rows}${untagged(W[0].none)}</div>`;
}
function loadSheet() {
  const L = ui.load, days = loadDays(), { by, none } = muscleLoad(L.day < 0 ? days : [days[L.day]]);
  const max = Math.max(1, ...Object.values(by).map(m => m.sets));
  const chip = (i, n) => `<button class="chip ${L.day === i ? "on" : ""}" aria-pressed="${L.day === i}" data-act="loadday" data-i="${i}">${esc(n)}</button>`;
  const rows = MUSCLES.map(([id, name]) => {
    const m = by[id], open = L.open === id && m.ex.size;
    return `<button class="mus" data-act="loadopen" data-id="${id}" aria-expanded="${!!open}" ${m.ex.size ? "" : "disabled"}>
      <span class="row"><b class="sp">${name}</b><span class="mut sm">${m.ex.size ? plural(m.ex.size, "вправа", "вправи", "вправ") : "немає"}</span><b class="val">${fmt(m.sets)}</b></span>
      <span class="track"><span class="fill" style="width:${m.sets / max * 100}%"></span></span></button>
      ${open ? byExercise(m) : ""}`;
  }).join("");
  const old = $(".sheet"), y = old ? old.scrollTop : 0;
  openSheet(`<h2 style="margin-top:0">Навантаження на м'язи</h2>
    <div class="mut sm">Підходи за планом${L.day < 0 ? ", якщо пройти кожне тренування програми один раз" : ""}. Основна група рахується за 1, допоміжна за 0,5.</div>
    <div class="chips">${chip(-1, "Уся програма")}${days.map((d, i) => chip(i, d.name || `Тренування ${i + 1}`)).join("")}</div>${rows}
    ${untagged(none)}
    <button class="btn full" style="margin-top:16px" data-act="closeov">Закрити</button>`);
  $(".sheet").scrollTop = y;
}

/* ---------- cloud sync ---------- */
/* Історія лежить одним файлом у приватному репозиторії. Токен зберігається окремо від S, тому не потрапляє в копії. */
const SYNC_KEY = "fullbody_sync_v1", SYNC_REPO = "Ivan-Shvorak/fullbody-data", SYNC_FILE = "fullbody.json";
const syncErr = (msg, auth) => Object.assign(new Error(msg), { ui: msg, auth });
const b64enc = txt => { let b = ""; new TextEncoder().encode(txt).forEach(c => { b += String.fromCharCode(c); }); return btoa(b); };
const b64dec = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, "")), c => c.charCodeAt(0)));
/* Об'єднання за id: новіша версія запису перемагає, видалене не повертається */
function mergeData(a, b) {
  const deleted = Object.assign({}, a.deleted);
  Object.entries(b.deleted || {}).forEach(([id, t]) => { deleted[id] = Math.max(deleted[id] || 0, t); });
  const merge = k => {
    const map = new Map();
    (a[k] || []).concat(b[k] || []).forEach(s => {
      if (!s || !s.id || (deleted[s.id] || 0) > (s.rev || 0)) return;
      const old = map.get(s.id);
      if (!old || (s.rev || 0) > (old.rev || 0)) map.set(s.id, s);
    });
    return [...map.values()].sort((x, y) => (x.startedAt || 0) - (y.startedAt || 0) || (x.id < y.id ? -1 : 1));
  };
  const current = b.current && (!a.current || b.current.rev > a.current.rev) ? b.current : a.current || null;
  return { deleted, sessions: merge("sessions"), programs: merge("programs"), exs: merge("exs"), current };
}
const lines = l => `[\n${l.map(x => JSON.stringify(x)).join(",\n")}\n]`;
const cloudText = d => `{"app":"fullbody","v":1,"deleted":${JSON.stringify(Object.fromEntries(Object.entries(d.deleted).sort()))},"current":${JSON.stringify(d.current)},"programs":${lines(d.programs)},"exs":${lines(d.exs)},"sessions":${lines(d.sessions)}}\n`;

const Sync = {
  cfg: null, busy: false,
  load() { try { this.cfg = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch (e) { this.cfg = null; } },
  store() { try { if (this.cfg) localStorage.setItem(SYNC_KEY, JSON.stringify(this.cfg)); else localStorage.removeItem(SYNC_KEY); } catch (e) {} },
  async api(token, path, opt) {
    let r;
    try { r = await fetch("https://api.github.com" + path, Object.assign({ cache: "no-store" }, opt, { headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" } })); }
    catch (e) { throw syncErr("Немає зв'язку. Відправлю пізніше."); }
    if (r.status === 401) throw syncErr("Токен недійсний або прострочений. Встав новий.", true);
    if (r.status === 403 && r.headers.get("x-ratelimit-remaining") !== "0") throw syncErr("Токену бракує прав. Потрібно Contents: Read and write.", true);
    return r;
  },
  async connect(token) {
    const r = await this.api(token, `/repos/${SYNC_REPO}`);
    if (r.status === 404) throw syncErr(`Репозиторій ${SYNC_REPO} не знайдено, або токен не має до нього доступу.`, true);
    if (!r.ok) throw syncErr(`GitHub відповів помилкою ${r.status}. Спробуй пізніше.`);
    if (!(await r.json()).private) throw syncErr("Цей репозиторій публічний. Зроби його приватним.", true);
    this.cfg = { token, dirty: true, last: 0, err: "", auth: false }; this.store();
  },
  disconnect() { this.cfg = null; this.store(); },
  /* локальні дані змінилися */
  push() { if (this.cfg) { this.cfg.dirty = true; this.store(); this.run(); } },
  /* повертає true, якщо все відправлено */
  async run() {
    if (!this.cfg || this.busy) return false;
    const c = this.cfg; let ok = false;
    this.busy = true; drawSync();
    try {
      for (let i = 0; i < 4 && this.cfg === c; i++) if (await this.once(c) && !c.dirty) { ok = true; break; }
      if (!ok) throw syncErr("Не вдалося узгодити дані. Спробую пізніше.");
      c.last = Date.now(); c.err = ""; c.auth = false;
    } catch (e) { ok = false; c.dirty = true; c.err = e.ui || "Не вдалося синхронізувати."; c.auth = !!e.auth; }
    this.busy = false;
    if (this.cfg === c) this.store();
    else if (this.cfg) this.run();
    drawSync();
    if (view === "today") render();
    return ok;
  },
  async once(c) {
    const url = `/repos/${SYNC_REPO}/contents/${SYNC_FILE}`;
    const r = await this.api(c.token, url);
    let sha, txt = "", remote = { sessions: [], deleted: {} };
    if (r.ok) {
      const j = await r.json(); sha = j.sha;
      let body = j.content;
      if (!body && j.size) { /* файли понад 1 МБ GitHub віддає лише як blob */
        const b = await this.api(c.token, `/repos/${SYNC_REPO}/git/blobs/${sha}`);
        if (!b.ok) throw syncErr(`GitHub відповів помилкою ${b.status}. Спробую пізніше.`);
        body = (await b.json()).content;
      }
      try { txt = b64dec(body); remote = JSON.parse(txt); } catch (e) { remote = null; }
      if (!remote || !Array.isArray(remote.sessions) || !Object.keys(VALID).every(k => !remote[k] || isList(remote[k], VALID[k]))) throw syncErr(`Файл ${SYNC_FILE} у хмарі пошкоджено. Я його не перезаписую.`, true);
    } else if (r.status !== 404) throw syncErr(`GitHub відповів помилкою ${r.status}. Спробую пізніше.`);
    if (this.cfg !== c) return false;
    const snap = () => JSON.stringify([S.sessions, S.programs, S.exs, S.current]);
    const before = snap(), m = mergeData(S, remote);
    Object.assign(S, m); save(); refresh();
    if (snap() !== before && ["today", "history", "progress", "programs"].includes(view)) render();
    c.dirty = false;
    const out = cloudText(m);
    if (out === txt) return true;
    const p = await this.api(c.token, url, { method: "PUT", body: JSON.stringify({ message: workouts(m.sessions.length), content: b64enc(out), sha }) });
    if (p.ok) return true;
    if (p.status === 409 || p.status === 422) return false; /* файл змінився з іншого пристрою: читаємо знову */
    if (p.status === 404) throw syncErr(`Токен не має доступу до ${SYNC_REPO}.`, true);
    throw syncErr(`GitHub відповів помилкою ${p.status}. Спробую пізніше.`);
  }
};
function syncTxt() {
  const c = Sync.cfg; if (!c) return "";
  if (Sync.busy) return "Синхронізую…";
  if (c.err) return c.err;
  if (!c.last) return "Ще не синхронізовано";
  const d = new Date(c.last); return `Синхронізовано: ${dateLabel(c.last)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function drawSync() { document.querySelectorAll("[data-syncst]").forEach(el => { el.textContent = syncTxt(); }); }
function syncIfPending() { if (Sync.cfg && Sync.cfg.dirty && !Sync.cfg.auth) Sync.run(); }

/* ---------- program logic ---------- */
const repsTxt = ex => ex.reps[0] === ex.reps[1] ? `${ex.reps[0]}` : `${ex.reps[0]}-${ex.reps[1]}`;
const planTxt = ex => `${ex.sets} × ${repsTxt(ex)}`;
function finished() { return S.sessions.filter(s => s.finishedAt && s.entries).sort((a, b) => b.startedAt - a.startedAt); }
function lastEntry(exId) {
  for (const s of finished()) if (doneSets(s.entries[exId]).length) return s.entries[exId];
  return null;
}
/* Вага на сьогодні: росте, коли всі підходи на верхній межі повторів і запас не менший за цільовий */
function suggest(ex) {
  const done = doneSets(lastEntry(ex.id)).filter(x => isFinite(num(x.w)));
  if (!done.length) return { w: ex.bw ? 0 : "", why: "start" };
  const cnt = {}; done.forEach(x => { const v = num(x.w); cnt[v] = (cnt[v] || 0) + 1; });
  const top = Math.max(...Object.values(cnt));
  const lw = Math.max(...Object.keys(cnt).filter(k => cnt[k] === top).map(Number));
  const at = done.filter(x => num(x.w) >= lw);
  if (at.length >= ex.sets && at.every(x => num(x.r) >= ex.reps[1])) {
    if (at.some(x => num(x.rir) < ex.rir)) return { w: lw, why: "rir" };
    return { w: lw + ex.inc, why: "up" };
  }
  return { w: lw, why: at.some(x => num(x.r) < ex.reps[0]) ? "miss" : "same" };
}
function dayOf(id) { return P.find(d => d.id === id); }
function nextDay() {
  const last = finished().find(s => dayOf(s.dayId));
  return last ? P[(P.indexOf(dayOf(last.dayId)) + 1) % P.length] : P[0];
}

/* ---------- workout actions ---------- */
function startWorkout(dayId) {
  if (S.active) { view = "workout"; render(); return; }
  const entries = {};
  const day = dayOf(dayId);
  day.ex.forEach(id => {
    const w = suggest(EX[id]).w;
    entries[id] = { note: "", sets: Array.from({ length: EX[id].sets }, () => ({ w, r: "", rir: "", done: false })) };
  });
  S.active = { id: uid(), dayId, name: day.name, blocks: clone(day.blocks), startedAt: Date.now(), entries };
  view = "workout"; save(); render(); toTop();
}
/* що не так із підходом; порожній рядок означає, що все гаразд */
function setError(x) {
  const w = num(x.w), r = num(x.r), rir = num(x.rir);
  if (!isFinite(w)) return "Вкажи вагу";
  if (w < 0 || w > 1000) return "Вага: від 0 до 1000 кг";
  if (!isFinite(r)) return "Вкажи повтори";
  if (!Number.isInteger(r) || r < 1 || r > 200) return "Повтори: ціле число від 1 до 200";
  if (isFinite(rir) && (rir < 0 || rir > 10)) return "RIR: від 0 до 10";
  return "";
}
function toggleSet(exId, i) {
  const ex = EX[exId], st = S.active.entries[exId].sets[i];
  unlockAudio();
  if (st.done) { st.done = false; if (rest && rest.set === exId + i) setRest(null); save(); render(); return; }
  if (ex.bw && !isFinite(num(st.w))) st.w = 0;
  const err = setError(st);
  if (err) { toast(err); return; }
  st.done = true; S.active.lastAt = Date.now();
  S.active.entries[exId].sets.forEach((x, j) => { if (j > i && !x.done && x.w === "") x.w = st.w; });
  save(); render();
  /* після останнього підходу відпочивати нема перед чим */
  if (Object.values(S.active.entries).every(e => e.sets.every(x => x.done))) setRest(null);
  else setRest({ end: Date.now() + ex.rest * 1000, total: ex.rest, name: ex.name, set: exId + i, beeped: false });
}
/* заміна лише на сьогодні: програма не змінюється, виконані підходи старої вправи лишаються */
function swapSheet(id) {
  const a = S.active, main = EX[id].main, done = doneSets(a.entries[id]).length;
  const list = Object.values(EX).filter(x => !a.entries[x.id] && !x.hidden).sort((x, y) => x.name.localeCompare(y.name, "uk"));
  const row = x => `<div class="edrow"><button class="nm" data-act="swapto" data-ex="${id}" data-to="${x.id}">${esc(x.name)}<div class="mut xs">${planTxt(x)}</div></button></div>`;
  const same = list.filter(x => main && x.main === main), other = list.filter(x => !same.includes(x));
  openSheet(`<h2 style="margin-top:0">Замінити вправу</h2><div class="mut sm">${esc(EX[id].name)}. Лише на сьогодні, програма не зміниться.${done ? ` Уже виконане (${setsN(done)}) залишиться в тренуванні.` : ""}</div>
    ${same.length ? `<h3 style="margin-top:16px">Та сама група м'язів</h3>${same.map(row).join("")}` : ""}
    ${other.length ? `<h3 style="margin-top:16px">${same.length ? "Інші вправи" : "Вправи"}</h3>${other.map(row).join("")}` : ""}
    ${list.length ? "" : `<div class="card mut">Усі вправи вже є в тренуванні. Свою можна створити в «Програмах».</div>`}
    <button class="btn full" style="margin-top:16px" data-act="closeov">Закрити</button>`);
}
function swapEx(id, to) {
  const a = S.active, e = a.entries[id], done = doneSets(e), w = suggest(EX[to]).w;
  const n = done.length ? Math.max(1, e.sets.length - done.length) : EX[to].sets;
  a.entries[to] = { note: done.length ? "" : e.note, sets: Array.from({ length: n }, () => ({ w, r: "", rir: "", done: false })) };
  if (done.length) e.sets = done; else delete a.entries[id];
  if (rest && rest.set.startsWith(id)) rest.set = "";
  a.blocks.forEach(b => { b.ex = b.ex.flatMap(x => x !== id ? [x] : done.length ? [id, to] : [to]); });
  /* порядок в історії такий самий, як на екрані */
  a.entries = Object.fromEntries(a.blocks.flatMap(b => b.ex).map(x => [x, a.entries[x]]));
  delete ui.notes[id];
  save(); closeSheet(); render(); toast(`Замінено на: ${EX[to].name}`);
}
function addSet(exId) {
  const e = S.active.entries[exId]; const last = e.sets[e.sets.length - 1] || { w: "" };
  e.sets.push({ w: last.w, r: "", rir: "", done: false }); save(); render();
}
function delSet(exId, sure) {
  const e = S.active.entries[exId]; if (e.sets.length <= 1) return;
  const x = e.sets[e.sets.length - 1];
  if (!sure && x.done) { ask("Видалити виконаний підхід?", `${esc(EX[exId].name)}, підхід ${e.sets.length}: ${setTxt(EX[exId], x)}`, "Видалити", `data-act="delsetyes" data-ex="${exId}"`); return; }
  if (rest && rest.set === exId + (e.sets.length - 1)) setRest(null);
  e.sets.pop(); save(); render();
}
function computeSummary(a, noPr) {
  let sets = 0, vol = 0; const prs = [];
  Object.entries(a.entries).forEach(([id, e]) => {
    const ex = EX[id]; if (!ex || !e.sets) return;
    const done = e.sets.filter(x => x.done); sets += done.length;
    if (ex.bw) return;
    done.forEach(x => { vol += (num(x.w) || 0) * (num(x.r) || 0) * (ex.perHand ? 2 : 1); });
    if (noPr) return;
    const best = Math.max(0, ...done.map(x => e1rm(num(x.w), num(x.r))));
    let prev = 0;
    finished().forEach(s => { if (s.id !== a.id && s.startedAt < a.startedAt) doneSets(s.entries[id]).forEach(x => { prev = Math.max(prev, e1rm(num(x.w), num(x.r))); }); });
    if (best > 0 && prev > 0 && best > prev + 0.01) prs.push({ id, best, prev });
  });
  return { sets, vol, prs, ms: (a.finishedAt || Date.now()) - a.startedAt };
}
function emptySheet() { openSheet(`<h2 style="margin-top:0">Немає виконаних підходів</h2><div class="mut">Зберігати нічого. Познач галочкою хоча б один підхід або скасуй тренування.</div><div class="row" style="margin-top:16px"><button class="btn sp" data-act="closeov">Назад</button><button class="btn bad sp" data-act="cancelyes">Скасувати</button></div>`); }
function finishWorkout() {
  const a = S.active; if (!a) return;
  Object.values(a.entries).forEach(e => e.sets.forEach(x => { if (x.done && setError(x)) x.done = false; }));
  if (!Object.values(a.entries).some(e => doneSets(e).length)) { emptySheet(); return; }
  /* забуте тренування: рахуємо до останнього підходу */
  const late = a.lastAt && Date.now() - a.lastAt > 36e5;
  a.finishedAt = late ? Math.max(a.lastAt, a.startedAt) : Date.now(); delete a.blocks; delete a.lastAt; ui.pick = null; ui.notes = {};
  S.sessions.push(a); S.active = null; setRest(null);
  save(); Sync.push();
  view = "today"; render(); toTop();
  showSummary(a, late);
}
function cancelWorkout() { S.active = null; ui.notes = {}; setRest(null); save(); view = "today"; render(); }

/* ---------- rest timer & sound ---------- */
let rest = null, actx = null;
function unlockAudio() { try { if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (C) actx = new C(); } if (actx && actx.state !== "running") actx.resume(); } catch (e) {} }
function beep() {
  if (!S.settings.sound || !actx) return;
  try {
    [0, 0.25, 0.5].forEach(t => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.0001, actx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.4, actx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.18);
      o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.2);
    });
  } catch (e) {}
}
/* таймер зберігається, щоб пережити перезапуск апки */
const REST_KEY = "fullbody_rest_v1", REST_OVER = 15;
function setRest(r) {
  rest = r;
  try { if (r) localStorage.setItem(REST_KEY, JSON.stringify(r)); else localStorage.removeItem(REST_KEY); } catch (e) {}
  drawRest(true);
}
function addRest(sec) {
  if (!rest) return;
  const left = Math.max(0, rest.end - Date.now()) + sec * 1000;
  if (left <= 0) { setRest(null); return; }
  setRest(Object.assign(rest, { end: Date.now() + left, total: Math.max(rest.total, Math.ceil(left / 1000)), beeped: false }));
}
function drawRest(rebuild) {
  const box = $("#restbox");
  if (!rest) { box.innerHTML = ""; return; }
  const left = Math.ceil((rest.end - Date.now()) / 1000);
  if (left <= 0 && !rest.beeped) { rest.beeped = true; if (left > -3) { beep(); try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {} } }
  if (left <= -REST_OVER) { setRest(null); return; }
  const over = left <= 0;
  if (rebuild || !box.firstChild) {
    box.innerHTML = `<div class="rest"><div class="t" id="rt"></div><div class="sp sm"><div id="rl"></div><div class="xs" style="opacity:.85">${esc(rest.name)}</div></div><button data-act="rest-">−15</button><button data-act="rest+">+15</button><button data-act="restx" aria-label="Закрити">✕</button><div class="bar" id="rb"></div></div>`;
  }
  box.firstChild.classList.toggle("over", over);
  $("#rt").textContent = over ? "Час!" : mmss(left);
  $("#rl").textContent = over ? "Наступний підхід" : "Відпочинок";
  $("#rb").style.width = (over ? 100 : Math.min(100, (1 - left / rest.total) * 100)) + "%";
}
setInterval(() => {
  if (rest) drawRest();
  if (view === "workout" && S.active) { const el = $("#elapsed"); if (el) el.textContent = durClock(Date.now() - S.active.startedAt); }
}, 250);

/* ---------- UI bits ---------- */
function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), Math.max(2200, msg.length * 70));
}
/* form: клік повз вікно його не закриває, щоб не втратити введене */
function openSheet(html, form) {
  $("#ovbox").innerHTML = `<div class="ov" ${form ? "" : 'data-act="closeov"'}><div class="sheet" data-stop="1"><div class="grab"></div>${html}</div></div>`;
}
function ask(title, body, yes, attrs) { openSheet(`<h2 style="margin-top:0">${title}</h2><div class="mut">${body}</div><div class="row" style="margin-top:16px"><button class="btn sp" data-act="closeov">Назад</button><button class="btn bad sp" ${attrs}>${yes}</button></div>`); }
function closeSheet() { $("#ovbox").innerHTML = ""; }
const ICON = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/></svg>',
  programs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4M9 10h6M9 14h6"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19h16M6 16l4-5 3 3 5-7"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
};
function renderTabs() {
  const t = [["today", "Тренування"], ["programs", "Програми"], ["history", "Історія"], ["progress", "Прогрес"], ["settings", "Налаштування"]];
  const cur = view === "workout" ? "today" : view === "edit" ? "programs" : view === "hedit" ? "history" : view;
  $("#tabs").innerHTML = t.map(([k, l]) => `<button class="${cur === k ? "on" : ""}" data-act="tab" data-v="${k}">${ICON[k]}<span>${l}</span></button>`).join("");
}
const svg = p => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const EXICON = {
  barbell: svg('<path d="M4 24h40M12 13v22M18 17v14M36 13v22M30 17v14"/>'),
  dumbbell: svg('<g transform="rotate(-35 24 24)"><path d="M17 24h14"/><rect x="11" y="15" width="6" height="18" rx="2"/><rect x="31" y="15" width="6" height="18" rx="2"/><path d="M6 20v8M42 20v8"/></g>'),
  cable: svg('<path d="M10 42V6h22"/><circle cx="32" cy="10" r="4"/><path d="M32 14v14M24 34l8-6 8 6M24 34h16M5 42h12"/>'),
  machine: svg('<path d="M8 42h32M12 42V10h12v32M12 17h12M12 24h12M12 31h12M24 14h12v12"/><circle cx="36" cy="30" r="4"/>'),
  pullup: svg('<path d="M6 8h36M10 8v34M38 8v34M18 8l3 11M30 8l-3 11"/><circle cx="24" cy="17" r="3.5"/><path d="M21 23h6v10M21 23v10l-1 7M27 33l1 7"/>')
};
function figure(o) {
  const disc = (o.r || []).map(([x, y, r]) => `<circle class="e" cx="${x}" cy="${y}" r="${r}"/>`).join("");
  const db = (o.d || []).map(([x, y, a]) => `<g transform="translate(${x} ${y}) rotate(${a})"><path class="e" d="M-5 0H5"/><path class="p" d="M-6 -4V4M6 -4V4"/></g>`).join("");
  return `<svg class="fig" viewBox="0 0 64 64" aria-hidden="true">${o.e ? `<path class="e" d="${o.e}"/>` : ""}${disc}<path class="b" d="${o.b}"/><path class="m" d="${o.m}"/>${db}<circle class="h" cx="${o.h[0]}" cy="${o.h[1]}" r="5.5"/></svg>`;
}
/* noFig: для стандартної вправи вибрано просту іконку замість фігури */
const hasFig = ex => !!FIGURES[ex.id] && !ex.noFig;
const thumb = ex => `<div class="thumb">${hasFig(ex) ? figure(FIGURES[ex.id]) : EXICON[ex.icon] || ""}</div>`;

/* ---------- views ---------- */
function vToday() {
  const next = nextDay();
  let h = `<h1>Тренування</h1><div class="mut sm">Програма: ${esc(curProgram().name)}</div>`;
  if (Sync.cfg && Sync.cfg.auth) h += `<div class="banner warn">Історія не зберігається в хмару. ${esc(Sync.cfg.err)}</div>`;
  if (S.active) h += `<div class="card today"><div class="row"><div class="sp"><h3>${esc(sessName(S.active))}</h3><div class="mut sm">Триває ${dur(Date.now() - S.active.startedAt)}</div></div><button class="btn pri" data-act="resume">Продовжити</button></div></div>`;
  else h += `<div class="mut sm">Наступне за чергою: ${esc(next.name)}</div>`;
  P.forEach(d => {
    const last = finished().find(s => s.dayId === d.id), hot = d === (dayOf(ui.pick) || next) && !S.active;
    h += `<div class="card daycard ${hot ? "today" : ""}" data-act="pickday" data-d="${d.id}"><h3>${esc(d.name)}</h3><div class="mut sm">${last ? "Востаннє " + dateLabel(last.startedAt) : "Ще не було"}</div>
      ${d.blocks.map(b => `${b.name ? `<div class="blk">${esc(b.name)}</div>` : ""}<ul class="exlist">${b.ex.map(id => `<li><span>${esc(EX[id].name)}</span><span class="plan">${planTxt(EX[id])}</span></li>`).join("")}</ul>`).join("")}
      <button class="btn ${hot ? "pri" : ""} full" data-act="start" data-d="${d.id}" ${S.active ? "disabled" : ""}>Почати</button></div>`;
  });
  return h;
}
function sugLine(ex) {
  const sg = suggest(ex);
  const kg = ex.bw ? (sg.w > 0 ? `+${fmt(sg.w)} кг` : "власна вага") : `${fmt(sg.w)} кг${ex.perHand ? " у кожній руці" : ""}`;
  const txt = {
    start: ex.bw ? `Почни з власною вагою, ціль: ${repsTxt(ex)} повторів.` : `Підбери вагу на ${repsTxt(ex)} повторів, щоб у запасі лишалося ${ex.rir}.`,
    up: `Минулого разу в усіх підходах було ${ex.reps[1]} або більше повторів. Сьогодні: <b>${kg}</b>.`,
    rir: `Повтори є, але запас був менший за ${ex.rir}. Лиши <b>${kg}</b>.`,
    miss: `Минулого разу було менше ${ex.reps[0]} повторів. Лиши <b>${kg}</b> або трохи зменш.`,
    same: `Сьогодні: <b>${kg}</b>. Коли всі підходи будуть по ${ex.reps[1]} з RIR ${ex.rir}, додай вагу.`
  }[sg.why];
  return `<div class="sug ${sg.why === "up" ? "up" : ""}">${txt}</div>`;
}
function exCard(id) {
  const ex = EX[id], e = S.active.entries[id], L = lastEntry(id);
  const inp = (s, i, f, ph, mode, label) => `<td><input inputmode="${mode}" value="${esc(fmt(num(s[f])))}" placeholder="${ph}" data-ex="${id}" data-i="${i}" data-f="${f}" aria-label="${label}"></td>`;
  const rows = e.sets.map((s, i) => {
    const p = L && L.sets[i];
    const prev = p && p.done ? setTxt(ex, { w: p.w, r: p.r }) + (isFinite(num(p.rir)) ? `<div class="xs">RIR ${fmt(num(p.rir))}</div>` : "") : "–";
    return `<tr class="${s.done ? "done" : ""}"><td class="n">${i + 1}</td><td class="prev">${prev}</td>
      ${inp(s, i, "w", "", "decimal", "вага")}${inp(s, i, "r", repsTxt(ex), "numeric", "повтори")}${inp(s, i, "rir", ex.rir, "numeric", "RIR, повтори в запасі")}
      <td><button class="chk" data-act="set" data-ex="${id}" data-i="${i}" aria-label="підхід виконано">${ICON.check}</button></td></tr>`;
  }).join("");
  const noteOpen = ui.notes[id] || e.note;
  return `<div class="ex" id="ex-${id}">
    <div class="top">${thumb(ex)}<div class="sp"><button class="ttl" data-act="info" data-ex="${id}">${esc(ex.name)}</button>
      <div class="meta">${ex.hint ? esc(ex.hint) + " · " : ""}${planTxt(ex)} · RIR ${ex.rir} · відпочинок ${mmss(ex.rest)}</div></div></div>
    ${sugLine(ex)}
    <table class="sets"><tr><th>#</th><th>Минулого</th><th>${ex.bw ? "+Кг" : ex.perHand ? "Кг/рука" : "Кг"}</th><th>Повт</th><th>RIR</th><th>✓</th></tr>${rows}</table>
    ${noteOpen ? `<div style="padding:0 12px"><textarea class="note" placeholder="Нотатка: хват, самопочуття…" data-ex="${id}" data-f="note">${esc(e.note)}</textarea></div>` : ""}
    <div class="exfoot"><button class="btn sm" data-act="addset" data-ex="${id}">+ Підхід</button><button class="btn sm" data-act="delset" data-ex="${id}">− Підхід</button>${noteOpen ? "" : `<button class="btn sm" data-act="note" data-ex="${id}">Нотатка</button>`}<button class="btn sm" data-act="swap" data-ex="${id}">Замінити</button></div></div>`;
}
function vWorkout() {
  const a = S.active; if (!a) { view = "today"; return vToday(); }
  let h = `<div class="whead"><div class="row"><div class="sp"><div style="font-weight:700">${esc(sessName(a))}</div><div class="mut xs"><span id="elapsed">${durClock(Date.now() - a.startedAt)}</span></div></div>
    <button class="btn ok sm" data-act="finish">Завершити</button></div></div>`;
  a.blocks.forEach(b => { h += (b.name ? `<h2>${esc(b.name)}</h2>` : "") + b.ex.map(exCard).join(""); });
  h += `<div style="margin:18px 0"><button class="btn bad full" data-act="cancel">Скасувати тренування</button></div>`;
  return h;
}
function infoSheet(id) {
  const ex = EX[id];
  const hist = finished().filter(s => doneSets(s.entries[id]).length).slice(0, 8);
  openSheet(`<h2 style="margin-top:0">${esc(ex.name)}</h2><span class="pill acc">${planTxt(ex)}</span> <span class="pill">RIR ${ex.rir}</span>
    <h3 style="margin-top:16px">Історія</h3>${hist.length ? `<table class="mini">${hist.map(s => `<tr><td class="mut">${dateLabel(s.startedAt)}</td><td>${doneSets(s.entries[id]).map(x => setTxt(ex, x)).join(", ")}</td></tr>`).join("")}</table>` : `<div class="mut sm">Ще немає записів.</div>`}
    <button class="btn full" style="margin-top:16px" data-act="closeov">Закрити</button>`);
}
function showSummary(a, late) {
  const sm = computeSummary(a);
  let h = `<h2 style="margin-top:0">Тренування завершено 🎉</h2><div class="mut">${esc(sessName(a))} · ${dateLabel(a.startedAt)}</div>
    <div class="kv" style="margin-top:14px"><span class="mut">Тривалість</span><b>${dur(sm.ms)}</b><span class="mut">Підходів</span><b>${sm.sets}</b><span class="mut">Тоннаж</span><b>${Math.round(sm.vol).toLocaleString("uk-UA")} кг</b></div>`;
  if (late) h += `<div class="mut sm" style="margin-top:8px">Тривалість пораховано до останнього підходу.</div>`;
  if (sm.prs.length) h += `<h3 style="margin-top:16px">Нові рекорди</h3><ul>${sm.prs.map(p => `<li><span class="pr">🏆 ${esc(EX[p.id].name)}</span>: розрахунковий максимум ${fmt(Math.round(p.best * 10) / 10)} кг (було ${fmt(Math.round(p.prev * 10) / 10)})</li>`).join("")}</ul>`;
  if (Sync.cfg) h += `<div class="mut sm" style="margin-top:14px" data-syncst="1">${esc(syncTxt())}</div>`;
  h += `<button class="btn pri full" style="margin-top:16px" data-act="closeov">Готово</button>`;
  openSheet(h);
}
/* ---------- edit a finished workout ---------- */
function openHistEdit(id) {
  const x = clone(S.sessions.find(s => s.id === id));
  Object.values(x.entries).forEach(e => { e.sets = doneSets(e); });
  S.edit = x; view = "hedit"; save(); render(); toTop();
}
function vHistEdit() {
  const x = S.edit; if (!x) { view = "history"; return vHistory(); }
  const inp = (id, i, f, v, mode, label) => `<td><input inputmode="${mode}" value="${esc(fmt(num(v)))}" data-ex="${id}" data-i="${i}" data-hf="${f}" aria-label="${label}"></td>`;
  let h = `<h1>Редагування</h1><div class="mut sm">${esc(sessName(x))} · ${dateLabel(x.startedAt)}</div>`;
  Object.entries(x.entries).forEach(([id, e]) => {
    const ex = EX[id]; if (!ex) return;
    h += `<div class="ex" id="hx-${id}"><div class="top">${thumb(ex)}<div class="sp"><div class="ttl">${esc(ex.name)}</div></div></div>
      ${e.sets.length ? `<table class="sets"><tr><th>#</th><th>${ex.bw ? "+Кг" : ex.perHand ? "Кг/рука" : "Кг"}</th><th>Повт</th><th>RIR</th><th></th></tr>${e.sets.map((s, i) => `<tr><td class="n">${i + 1}</td>${inp(id, i, "w", s.w, "decimal", "вага")}${inp(id, i, "r", s.r, "numeric", "повтори")}${inp(id, i, "rir", s.rir, "numeric", "RIR, повтори в запасі")}<td><button class="chk" data-act="hdel" data-ex="${id}" data-i="${i}" aria-label="видалити підхід">✕</button></td></tr>`).join("")}</table>` : `<div class="mut sm" style="padding:0 12px">Пропущено</div>`}
      <div style="padding:0 12px"><textarea class="note" placeholder="Нотатка" data-ex="${id}" data-hf="note">${esc(e.note)}</textarea></div>
      <div class="exfoot"><button class="btn sm" data-act="hadd" data-ex="${id}">+ Підхід</button></div></div>`;
  });
  return h + `<div class="row" style="margin-top:16px"><button class="btn sp" data-act="hcancel">Скасувати</button><button class="btn ok sp" data-act="hsave">Зберегти</button></div>`;
}
function saveHistEdit() {
  const x = S.edit; let n = 0;
  for (const [id, e] of Object.entries(x.entries)) {
    for (let i = 0; i < e.sets.length; i++) {
      const s = e.sets[i];
      if (!EX[id]) { n++; continue; }
      if (EX[id].bw && !isFinite(num(s.w))) s.w = 0;
      const err = setError(s);
      if (err) { toast(`${EX[id].name}, підхід ${i + 1}. ${err}`); const el = $("#hx-" + id); if (el) el.scrollIntoView({ block: "center" }); return; }
      n++;
    }
  }
  if (!n) { toast("Не лишилося жодного підходу. Таке тренування краще видалити"); return; }
  upsert(S.sessions, x); S.edit = null; save(); Sync.push();
  view = "history"; ui.openHist = x.id; render(); toast("Зміни збережено");
}

/* ---------- text for AI ---------- */
const PERIODS = [[0, "Весь час"], [1, "Місяць"], [3, "Квартал"], [6, "Півроку"], [12, "Рік"]];
const dmy = t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
function monthsAgo(n) {
  const d = dayStart(Date.now()), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() - n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}
/* сусідні підходи з однаковою вагою пишемо разом: 80 кг × 5@3, 5@2 */
function shortSets(ex, sets) {
  const out = [];
  sets.forEach(x => {
    const w = num(x.w) || 0, rir = num(x.rir), r = fmt(num(x.r)) + (isFinite(rir) ? "@" + fmt(rir) : "");
    const last = out[out.length - 1];
    if (last && last.w === w) last.r.push(r); else out.push({ w, r: [r] });
  });
  return out.map(g => `${ex.bw ? (g.w > 0 ? `власна вага +${fmt(g.w)} кг` : "власна вага") : `${fmt(g.w)} кг`} × ${g.r.join(", ")}`).join("; ");
}
const aiSessions = () => { const from = ui.ai.m ? monthsAgo(ui.ai.m) : 0; return finished().filter(s => s.startedAt >= from).reverse(); };
function aiText() {
  const list = aiSessions(), one = t => String(t).replace(/\s+/g, " ").trim(), used = new Set();
  const body = list.map(s => {
    const rows = Object.entries(s.entries).map(([id, e]) => {
      const ex = EX[id] || { name: id }, done = doneSets(e), note = one(e.note || "");
      if (!done.length && !note) return "";
      if (ex.perHand) used.add("hand");
      return `- ${ex.name}${ex.perHand ? " (на руку)" : ""}: ${done.length ? shortSets(ex, done) : "пропущено"}${note ? ` [${note}]` : ""}`;
    }).filter(Boolean);
    return `${dmy(s.startedAt)}, ${sessName(s)}, ${dur(s.finishedAt - s.startedAt)}\n${rows.join("\n")}`;
  });
  let h = `Мої силові тренування, ${ui.ai.m ? `${dmy(monthsAgo(ui.ai.m))}–${dmy(Date.now())}` : "весь час"}: ${workouts(list.length)}, від старих до нових.
Формат: вага × повторення кожного підходу. Число після @ це RIR (скільки повторень лишалося в запасі), у [дужках] нотатка.${used.has("hand") ? " «На руку»: вага однієї гантелі." : ""}\n`;
  if (ui.ai.prog) {
    const { by } = muscleLoad(P);
    h += `\nПОТОЧНА ПРОГРАМА: ${curProgram().name}, тренування по колу. Формат: підходи × повторення, цільовий RIR, відпочинок.\n` +
      P.map(d => `${d.name}\n${d.ex.map(id => `- ${EX[id].name}: ${planTxt(EX[id])}, RIR ${EX[id].rir}, ${mmss(EX[id].rest)}`).join("\n")}`).join("\n") +
      `\nПідходів на м'язи за коло (основна група 1, допоміжна 0,5): ${MUSCLES.map(([id, n]) => `${n.toLowerCase()} ${fmt(by[id].sets)}`).join(", ")}\n`;
  }
  return `${h}\nТРЕНУВАННЯ\n${body.join("\n\n")}\n`;
}
function aiSheet() {
  const n = aiSessions().length;
  openSheet(`<h2 style="margin-top:0">Скопіювати для ШІ</h2><div class="mut sm">Короткий текст, який можна вставити в будь-який чат. Нотатки теж потраплять у нього.</div>
    <div class="chips">${PERIODS.map(([m, l]) => `<button class="chip ${ui.ai.m === m ? "on" : ""}" aria-pressed="${ui.ai.m === m}" data-act="aiper" data-i="${m}">${l}</button>`).join("")}</div>
    <label class="row"><input type="checkbox" data-ai="prog" ${ui.ai.prog ? "checked" : ""}> <span>Додати поточну програму</span></label>
    ${n ? `<pre class="pre">${esc(aiText())}</pre>` : `<div class="card mut" style="background:var(--card2)">За цей період тренувань немає.</div>`}
    <button class="btn pri full" data-act="aicopy" ${n ? "" : "disabled"}>Скопіювати${n ? ` (${workouts(n)})` : ""}</button>
    <button class="btn full" style="margin-top:8px" data-act="closeov">Закрити</button>`);
}
function copyText(txt) { try { navigator.clipboard.writeText(txt).then(() => toast("Скопійовано"), () => showExport(txt)); } catch (e) { showExport(txt); } }
function vHistory() {
  const list = finished();
  let h = `<h1>Історія</h1><div class="mut sm">${workouts(list.length)}</div>`;
  if (!list.length) return h + `<div class="card mut">Тут з'являться завершені тренування.</div>`;
  h += `<button class="btn full" style="margin-top:10px" data-act="ai">Скопіювати для ШІ</button>`;
  h += `<div class="card hist">`;
  list.forEach(s => {
    const sm = computeSummary(s, true), open = ui.openHist === s.id;
    h += `<div class="s"><button class="row" style="width:100%;text-align:left;padding:0" data-act="hist" data-id="${s.id}"><div class="sp"><b>${esc(sessName(s))}</b><div class="mut sm">${dateLabel(s.startedAt)} · ${dur(sm.ms)} · ${Math.round(sm.vol)} кг</div></div><span class="mut">${open ? "▴" : "▾"}</span></button>`;
    if (open) {
      h += `<table class="mini" style="margin-top:8px">`;
      Object.entries(s.entries).forEach(([id, e]) => {
        const ex = EX[id]; if (!ex) return;
        let v = doneSets(e).map(x => setTxt(ex, x)).join(", ");
        if (!v) v = '<span class="mut">пропущено</span>';
        h += `<tr><td>${esc(ex.name)}${e.note ? `<div class="mut xs">${esc(e.note)}</div>` : ""}</td><td style="text-align:right">${v}</td></tr>`;
      });
      h += `</table><div class="row" style="margin-top:8px;justify-content:flex-end">${ui.confirmDel === s.id
        ? `<span class="sm mut sp">Видалити назавжди?</span><button class="btn sm" data-act="delno">Ні</button><button class="btn sm bad" data-act="delyes" data-id="${s.id}">Видалити</button>`
        : `<button class="btn sm" data-act="hedit" data-id="${s.id}">Редагувати</button><button class="btn sm bad" data-act="del" data-id="${s.id}">Видалити</button>`}</div>`;
    }
    h += `</div>`;
  });
  return h + `</div>`;
}
function chart(points) {
  if (points.length < 1) return `<div class="card mut sm">Ще немає даних. Зроби кілька тренувань.</div>`;
  const W = 340, H = 170, pl = 34, pr = 14, pt = 12, pb = 22;
  const ys = points.map(p => p.y), mn = Math.min(...ys), mx = Math.max(...ys);
  const lo = Math.floor((mn - (mx - mn || 5) * 0.2)), hi = Math.ceil(mx + (mx - mn || 5) * 0.2);
  const X = i => points.length === 1 ? (pl + W - pr) / 2 : pl + i * (W - pl - pr) / (points.length - 1);
  const Y = v => pt + (hi - v) * (H - pt - pb) / ((hi - lo) || 1);
  let g = "";
  [lo, (lo + hi) / 2, hi].forEach(v => { g += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}"/><text x="2" y="${Y(v) + 3}">${Math.round(v)}</text>`; });
  const path = points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ");
  const dots = points.map((p, i) => `<circle class="pt" cx="${X(i)}" cy="${Y(p.y)}" r="3.5"/>`).join("");
  const lbl = points.map((p, i) => (i === 0 || i === points.length - 1) ? `<text x="${X(i)}" y="${H - 6}" text-anchor="${points.length === 1 ? "middle" : i ? "end" : "start"}">${p.l}</text>` : "").join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${g}<path class="ln" d="${path}"/>${dots}${lbl}</svg>`;
}
function vPrograms() {
  const cur = curProgram();
  let h = `<h1>Програми</h1><div class="mut sm">Історія й прогрес зберігаються, навіть якщо змінити або видалити програму.</div>`;
  programs().forEach(p => {
    const on = p.id === cur.id;
    h += `<div class="card ${on ? "today" : ""}"><div class="row"><h3 class="sp">${esc(p.name)}</h3>${on ? `<span class="pill acc">Поточна</span>` : ""}</div>
      <div class="mut sm" style="margin:4px 0 10px">${p.days.map(d => esc(d.name)).join(" → ")}</div>
      ${ui.confirmDel === p.id ? `<div class="row"><span class="sm mut sp">Видалити програму?</span><button class="btn sm" data-act="delno">Ні</button><button class="btn sm bad" data-act="progdelyes" data-id="${p.id}">Видалити</button></div>`
      : `<div class="row" style="flex-wrap:wrap"><button class="btn sm" data-act="load" data-id="${p.id}">Навантаження</button>${on ? "" : `<button class="btn sm pri" data-act="progsel" data-id="${p.id}">Вибрати</button>`}<button class="btn sm" data-act="progedit" data-id="${p.id}">Редагувати</button><button class="btn sm" data-act="progcopy" data-id="${p.id}">Копіювати</button>${on ? "" : `<button class="btn sm bad" data-act="del" data-id="${p.id}">Видалити</button>`}</div>`}</div>`;
  });
  return h + `<button class="btn pri full" style="margin-top:8px" data-act="prognew">+ Нова програма</button>`;
}
function vEdit() {
  const d = S.draft; if (!d) { view = "today"; return vToday(); }
  const mv = (di, i, n) => `<button class="mv" data-act="up" data-di="${di}" data-i="${i}" ${i ? "" : "disabled"} aria-label="вище">↑</button><button class="mv" data-act="down" data-di="${di}" data-i="${i}" ${i < n - 1 ? "" : "disabled"} aria-label="нижче">↓</button><button class="mv" data-act="rmitem" data-di="${di}" data-i="${i}" aria-label="прибрати">✕</button>`;
  let h = `<h1>${d.isNew ? "Нова програма" : "Редагування"}</h1><div class="field"><label class="mut sm" for="dname">Назва програми</label><input id="dname" data-df="name" autocomplete="off" value="${esc(d.name)}"></div>`;
  d.days.forEach((x, di) => {
    h += `<div class="card"><div class="field" style="margin-top:0"><label class="mut sm" for="dday${di}">Назва тренування</label><input id="dday${di}" data-df="day" data-di="${di}" autocomplete="off" value="${esc(x.name)}"></div>
      ${x.items.map((it, i) => `<div class="edrow">${it.ex
        ? `<button class="nm" data-act="exedit" data-ex="${it.ex}">${esc(EX[it.ex] ? EX[it.ex].name : "?")}<div class="mut xs">${EX[it.ex] ? planTxt(EX[it.ex]) + " · RIR " + EX[it.ex].rir : ""}</div></button>`
        : `<input class="hd" data-df="head" data-di="${di}" data-i="${i}" autocomplete="off" placeholder="Назва групи" aria-label="назва групи" value="${esc(it.h)}">`}${mv(di, i, x.items.length)}</div>`).join("")}
      <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn sm pri" data-act="picker" data-di="${di}">+ Вправа</button><button class="btn sm" data-act="addhead" data-di="${di}">+ Група</button><span class="sp"></span>${d.days.length > 1 ? `<button class="btn sm bad" data-act="rmday" data-di="${di}">Прибрати</button>` : ""}</div></div>`;
  });
  return h + `<button class="btn full" data-act="addday">+ Тренування</button><button class="btn full" style="margin-top:8px" data-act="load" data-id="draft">Навантаження на м'язи</button>
    <div class="row" style="margin-top:16px"><button class="btn sp" data-act="draftx">Скасувати</button><button class="btn ok sp" data-act="draftsave">Зберегти</button></div>`;
}
function vProgress() {
  const ex = EX[ui.progEx], pts = []; let best = null;
  finished().reverse().forEach(s => {
    const done = doneSets(s.entries[ex.id]);
    if (!done.length) return;
    const score = x => ex.bw ? num(x.r) : e1rm(num(x.w), num(x.r));
    done.forEach(x => { if (!best || score(x) > score(best)) best = x; });
    const d = new Date(s.startedAt), y = ex.bw ? done.reduce((n, x) => n + num(x.r), 0) : Math.max(...done.map(score));
    pts.push({ y: Math.round(y * 10) / 10, l: `${d.getDate()}.${pad(d.getMonth() + 1)}${d.getFullYear() === new Date().getFullYear() ? "" : "." + d.getFullYear()}`, s, done });
  });
  /* вправи поза поточною програмою показуємо, якщо в них є історія */
  const inP = new Set(P.flatMap(d => d.ex)), other = Object.keys(EX).filter(k => !inP.has(k) && (k === ex.id || finished().some(s => doneSets(s.entries[k]).length)));
  const groups = other.length ? P.concat({ name: "Інші вправи", ex: other }) : P;
  const seg = [["ex", "Вправи"], ["week", "М'язи за тиждень"]].map(([k, l]) => `<button class="chip ${ui.progTab === k ? "on" : ""}" aria-pressed="${ui.progTab === k}" data-act="progtab" data-id="${k}">${l}</button>`).join("");
  let h = `<h1>Прогрес</h1><div class="mut sm">${workouts(finished().length)}</div><div class="chips">${seg}</div>`;
  if (ui.progTab === "week") return h + weekView();
  h += `
    <div class="field" style="margin:14px 0"><select data-prog="1" aria-label="вправа">${groups.map(d => `<optgroup label="${esc(d.name)}">${d.ex.map(k => `<option value="${k}" ${k === ex.id ? "selected" : ""}>${esc(EX[k].name)}</option>`).join("")}</optgroup>`).join("")}</select></div>
    <div class="card"><h3>${esc(ex.name)}</h3><div class="mut sm" style="margin-bottom:8px">${ex.bw ? "Повторів разом за тренування" : "Розрахунковий максимум на 1 повтор, кг"}</div>${chart(pts)}`;
  if (best) h += `<div class="sm" style="margin-top:10px">Найкращий підхід: <b>${setTxt(ex, best)}</b></div>`;
  if (pts.length) h += `<table class="mini" style="margin-top:10px">${pts.slice().reverse().map(p => `<tr><td class="mut">${dateLabel(p.s.startedAt)}</td><td>${p.done.map(x => setTxt(ex, x)).join(", ")}</td></tr>`).join("")}</table>`;
  return h + `</div>`;
}
function vSettings() {
  const st = S.settings;
  return `<h1>Налаштування</h1><div class="mut sm">${Sync.cfg ? "Дані зберігаються на пристрої та в хмарі" : "Дані зберігаються лише на цьому пристрої"}</div>
  <div class="card">
    <label class="row"><input type="checkbox" ${st.sound ? "checked" : ""} data-set="sound"> <span>Звук наприкінці відпочинку</span></label>
  </div>
  <h2>Хмара</h2>
  <div class="card">${Sync.cfg ? `<div class="sm" data-syncst="1">${esc(syncTxt())}</div>` : `<div class="mut sm">Історія сама зберігатиметься в приватний репозиторій ${SYNC_REPO} після кожного тренування.</div>`}
    ${!Sync.cfg || Sync.cfg.auth ? `<div class="field"><label class="mut sm" for="synctok">Токен GitHub</label><input id="synctok" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></div><button class="btn sm pri" data-act="syncon">Підключити</button>` : ""}
    ${Sync.cfg ? `<div class="row" style="margin-top:10px"><button class="btn sm" data-act="syncnow">Синхронізувати</button><button class="btn sm" data-act="syncoff">Відключити</button></div>` : ""}
  </div>
  <h2>Резервна копія</h2>
  <div class="card">
    <div class="mut sm">Збережи копію, щоб не втратити історію при зміні телефона або браузера.</div>
    <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn sm" data-act="copy">Скопіювати дані</button><button class="btn sm" data-act="export">Завантажити файл</button></div>
    <div class="field"><label class="mut sm">Відновити з копії: встав текст або вибери файл</label><textarea id="imptxt" rows="3" placeholder='{"settings":…}'></textarea>
    <input type="file" id="impfile" accept=".json,application/json"></div>
    <button class="btn sm" data-act="import">Відновити</button>
  </div>
  <h2>Встановлення на телефон</h2><div class="card sm">iPhone: Safari → «Поділитися» → «На екран Додому».<br>Android: Chrome → меню ⋮ → «Встановити застосунок».</div>
  <h2>Скидання</h2><div class="card">${ui.confirmReset
    ? `<div class="sm" style="margin-bottom:10px">Видалити всю історію і налаштування${Sync.cfg ? " на цьому пристрої? Хмару буде відключено, копія в ній залишиться." : "? Це не можна скасувати."}</div><div class="row"><button class="btn sm" data-act="resetno">Ні</button><button class="btn sm bad" data-act="resetyes">Так, видалити</button></div>`
    : `<button class="btn sm bad" data-act="reset">Скинути всі дані</button>`}</div>
`;
}

function render() {
  const app = $("#app");
  const y = $("#main").scrollTop;
  /* інакше iOS може не повернути екран на місце, коли поле з клавіатурою зникає */
  if ($("#app").contains(document.activeElement)) document.activeElement.blur();
  let h;
  if (view === "workout") h = vWorkout();
  else if (view === "programs") h = vPrograms();
  else if (view === "edit") h = vEdit();
  else if (view === "history") h = vHistory();
  else if (view === "hedit") h = vHistEdit();
  else if (view === "progress") h = vProgress();
  else if (view === "settings") h = vSettings();
  else h = vToday();
  app.innerHTML = h;
  renderTabs();
  $("#main").scrollTop = y;
}

/* ---------- events ---------- */
document.addEventListener("click", ev => {
  const t = ev.target.closest("[data-act]");
  if (!t) return;
  if (t.dataset.act === "closeov" && ev.target.closest("[data-stop]") && t.classList.contains("ov")) return;
  const a = t.dataset.act, ex = t.dataset.ex;
  switch (a) {
    case "tab": { const v = t.dataset.v; view = v === "today" && S.active ? "workout" : v === "programs" && S.draft ? "edit" : v === "history" && S.edit ? "hedit" : v; } ui.confirmReset = false; ui.confirmDel = null; render(); toTop(); break;
    case "pickday": if (!S.active) { ui.pick = t.dataset.d; render(); } break;
    case "start": ui.pick = t.dataset.d; unlockAudio(); startWorkout(t.dataset.d); break;
    case "resume": view = "workout"; render(); toTop(); break;
    case "set": toggleSet(ex, +t.dataset.i); break;
    case "addset": addSet(ex); break;
    case "delset": delSet(ex); break;
    case "delsetyes": closeSheet(); delSet(ex, true); break;
    case "note": ui.notes[ex] = true; render(); break;
    case "info": infoSheet(ex); break;
    case "closeov": closeSheet(); break;
    case "rest-": addRest(-15); break;
    case "rest+": addRest(15); break;
    case "restx": setRest(null); break;
    case "finish": {
      if (!Object.values(S.active.entries).some(e => doneSets(e).length)) { emptySheet(); break; }
      const left = Object.entries(S.active.entries).reduce((n, [id, e]) => n + (e.sets ? e.sets.filter(x => !x.done).length : 0), 0);
      if (left) openSheet(`<h2 style="margin-top:0">Завершити тренування?</h2><div class="mut">Невідмічених підходів: ${left}. Вони не зарахуються.</div><div class="row" style="margin-top:16px"><button class="btn sp" data-act="closeov">Назад</button><button class="btn ok sp" data-act="finishyes">Завершити</button></div>`);
      else finishWorkout();
      break;
    }
    case "finishyes": closeSheet(); finishWorkout(); break;
    case "cancel": openSheet(`<h2 style="margin-top:0">Скасувати тренування?</h2><div class="mut">Усі відмітки цього тренування буде видалено.</div><div class="row" style="margin-top:16px"><button class="btn sp" data-act="closeov">Назад</button><button class="btn bad sp" data-act="cancelyes">Скасувати</button></div>`); break;
    case "cancelyes": closeSheet(); cancelWorkout(); break;
    case "hist": ui.openHist = ui.openHist === t.dataset.id ? null : t.dataset.id; ui.confirmDel = null; render(); break;
    case "del": ui.confirmDel = t.dataset.id; render(); break;
    case "delno": ui.confirmDel = null; render(); break;
    case "delyes": { const id = t.dataset.id; S.sessions = S.sessions.filter(s => s.id !== id); S.deleted[id] = Date.now(); ui.confirmDel = null; save(); Sync.push(); render(); toast("Видалено"); break; }
    case "prog": ui.progEx = ex; render(); break;
    case "copy": {
      copyText(exportText());
      break;
    }
    case "syncon": syncConnect(t); break;
    case "syncnow": Sync.run().then(ok => { render(); if (ok) toast("Синхронізовано"); }); break;
    case "syncoff": Sync.disconnect(); render(); toast("Хмару відключено"); break;
    case "load": ui.load = { id: t.dataset.id, day: -1, open: null }; loadSheet(); break;
    case "progtab": ui.progTab = t.dataset.id; render(); break;
    case "weekopen": ui.weekOpen = ui.weekOpen === t.dataset.id ? null : t.dataset.id; render(); break;
    case "swap": swapSheet(ex); break;
    case "swapto": swapEx(ex, t.dataset.to); break;
    case "hedit": openHistEdit(t.dataset.id); break;
    case "hadd": { const l = S.edit.entries[ex].sets, z = l[l.length - 1]; l.push({ w: z ? z.w : EX[ex].bw ? 0 : "", r: "", rir: "", done: true }); save(); render(); break; }
    case "hdel": S.edit.entries[ex].sets.splice(+t.dataset.i, 1); save(); render(); break;
    case "hsave": saveHistEdit(); break;
    case "hcancel": ask("Відкинути зміни?", "Тренування лишиться таким, як було.", "Відкинути", 'data-act="hcancelyes"'); break;
    case "hcancelyes": S.edit = null; save(); closeSheet(); view = "history"; render(); break;
    case "ai": aiSheet(); break;
    case "aiper": ui.ai.m = +t.dataset.i; aiSheet(); break;
    case "aicopy": copyText(aiText()); break;
    case "loadday": ui.load.day = +t.dataset.i; loadSheet(); break;
    case "loadopen": ui.load.open = ui.load.open === t.dataset.id ? null : t.dataset.id; loadSheet(); break;
    case "supt": t.setAttribute("aria-pressed", t.classList.toggle("on")); break;
    case "prognew": openDraft({ name: "", days: [{ name: "Тренування 1", blocks: [] }] }, true); break;
    case "progedit": openDraft(programs().find(p => p.id === t.dataset.id)); break;
    case "progcopy": { const p = programs().find(x => x.id === t.dataset.id); openDraft(Object.assign({}, p, { name: p.name + " (копія)" }), true); break; }
    case "progsel": S.current = { id: t.dataset.id, rev: Date.now() }; commit(); view = "today"; render(); toTop(); break;
    case "progdelyes": { const id = t.dataset.id; S.current = { id: curProgram().id, rev: Date.now() }; S.programs = S.programs.filter(p => p.id !== id); S.deleted[id] = Date.now(); ui.confirmDel = null; commit(); render(); toast("Програму видалено"); break; }
    case "addday": S.draft.days.push({ id: uid(), name: `Тренування ${S.draft.days.length + 1}`, items: [] }); save(); render(); break;
    case "rmday": {
      const d = S.draft.days[+t.dataset.di];
      if (d.items.length) { ask("Прибрати тренування?", `«${esc(d.name)}» з усіма вправами зникне з програми. Історія лишиться.`, "Прибрати", `data-act="rmdayyes" data-di="${t.dataset.di}"`); break; }
    } // fall through
    case "rmdayyes": closeSheet(); S.draft.days.splice(+t.dataset.di, 1); save(); render(); break;
    case "addhead": S.draft.days[+t.dataset.di].items.push({ h: "" }); save(); render(); break;
    case "rmitem": S.draft.days[+t.dataset.di].items.splice(+t.dataset.i, 1); save(); render(); break;
    case "up": case "down": { const l = S.draft.days[+t.dataset.di].items, i = +t.dataset.i, j = a === "up" ? i - 1 : i + 1; [l[i], l[j]] = [l[j], l[i]]; save(); render(); break; }
    case "picker": pickSheet(+t.dataset.di); break;
    case "pick": S.draft.days[+t.dataset.di].items.push({ ex }); save(); closeSheet(); render(); break;
    case "exnew": exSheet(null, t.dataset.di); break;
    case "exedit": exSheet(ex); break;
    case "exsave": saveEx(ex, t.dataset.di); break;
    case "exhide": { const x = Object.assign({}, EX[ex], { hidden: !EX[ex].hidden }); upsert(S.exs, x); commit(); closeSheet(); render(); toast(x.hidden ? "Приховано зі списку" : "Повернуто у список"); break; }
    case "draftsave": saveDraft(); break;
    case "draftsaveyes": closeSheet(); saveDraft(true); break;
    case "draftx": openSheet(`<h2 style="margin-top:0">Відкинути зміни?</h2><div class="mut">Незбережені зміни програми зникнуть.</div><div class="row" style="margin-top:16px"><button class="btn sp" data-act="closeov">Назад</button><button class="btn bad sp" data-act="draftxyes">Відкинути</button></div>`); break;
    case "draftxyes": S.draft = null; save(); closeSheet(); view = "programs"; render(); toTop(); break;
    case "export": exportFile(); break;
    case "import": importData(); break;
    case "reset": ui.confirmReset = true; render(); break;
    case "resetno": ui.confirmReset = false; render(); break;
    case "resetyes": {
      Sync.disconnect(); S = emptyState(); refresh(); setRest(null);
      ui.confirmReset = false; Local.save(); render(); toast("Дані скинуто"); break;
    }
  }
});
document.addEventListener("input", ev => {
  const t = ev.target, df = t.dataset.df;
  if (df && S.draft) {
    if (df === "name") S.draft.name = t.value;
    else if (df === "day") S.draft.days[+t.dataset.di].name = t.value;
    else S.draft.days[+t.dataset.di].items[+t.dataset.i].h = t.value;
    saveSoon(); return;
  }
  if (t.dataset.hf && S.edit) {
    const e = S.edit.entries[t.dataset.ex], f = t.dataset.hf, v = num(t.value);
    if (f === "note") e.note = t.value; else e.sets[+t.dataset.i][f] = isFinite(v) ? v : "";
    saveSoon(); return;
  }
  if (t.dataset.f && S.active) {
    const e = S.active.entries[t.dataset.ex]; if (!e) return;
    if (t.dataset.f === "note") e.note = t.value;
    else { const s = e.sets[+t.dataset.i]; const v = num(t.value); s[t.dataset.f] = isFinite(v) ? v : ""; }
    saveSoon();
  }
});
document.addEventListener("change", ev => {
  const t = ev.target;
  if (S.active && ["w", "r", "rir"].includes(t.dataset.f)) {
    /* виконаний підхід виправили на неможливий: знімаємо галочку */
    const x = S.active.entries[t.dataset.ex].sets[+t.dataset.i], err = x && x.done && setError(x);
    if (err) { x.done = false; t.closest("tr").classList.remove("done"); save(); toast(`${err}. Галочку знято`); }
    return;
  }
  if (t.dataset.ai) { ui.ai.prog = t.checked; aiSheet(); return; }
  if (t.dataset.prog) { ui.progEx = t.value; render(); return; }
  const k = t.dataset.set; if (!k) return;
  if (k === "sound") S.settings.sound = t.checked;
  save(); render();
});
document.addEventListener("focusin", ev => { const t = ev.target; if (t.tagName === "INPUT" && (t.dataset.f || ["w", "r", "rir"].includes(t.dataset.hf))) setTimeout(() => { try { t.select(); } catch (e) {} }, 0); });

function showExport(txt) { openSheet(`<h2 style="margin-top:0">Копія даних</h2><div class="mut sm">Виділи і скопіюй текст.</div><textarea style="width:100%;height:240px;margin-top:10px;background:var(--card2);border:0;border-radius:10px;padding:8px" readonly>${esc(txt)}</textarea><button class="btn full" style="margin-top:10px" data-act="closeov">Закрити</button>`); }
const exportText = () => JSON.stringify({ app: "fullbody", v: 1, exportedAt: new Date().toISOString(), settings: S.settings, current: S.current, programs: S.programs, exs: S.exs, sessions: S.sessions }, null, 1);
async function exportFile() {
  const txt = exportText();
  const filename = `fullbody-${isoDate(new Date())}.json`;
  try {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" })); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  } catch (e) { showExport(txt); }
}
async function syncConnect(btn) {
  const token = $("#synctok").value.trim();
  if (!token) { toast("Встав токен"); return; }
  btn.disabled = true;
  try { await Sync.connect(token); } catch (e) { btn.disabled = false; toast(e.ui || "Не вдалося підключити"); return; }
  const ok = await Sync.run();
  if (view === "settings") render();
  toast(ok ? "Хмару підключено" : syncTxt());
}
async function importData() {
  let txt = ($("#imptxt") || {}).value || "";
  const f = $("#impfile") && $("#impfile").files[0];
  if (f) txt = await f.text();
  try {
    const d = JSON.parse(txt);
    if (!d || !Array.isArray(d.sessions)) throw new Error("bad");
    let bad = 0;
    Object.keys(VALID).forEach(k => { const l = Array.isArray(d[k]) ? d[k] : []; d[k] = l.filter(VALID[k]); bad += l.length - d[k].length; });
    ["sessions", "programs", "exs"].forEach(k => {
      const map = new Map(S[k].map(x => [x.id, x]));
      (Array.isArray(d[k]) ? d[k] : []).forEach(x => {
        if (!x || !x.id) return;
        const old = map.get(x.id);
        if (S.deleted[x.id] || (old && JSON.stringify(old) !== JSON.stringify(x))) x.rev = Date.now();
        delete S.deleted[x.id]; map.set(x.id, x);
      });
      S[k] = [...map.values()];
    });
    S.sessions.sort((a, b) => a.startedAt - b.startedAt);
    if (okId(d.current)) S.current = { id: d.current.id, rev: Date.now() };
    if (d.settings) S.settings = Object.assign({}, S.settings, d.settings);
    commit();
    render(); toast(`Відновлено: ${workouts(d.sessions.length)}${bad ? `. Пропущено пошкоджених записів: ${bad}` : ""}`);
  } catch (e) { toast("Не вдалося прочитати копію"); }
}

/* ---------- boot ---------- */
/* iOS дає апці з іконки висоту без смуги статусу, хоча малює її на весь екран: футер інакше висить вище за край */
function fitScreen() {
  const full = navigator.standalone === true && /iPhone/.test(navigator.userAgent) && window.innerWidth === screen.width;
  const r = document.documentElement;
  r.classList.toggle("full", full);
  if (full) r.style.setProperty("--vh", screen.height + "px"); else r.style.removeProperty("--vh");
}
fitScreen();
window.addEventListener("resize", fitScreen);
loadState(Local.load());
/* тренування, почате у старій версії апки, не має знімка груп */
if (S.active && !S.active.blocks) { const d = dayOf(S.active.dayId); if (d) { S.active.name = d.name; S.active.blocks = d.blocks; } }
if (S.active && !(S.active.blocks && S.active.blocks.every(b => b.ex.every(id => EX[id] && S.active.entries[id] && S.active.entries[id].sets)))) S.active = null;
if (S.draft) view = "edit";
if (S.active) view = "workout";
try { const r = JSON.parse(localStorage.getItem(REST_KEY)); if (S.active && r && r.end > Date.now() - REST_OVER * 1000) setRest(r); else setRest(null); } catch (e) {}
Sync.load();
render();
if (Sync.cfg && !Sync.cfg.auth) Sync.run();
window.addEventListener("online", syncIfPending);
window.addEventListener("pagehide", flushSave);
window.addEventListener("storage", ev => {
  if (ev.key === SYNC_KEY && !Sync.busy) Sync.load();
  if (ev.key !== LS_KEY) return;
  clearTimeout(saveT); saveT = null;
  loadState(Local.load());
  if (view === "workout" && !S.active) view = "today";
  if (view === "edit" && !S.draft) view = "programs";
  if (view === "hedit" && !S.edit) view = "history";
  render();
});
document.addEventListener("visibilitychange", () => { if (document.hidden) flushSave(); else { if (rest) drawRest(); syncIfPending(); } });
/* iOS інколи лишає сторінку зсунутою після закриття клавіатури */
document.addEventListener("focusout", () => setTimeout(() => { const a = document.activeElement; if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) window.scrollTo(0, 0); }, 60));
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
try {
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
} catch (e) {}
})();
