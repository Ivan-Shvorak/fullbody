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
/* «з 27 січ 2026»: рік завжди, бо це початок відліку */
const sinceLabel = t => { const d = new Date(t); return `з ${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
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
const ui = { progEx: "bench", openHist: null, confirmDel: null, confirmReset: false, notes: {}, pick: null, csv: null, progTab: "ex", weekOpen: null, ai: { m: 0, prog: true } };

const Local = {
  load() { try { const j = localStorage.getItem(LS_KEY); return j ? JSON.parse(j) : null; } catch (e) { return null; } },
  save() { try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { toast("Не вдалося зберегти дані"); } }
};

/* Перевірка записів з копії чи хмари: пошкоджений запис не має ламати апку */
const okId = x => !!x && typeof x === "object" && /^[\w-]+$/.test(x.id);
const isList = (l, f) => Array.isArray(l) && l.every(f);
const VALID = {
  sessions: x => okId(x) && isFinite(x.startedAt) && (!x.cyc || (okCyc(x.cyc) && Number.isInteger(x.cyc.step) && x.cyc.step >= 0 && x.cyc.step < CYC_N)) && (!x.entries || (typeof x.entries === "object" && Object.values(x.entries).every(e => e && isList(e.sets, y => y && typeof y === "object")))),
  programs: x => okId(x) && typeof x.name === "string" && isList(x.days, d => okId(d) && typeof d.name === "string" && isList(d.blocks, b => b && isList(b.ex, e => typeof e === "string")) && okPlan(d.plan)) && x.days.length > (x.cyc ? 1 : 0) && okCyc(x.cyc),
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
    return { id: d.id, name: d.name, plan: d.plan, blocks, ex: blocks.flatMap(b => b.ex) };
  });
  if (!EX[ui.progEx]) ui.progEx = "bench";
}
function upsert(list, x) { x.rev = Date.now(); const i = list.findIndex(y => y.id === x.id); if (i < 0) list.push(x); else list[i] = x; }
/* Підходи, повторення, RIR і відпочинок у кожної програми свої: day.plan[id вправи]. Без запису діють значення самої вправи.
   TMP: ще не створені вправи з CSV, поки триває перегляд */
let TMP = {};
const exAny = id => EX[id] || TMP[id];
const planOf = x => ({ sets: x.sets, reps: x.reps.slice(), rir: x.rir, rest: x.rest });
const withPlan = (id, plan) => Object.assign({}, exAny(id), plan && plan[id]);
const okPlan = p => !p || (typeof p === "object" && Object.values(p).every(x => x && x.sets > 0 && isList(x.reps, r => r > 0) && x.reps.length === 2 && x.rir >= 0 && x.rest > 0));
/* зберегти зміни програм або вправ і відправити в хмару */
function commit() { save(); refresh(); Sync.push(); }
const sessName = s => { const d = BASE.days.find(x => x.id === s.dayId); return s.name || (d ? d.name : s.dayId); };

/* Чернетка програми: заголовки груп і вправи йдуть одним списком, щоб їх можна було рухати */
function openDraft(p, isNew) {
  S.draft = { id: isNew ? uid() : p.id, isNew: !!isNew, free: !!p.free, name: p.name, days: p.days.map(d => ({
    id: isNew ? uid() : d.id, name: d.name, items: d.blocks.flatMap(b => (b.name ? [{ h: b.name }] : []).concat(b.ex.map(ex => ({ ex, p: d.plan && d.plan[ex] ? clone(d.plan[ex]) : EX[ex] ? planOf(EX[ex]) : null })))) })) };
  view = "edit"; save(); render(); toTop();
}
const draftPlan = day => Object.fromEntries(day.items.filter(i => i.ex && (i.p || EX[i.ex])).map(i => [i.ex, i.p || planOf(EX[i.ex])]));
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
    days.push({ id: x.id, name: x.name.trim(), blocks: full, plan: draftPlan(x) });
  }
  if (empty.length && !sure) { ask("Є порожні групи", `У них немає вправ, тому вони не збережуться: ${empty.join(", ")}`, "Зберегти без них", 'data-act="draftsaveyes"'); return; }
  upsert(S.programs, Object.assign({ id: d.id, name: d.name.trim(), days }, d.free ? { free: true } : {}));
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
const formInp = (k, l, v) => `<div class="field sp"><label class="mut sm" for="xf-${k}">${l}</label><input id="xf-${k}" inputmode="decimal" autocomplete="off" value="${v}"></div>`;
const planFields = x => `<div class="row">${formInp("sets", "Підходи", x.sets)}${formInp("rmin", "Повт. від", x.reps[0])}${formInp("rmax", "Повт. до", x.reps[1])}</div>`;
/* що не так із планом вправи; порожній рядок означає, що все гаразд */
function planError(p) {
  const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  if (!int(p.sets, 1, 20)) return "Підходи: ціле число від 1 до 20";
  if (!int(p.reps[0], 1, 200) || !int(p.reps[1], 1, 200)) return "Повторення: цілі числа від 1 до 200";
  if (p.reps[0] > p.reps[1]) return "Повторення «від» більші, ніж «до»";
  if (!int(p.rir, 0, 10)) return "RIR: ціле число від 0 до 10";
  if (!int(p.rest, 5, 1800)) return "Відпочинок: від 5 до 1800 секунд";
  return "";
}
function readPlan() { const n = k => num($("#xf-" + k).value); return { sets: n("sets"), reps: [n("rmin"), n("rmax")], rir: n("rir"), rest: n("rest") }; }
/* план вправи в цій програмі */
function planSheet(di, i) {
  const it = S.draft.days[di].items[i], x = Object.assign({}, EX[it.ex], it.p);
  openSheet(`<h2 style="margin-top:0">${esc(x.name)}</h2><div class="mut sm">Лише для цієї програми.</div>
    ${planFields(x)}<div class="row">${formInp("rir", "RIR", x.rir)}${formInp("rest", "Відпоч., с", x.rest)}</div>
    <button class="btn pri full" style="margin-top:14px" data-act="plansave" data-di="${di}" data-i="${i}">Готово</button>
    <button class="btn full" style="margin-top:8px" data-act="exedit" data-ex="${it.ex}">Назва, м'язи, іконка</button>
    <button class="btn full" style="margin-top:8px" data-act="closeov">Скасувати</button>`, true);
}
function savePlan(di, i) {
  const p = readPlan(), err = planError(p);
  if (err) { toast(err); return; }
  S.draft.days[di].items[i].p = p; save(); closeSheet(); render();
}
function exSheet(id, di) {
  const x = id ? EX[id] : { name: "", icon: "barbell", sets: 4, reps: [8, 12], rir: 3, rest: 120, inc: 2.5 };
  const locked = id && S.sessions.some(s => s.entries && doneSets(s.entries[id]).length);
  const sel = (k, l, o, v, dis) => `<div class="field"><label class="mut sm" for="xf-${k}">${l}</label><select id="xf-${k}" ${dis ? "disabled" : ""}>${o.map(([a, b]) => `<option value="${a}" ${a === v ? "selected" : ""}>${b}</option>`).join("")}</select></div>`;
  openSheet(`<h2 style="margin-top:0">${id ? "Змінити вправу" : "Своя вправа"}</h2>
    <div class="field"><label class="mut sm" for="xf-name">Назва</label><input id="xf-name" autocomplete="off" value="${esc(x.name)}"></div>
    ${sel("type", "Як рахувати вагу", [["std", "Загальна вага"], ["hand", "Вага на одну руку"], ["bw", "Власна вага"]], exType(x), locked)}
    ${locked ? `<div class="mut xs">Не можна змінити: у вправи вже є історія.</div>` : ""}
    ${sel("main", "Основна група м'язів", [["", "Не вказано"]].concat(MUSCLES), x.main || "")}
    <div class="field"><span class="mut sm">Допоміжні групи</span><div class="chips">${MUSCLES.map(([m, n]) => `<button class="chip ${(x.sup || []).includes(m) ? "on" : ""}" aria-pressed="${(x.sup || []).includes(m)}" data-act="supt" data-m="${m}">${n}</button>`).join("")}</div></div>
    ${sel("icon", "Іконка", (FIGURES[id] ? [["fig", "Фігура вправи"]] : []).concat([["barbell", "Штанга"], ["dumbbell", "Гантелі"], ["cable", "Блок"], ["machine", "Тренажер"], ["pullup", "Турнік"]]), hasFig(x) ? "fig" : x.icon)}
    ${id ? "" : planFields(x)}
    <div class="row">${id ? "" : formInp("rir", "RIR", x.rir) + formInp("rest", "Відпоч., с", x.rest)}${formInp("inc", "Крок ваги, кг", fmt(x.inc))}</div>
    ${id ? `<div class="mut xs">Зміни діють в усіх програмах. Підходи й повторення задаються окремо в кожній програмі.</div>` : ""}
    <button class="btn pri full" style="margin-top:14px" data-act="exsave" data-ex="${id || ""}" data-di="${di == null ? "" : di}">Зберегти</button>
    ${id ? `<button class="btn full" style="margin-top:8px" data-act="exhide" data-ex="${id}">${x.hidden ? "Повернути у список" : "Приховати зі списку"}</button>` : ""}
    <button class="btn full" style="margin-top:8px" data-act="closeov">Скасувати</button>`, true);
}
function saveEx(id, di) {
  const v = k => $("#xf-" + k).value, n = k => num(v(k)), plan = id ? planOf(EX[id]) : readPlan(), err = planError(plan);
  const name = v("name").trim();
  if (!name) { toast("Вкажи назву вправи"); return; }
  if (Object.values(EX).some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) { toast("Така вправа вже є"); return; }
  if (err) { toast(err); return; }
  if (!(n("inc") > 0)) { toast("Крок ваги має бути більшим за 0"); return; }
  const x = Object.assign({}, id ? EX[id] : { id: uid() }, { name, icon: v("icon") === "fig" ? EX[id].icon : v("icon"), noFig: !!FIGURES[id] && v("icon") !== "fig", inc: n("inc"), main: v("main"), sup: [...document.querySelectorAll(".chip.on[data-m]")].map(b => b.dataset.m).filter(m => m !== v("main")), bw: v("type") === "bw", perHand: v("type") === "hand" }, plan);
  upsert(S.exs, x);
  if (di !== "" && di !== "w" && S.draft) S.draft.days[+di].items.push({ ex: x.id, p: planOf(x) });
  commit(); closeSheet(); render(); toast("Вправу збережено");
  if (di === "w" && S.active) addAsk(x.id);
}

/* ---------- muscle load ---------- */
const setsN = n => Number.isInteger(n) ? plural(n, "підхід", "підходи", "підходів") : `${fmt(n)} підходу`;
/* основна група 1, допоміжна 0,5. Підходи за планом або, якщо в дня є n, фактичні: n[id вправи] */
function muscleLoad(days) {
  const by = {}, none = [];
  MUSCLES.forEach(([id]) => { by[id] = { sets: 0, ex: new Map() }; });
  days.forEach(d => d.ex.forEach(id => {
    const x = exAny(id), sets = x ? (d.n ? d.n[id] : withPlan(id, d.plan).sets) : 0; if (!sets) return;
    if (!by[x.main]) { if (!none.includes(id)) none.push(id); return; }
    const add = (m, k) => { if (!by[m]) return; by[m].sets += sets * k; const o = by[m].ex.get(id) || { sets: 0, main: k === 1 }; o.sets += sets * k; by[m].ex.set(id, o); };
    add(x.main, 1);
    (x.sup || []).forEach(m => { if (m !== x.main) add(m, 0.5); });
  }));
  return { by, none };
}
function loadDays() {
  if (ui.load.id === "draft") return S.draft.days.map(d => ({ name: d.name, ex: d.items.filter(i => i.ex).map(i => i.ex), plan: draftPlan(d) }));
  if (ui.load.id === "csv") return csvDays();
  return (programs().find(p => p.id === ui.load.id) || curProgram()).days.map(d => ({ name: d.name, ex: d.blocks.flatMap(b => b.ex), plan: d.plan }));
}
const byExercise = m => `<table class="mini">${[...m.ex].sort((a, b) => b[1].main - a[1].main || b[1].sets - a[1].sets).map(([x, o]) => `<tr><td>${esc(exAny(x).name)}<div class="mut xs">${o.main ? "основна" : "допоміжна, × 0,5"}</div></td><td style="text-align:right">${setsN(o.sets)}</td></tr>`).join("")}</table>`;
const untagged = none => (none = none.filter(id => EX[id])).length ? `<div class="banner warn">Не враховано, бо не вказано групу м'язів. Натисни, щоб вказати:<div class="chips">${none.map(id => `<button class="chip" data-act="exedit" data-ex="${id}">${esc(EX[id].name)}</button>`).join("")}</div></div>` : "";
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
const SYNC_KEY = "fullbody_sync_v1", SYNC_FILE = "fullbody.json";
/* у кожного свій приватний репозиторій. До появи цього поля адреса була одна, тому підключені раніше телефони лишаються на ній */
const OLD_REPO = "Ivan-Shvorak/fullbody-data";
/* приймає «власник/назва» або посилання на GitHub; порожній рядок означає, що це не адреса */
const repoName = t => { const m = String(t || "").trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/(\.git)?\/*$/i, "").match(/^([\w.-]+)\/([\w.-]+)$/); return m ? `${m[1]}/${m[2]}` : ""; };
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
  load() { try { this.cfg = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch (e) { this.cfg = null; } if (this.cfg && !this.cfg.repo) this.cfg.repo = OLD_REPO; },
  store() { try { if (this.cfg) localStorage.setItem(SYNC_KEY, JSON.stringify(this.cfg)); else localStorage.removeItem(SYNC_KEY); } catch (e) {} },
  async api(token, path, opt) {
    let r;
    try { r = await fetch("https://api.github.com" + path, Object.assign({ cache: "no-store" }, opt, { headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" } })); }
    catch (e) { throw syncErr("Немає зв'язку. Відправлю пізніше."); }
    if (r.status === 401) throw syncErr("Токен недійсний або прострочений. Встав новий.", true);
    if (r.status === 403 && r.headers.get("x-ratelimit-remaining") !== "0") throw syncErr("Токену бракує прав. Потрібно Contents: Read and write.", true);
    return r;
  },
  /* sure: користувач підтвердив, що чужі на вигляд тренування в хмарі належать йому */
  async connect(token, repo, sure) {
    const r = await this.api(token, `/repos/${repo}`);
    if (r.status === 404) throw syncErr(`Репозиторій ${repo} не знайдено, або токен не має до нього доступу.`, true);
    if (!r.ok) throw syncErr(`GitHub відповів помилкою ${r.status}. Спробуй пізніше.`);
    if (!(await r.json()).private) throw syncErr("Цей репозиторій публічний. Зроби його приватним.", true);
    if (!sure && S.sessions.length) {
      const far = (await this.read(token, repo)).remote.sessions, here = new Set(S.sessions.map(x => x.id));
      if (far.length && !far.some(x => here.has(x.id))) throw Object.assign(syncErr("Підтвердь, що це твої дані."), { mix: far.length });
    }
    this.cfg = { token, repo, dirty: true, last: 0, err: "", auth: false }; this.store();
  },
  disconnect() { if (this.cfg) { S.settings.repo = this.cfg.repo; save(); } this.cfg = null; this.store(); },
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
  /* файл із хмари; якщо його ще немає, порожні дані без sha */
  async read(token, repo) {
    const r = await this.api(token, `/repos/${repo}/contents/${SYNC_FILE}`);
    let sha, txt = "", remote = { sessions: [], deleted: {} };
    if (r.ok) {
      const j = await r.json(); sha = j.sha;
      let body = j.content;
      if (!body && j.size) { /* файли понад 1 МБ GitHub віддає лише як blob */
        const b = await this.api(token, `/repos/${repo}/git/blobs/${sha}`);
        if (!b.ok) throw syncErr(`GitHub відповів помилкою ${b.status}. Спробую пізніше.`);
        body = (await b.json()).content;
      }
      try { txt = b64dec(body); remote = JSON.parse(txt); } catch (e) { remote = null; }
      if (!remote || !Array.isArray(remote.sessions) || !Object.keys(VALID).every(k => !remote[k] || isList(remote[k], VALID[k]))) throw syncErr(`Файл ${SYNC_FILE} у хмарі пошкоджено. Я його не перезаписую.`, true);
    } else if (r.status !== 404) throw syncErr(`GitHub відповів помилкою ${r.status}. Спробую пізніше.`);
    return { sha, txt, remote };
  },
  async once(c) {
    const { sha, txt, remote } = await this.read(c.token, c.repo);
    if (this.cfg !== c) return false;
    const snap = () => JSON.stringify([S.sessions, S.programs, S.exs, S.current]);
    const before = snap(), m = mergeData(S, remote);
    Object.assign(S, m); save(); refresh();
    if (snap() !== before && ["today", "history", "progress", "programs"].includes(view)) render();
    c.dirty = false;
    const out = cloudText(m);
    if (out === txt) return true;
    const p = await this.api(c.token, `/repos/${c.repo}/contents/${SYNC_FILE}`, { method: "PUT", body: JSON.stringify({ message: workouts(m.sessions.length), content: b64enc(out), sha }) });
    if (p.ok) return true;
    if (p.status === 409 || p.status === 422) return false; /* файл змінився з іншого пристрою: читаємо знову */
    if (p.status === 404) throw syncErr(`Токен не має доступу до ${c.repo}.`, true);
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
/* жим із циклу не є орієнтиром для звичайної програми: там інші повтори */
function lastEntry(exId) {
  const inCyc = S.active && S.active.cyc;
  for (const s of finished()) if ((exId !== "bench" || !s.cyc || inCyc) && doneSets(s.entries[exId]).length) return s.entries[exId];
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

/* ---------- bench cycle ---------- */
/* Цикл на жим це програма з полем cyc: { goal, inc, prev, skip } і двома днями: легкий, важкий.
   Крок (12 на 6 тижнів) не зберігається окремо: його видно з історії, бо кожне тренування циклу має cyc: { id, step }.
   Тому крок правильний після синхронізації й після видалення тренування. Вага рахується як частка цілі. */
const CYC_DAYS = [
  [[3, 3, 85], [2, 2, 85]], [[3, 3, 105], [2, 2, 110]],
  [[3, 3, 87.5], [2, 2, 87.5]], [[3, 3, 107.5], [2, 2, 112.5]],
  [[3, 3, 87.5], [2, 2, 87.5]], [[3, 3, 110], [2, 2, 115]],
  [[3, 3, 90], [2, 2, 90]], [[2, 3, 112.5], [2, 2, 117.5]],
  [[3, 3, 80]], [[1, 1, 120], [2, 2, 110]],
  [[3, 3, 60]], [[1, 1, 110.5], [1, 1, 117.2], [1, 1, 130]]
].map(d => d.map(([sets, reps, kg]) => [sets, reps, kg / 130]));
const CYC_N = CYC_DAYS.length, CYC_WARM = [[[20, 8], [40, 8], [60, 6]], [[20, 8], [40, 8], [60, 5], [75, 3], [90, 2]]];
const okCyc = c => !c || (typeof c === "object" && c.goal > 0 && c.inc > 0);
const cycKg = (c, k) => Math.max(20, Math.round(Math.round(c.goal * k / c.inc) * c.inc * 100) / 100);
const cycSets = (c, step) => CYC_DAYS[step].flatMap(([n, r, k]) => Array.from({ length: n }, () => ({ w: cycKg(c, k), r })));
const cycWarm = (c, step) => { const top = cycSets(c, step)[0].w; let was = 0; return CYC_WARM[step % 2].map(([w, r]) => [w === 20 ? 20 : cycKg(c, w / 130), r]).filter(([w]) => w > was && w < top && (was = w)); };
const cycTitle = step => `Тиждень ${(step >> 1) + 1}, ${step % 2 ? "важкий" : "легкий"}`;
const cycTxt = (c, step) => CYC_DAYS[step].map(([n, r, k]) => `${n}×${r} по ${fmt(cycKg(c, k))} кг`);
const cycSessions = p => finished().filter(s => s.cyc && s.cyc.id === p.id && doneSets(s.entries.bench).length);
/* наступний крок; CYC_N означає, що цикл пройдено */
function cycStep(p) {
  const last = cycSessions(p)[0], n = last ? last.cyc.step + (last.cyc.again ? 0 : 1) : 0;
  return Math.min(CYC_N, Math.max(n, p.cyc.skip || 0));
}
/* важкий день, де не вийшла частина запланованого. Спроби на максимум не рахуються */
function cycMissed(a) {
  const c = a.cyc; if (!c || c.step % 2 === 0 || c.step === CYC_N - 1 || c.again) return false;
  const left = doneSets(a.entries.bench).map(x => [num(x.w), num(x.r)]);
  if (!left.length) return false;
  return !cycSets(c, c.step).every(t => { const i = left.findIndex(([w, r]) => w >= t.w && r >= t.r); if (i < 0) return false; left.splice(i, 1); return true; });
}
/* найважчий жим; skip: не враховувати тренування з цим id */
function benchTop(skip) {
  let top = null;
  finished().forEach(s => { if (s.id !== skip) doneSets(s.entries.bench).forEach(x => { const w = num(x.w), r = num(x.r); if (w > 0 && r > 0 && (!top || w > top.w || (w === top.w && r > top.r))) top = { w, r }; }); });
  return top;
}
/* від чого міряємо ціль: справжній підхід на 1-2 рази, а без нього розрахунковий максимум */
function benchMax() {
  const top = benchTop(); if (!top) return null;
  if (top.r <= 2) return { kg: top.w, txt: `${fmt(top.w)} кг × ${fmt(top.r)}` };
  const kg = Math.max(...finished().flatMap(s => doneSets(s.entries.bench).map(x => e1rm(num(x.w), num(x.r)))));
  return { kg, txt: `розрахунковий максимум ${fmt(Math.round(kg))} кг` };
}
function cycOpen(p) {
  const m = benchMax(), inc = 2.5;
  ui.cyc = p ? { id: p.id, goal: p.cyc.goal, inc: p.cyc.inc, ex: p.days.map(d => d.blocks.flatMap(b => b.ex).filter(x => x !== "bench" && EX[x])) }
    : { id: null, goal: m ? Math.round(m.kg * 1.04 / inc) * inc : "", inc, ex: [[], []] };
  view = "cycle"; render(); toTop();
}
function cycError(c) {
  const g = num(c.goal), i = num(c.inc);
  if (!(g >= 40 && g <= 500)) return "Ціль: від 40 до 500 кг";
  if (!(i >= 0.5 && i <= 10)) return "Крок ваги: від 0,5 до 10 кг";
  return "";
}
/* таблиця тижнів; next: наступний крок, якщо цикл уже йде */
function cycTable(c, next) {
  const cell = s => `<td class="${s === next ? "now" : s < next ? "mut" : ""}">${s < next ? "✓ " : ""}${CYC_DAYS[s].map(([n, r, k]) => `${n}×${r} · <b>${fmt(cycKg(c, k))}</b>`).join("<br>")}</td>`;
  return `<table class="mini cyc"><tr><th></th><th>Легкий</th><th>Важкий</th></tr>${[0, 1, 2, 3, 4, 5].map(w => `<tr><td class="mut">${w + 1}</td>${cell(w * 2)}${cell(w * 2 + 1)}</tr>`).join("")}</table>`;
}
function cycPreview() {
  const c = ui.cyc, err = cycError(c), p = c.id && programs().find(x => x.id === c.id);
  const m = benchMax(), now = m ? `<div class="sm">Твій жим зараз: <b>${m.txt}</b></div>` : `<div class="mut sm">В історії ще немає жиму. Ціль став трохи вищою за свій справжній максимум.</div>`;
  if (err) return `${now}<div class="mut sm">${err}</div>`;
  const v = { goal: num(c.goal), inc: num(c.inc) }, up = m ? (v.goal / m.kg - 1) * 100 : 0;
  return `${now}
    ${up > 5 ? `<div class="banner warn">Ціль вища на ${fmt(Math.round(up))}%. За 6 тижнів реально додати до 5%, тому ваги можуть бути заважкі.</div>` : ""}${cycTable(v, p ? cycStep(p) : -1)}
    <div class="mut xs" style="margin-top:8px">Підходи × повтори · кг. На 6-му тижні у важкий день три спроби на максимум.</div>`;
}
function vCycle() {
  const c = ui.cyc; if (!c) { view = "programs"; return vPrograms(); }
  const inp = (k, l) => `<div class="field sp"><label class="mut sm" for="cy-${k}">${l}</label><input id="cy-${k}" data-cy="${k}" inputmode="decimal" autocomplete="off" value="${esc(fmt(num(c[k])))}"></div>`;
  return `<h1>${c.id ? "Цикл на жим" : "Новий цикл на жим"}</h1><div class="mut sm">6 тижнів, щотижня легкий і важкий день. Вага рахується від цілі.</div>
    <div class="card"><div class="row">${inp("goal", "Ціль, кг")}${inp("inc", "Крок ваги, кг")}</div><div id="cyprev">${cycPreview()}</div></div>
    ${["Після жиму в легкий день", "Після жиму у важкий день"].map((l, di) => `<div class="card"><h3>${l}</h3><div class="mut sm">Необов'язково. Вага підказується, як завжди.</div>${c.ex[di].map((id, i) => `<div class="edrow"><div class="nm">${esc(EX[id].name)}<div class="mut xs">${planTxt(EX[id])}</div></div><button class="mv" data-act="cycrm" data-di="${di}" data-i="${i}" aria-label="прибрати">✕</button></div>`).join("")}
      <button class="btn sm" style="margin-top:10px;min-height:44px" data-act="cycpick" data-di="${di}">+ Вправа</button></div>`).join("")}
    <div class="row" style="margin-top:16px"><button class="btn sp" data-act="cycx">Скасувати</button><button class="btn pri sp" data-act="cycsave">${c.id ? "Зберегти" : "Почати цикл"}</button></div>`;
}
function cycPick(di) {
  const list = Object.values(EX).filter(x => x.id !== "bench" && !x.hidden && !ui.cyc.ex[di].includes(x.id)).sort((a, b) => a.name.localeCompare(b.name, "uk"));
  openSheet(`<h2 style="margin-top:0">Додати вправу</h2>${list.map(x => `<div class="edrow"><button class="nm" data-act="cycadd" data-di="${di}" data-ex="${x.id}">${esc(x.name)}<div class="mut xs">${planTxt(x)}</div></button></div>`).join("")}
    <button class="btn full" style="margin-top:16px" data-act="closeov">Закрити</button>`);
}
function cycSave() {
  const c = ui.cyc, err = cycError(c); if (err) { toast(err); return; }
  const old = c.id && programs().find(p => p.id === c.id), bench = [{ sets: 5, reps: [2, 3], rir: 2, rest: 150 }, { sets: 5, reps: [2, 3], rir: 2, rest: 240 }];
  const keep = di => { const pl = old && old.days[di].plan || {}; return Object.fromEntries(c.ex[di].filter(x => pl[x]).map(x => [x, pl[x]])); };
  const prev = curProgram();
  upsert(S.programs, { id: old ? old.id : uid(), name: "Цикл на жим", cyc: Object.assign({ prev: prev.cyc ? prev.cyc.prev : prev.id }, old && old.cyc, { goal: num(c.goal), inc: num(c.inc) }),
    days: ["Легкий день", "Важкий день"].map((name, di) => ({ id: old ? old.days[di].id : uid(), name, blocks: [{ name: "", ex: ["bench", ...c.ex[di]] }], plan: Object.assign(keep(di), { bench: bench[di] }) })) });
  if (!old) S.current = { id: S.programs[S.programs.length - 1].id, rev: Date.now() };
  ui.cyc = null; ui.pick = null; commit(); view = old ? "programs" : "today"; render(); toTop(); toast(old ? "Збережено" : "Цикл почато");
}
/* програма, до якої повертаємось після циклу */
const cycBack = p => programs().find(x => x.id === p.cyc.prev && !x.cyc) || programs().find(x => !x.cyc);
function cycLeave() {
  const back = cycBack(curProgram()); if (!back) { view = "programs"; render(); toTop(); return; }
  S.current = { id: back.id, rev: Date.now() }; ui.pick = null; commit(); closeSheet(); view = "today"; render(); toTop(); toast(`Поточна програма: ${back.name}`);
}
function cycStart(p) {
  const step = cycStep(p); if (step >= CYC_N) return;
  const day = P[step % 2], entries = {}, sets = cycSets(p.cyc, step), reps = sets.map(x => x.r);
  const plan = Object.assign(clone(day.plan || {}), { bench: Object.assign({}, day.plan && day.plan.bench, { sets: sets.length, reps: [Math.min(...reps), Math.max(...reps)] }) });
  day.ex.forEach(id => {
    const x = withPlan(id, plan), w = id === "bench" ? 0 : suggest(x).w;
    entries[id] = { note: "", sets: id === "bench" ? sets.map(t => ({ w: t.w, r: t.r, rir: "", done: false })) : Array.from({ length: x.sets }, () => ({ w, r: "", rir: "", done: false })) };
  });
  S.active = { id: uid(), dayId: day.id, name: `Жим: ${cycTitle(step).toLowerCase()}`, blocks: clone(day.blocks), plan, startedAt: Date.now(), entries, cyc: { id: p.id, step, goal: p.cyc.goal, inc: p.cyc.inc } };
  view = "workout"; save(); render(); toTop();
}
const cycWarmTxt = (c, step) => cycWarm(c, step).map(([w, r]) => `${fmt(w)}×${r}`).join(", ");
function cycLine(c) {
  const tip = c.step === CYC_N - 1 ? "Три спроби. Відпочинок 3–5 хвилин. Якщо спроба не пішла, далі не йди." : c.step % 2 ? "Опускай під контролем, коротка пауза. Якщо швидкість падає, зупинись." : "Пауза на грудях 1 секунду, вибуховий жим. Без важких повторів.";
  return `<div class="sug">Розминка: <b>${cycWarmTxt(c, c.step)}</b><br>${tip}</div>`;
}
function cycDone(p) {
  const s = cycSessions(p).find(x => x.cyc.step === CYC_N - 1), best = s && Math.max(...doneSets(s.entries.bench).map(x => num(x.w)));
  return best ? `Ціль: ${fmt(p.cyc.goal)} кг. Результат: <b>${fmt(best)} кг</b>${best >= p.cyc.goal ? " 🎉" : ""}` : `Ціль: ${fmt(p.cyc.goal)} кг`;
}
function cycToday(p) {
  const step = cycStep(p), c = p.cyc;
  if (step >= CYC_N) { const back = cycBack(p); return `<div class="card today"><h3>Цикл завершено</h3><div class="sm" style="margin:6px 0 12px">${cycDone(p)}</div>${back ? `<button class="btn pri full" data-act="cycleave">Повернутись до програми: ${esc(back.name)}</button>` : ""}<button class="btn full" style="margin-top:8px" data-act="cycnew">Новий цикл</button></div>`; }
  const day = P[step % 2], last = cycSessions(p)[0], dis = S.active ? "disabled" : "";
  return `<div class="card daycard ${S.active ? "" : "today"}" style="cursor:auto"><h3>${cycTitle(step)}</h3><div class="mut sm">${last ? "Минулий жим циклу " + dateLabel(last.startedAt) : "Перше тренування циклу"}</div>
    <ul class="exlist" style="margin:10px 0 4px"><li><span>Жим лежачи</span><b class="plan">${cycTxt(c, step).join("<br>")}</b></li>${day.ex.filter(x => x !== "bench").map(id => `<li><span>${esc(EX[id].name)}</span><span class="plan">${planTxt(withPlan(id, day.plan))}</span></li>`).join("")}</ul>
    <div class="mut sm" style="margin-bottom:12px">Розминка: ${cycWarmTxt(c, step)}</div>
    <button class="btn pri full" data-act="start" data-d="${day.id}" ${dis}>Почати</button><button class="btn full" style="margin-top:8px" data-act="cycskip" ${dis}>Пропустити цей день</button></div>
    <div class="card"><h3>План на 6 тижнів</h3><div class="mut sm" style="margin-bottom:6px">Ціль: ${fmt(c.goal)} кг</div>${cycTable(c, step)}</div>`;
}

/* ---------- workout actions ---------- */
function startWorkout(dayId) {
  if (S.active) { view = "workout"; render(); return; }
  if (curProgram().cyc) { cycStart(curProgram()); return; }
  const entries = {};
  const day = dayOf(dayId);
  day.ex.forEach(id => {
    const x = withPlan(id, day.plan), w = suggest(x).w;
    entries[id] = { note: "", sets: Array.from({ length: x.sets }, () => ({ w, r: "", rir: "", done: false })) };
  });
  S.active = { id: uid(), dayId, name: day.name, blocks: clone(day.blocks), plan: clone(day.plan || {}), startedAt: Date.now(), entries };
  if (curProgram().free) Object.assign(S.active, { free: true, open: {} });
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
  const ex = withPlan(exId, S.active.plan), st = S.active.entries[exId].sets[i];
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
  const a = S.active, e = a.entries[id], done = doneSets(e), x = withPlan(to, a.plan), w = suggest(x).w;
  const n = done.length ? Math.max(1, e.sets.length - done.length) : x.sets;
  a.entries[to] = { note: done.length ? "" : e.note, sets: Array.from({ length: n }, () => ({ w, r: "", rir: "", done: false })) };
  if (done.length) e.sets = done; else delete a.entries[id];
  if (rest && rest.set.startsWith(id)) rest.set = "";
  a.blocks.forEach(b => { b.ex = b.ex.flatMap(x => x !== id ? [x] : done.length ? [id, to] : [to]); });
  /* порядок в історії такий самий, як на екрані */
  a.entries = Object.fromEntries(a.blocks.flatMap(b => b.ex).map(x => [x, a.entries[x]]));
  delete ui.notes[id];
  save(); closeSheet(); render(); toast(`Замінено на: ${EX[to].name}`);
}
/* ---------- free workout ---------- */
/* Вільна програма (поле free): список вправ, з якого щоразу роблять лише частину.
   Поки триває тренування, active.free вмикає згорнутий список, а active.open пам'ятає розгорнуті вправи */
function freeRow(id) {
  const ex = withPlan(id, S.active.plan), e = S.active.entries[id], n = doneSets(e).length, w = num((e.sets[0] || {}).w);
  const kg = isFinite(w) && w > 0 ? `${ex.bw ? "+" : ""}${fmt(w)} кг${ex.perHand ? " у руці" : ""} · ` : "";
  return `<button class="ex frow" id="ex-${id}" data-act="fopen" data-ex="${id}" aria-expanded="false">${thumb(ex)}<span class="sp"><b>${esc(ex.name)}</b><span class="mut sm">${n ? doneSets(e).map(x => setTxt(ex, { w: x.w, r: x.r })).join(", ") : kg + planTxt(ex)}</span></span>${n ? `<span class="pill acc">✓ ${n}</span>` : `<span class="mut">▾</span>`}</button>`;
}
function freeOpen(id, on) {
  if (on) S.active.open[id] = true; else delete S.active.open[id];
  save(); render();
  const el = $("#ex-" + id), m = $("#main"), head = $(".whead");
  if (el && m && head) { const top = el.getBoundingClientRect().top, h = head.getBoundingClientRect().bottom; if (top < h || !on) m.scrollTop += Math.min(0, top - h - 8); }
}
function addSheet() {
  const list = Object.values(EX).filter(x => !S.active.entries[x.id] && !x.hidden).sort((a, b) => a.name.localeCompare(b.name, "uk"));
  openSheet(`<h2 style="margin-top:0">Додати вправу</h2><button class="btn pri full" data-act="exnew" data-di="w">+ Своя вправа</button>
    <div style="margin-top:10px">${list.map(x => `<div class="edrow"><button class="nm" data-act="wpick" data-ex="${x.id}">${esc(x.name)}<div class="mut xs">${planTxt(x)}</div></button></div>`).join("")}</div>
    <button class="btn full" style="margin-top:16px" data-act="closeov">Закрити</button>`);
}
function addAsk(id) {
  openSheet(`<h2 style="margin-top:0">${esc(EX[id].name)}</h2><div class="mut">Залишити вправу у списку на наступні тренування?</div>
    <button class="btn pri full" style="margin-top:16px" data-act="wadd" data-ex="${id}" data-keep="1">Додати у список</button>
    <button class="btn full" style="margin-top:8px" data-act="wadd" data-ex="${id}">Лише на сьогодні</button>
    <button class="btn full" style="margin-top:8px" data-act="closeov">Скасувати</button>`);
}
function addToday(id, keep) {
  const a = S.active, x = EX[id]; if (!a || !x || a.entries[id]) { closeSheet(); return; }
  const w = suggest(x).w;
  a.entries[id] = { note: "", sets: Array.from({ length: x.sets }, () => ({ w, r: "", rir: "", done: false })) };
  if (!a.blocks.length) a.blocks.push({ name: "", ex: [] });
  a.blocks[a.blocks.length - 1].ex.push(id); a.open[id] = true;
  const own = keep && S.programs.find(p => p.free && p.days.some(d => d.id === a.dayId));
  if (own) {
    const p = clone(own), d = p.days.find(d => d.id === a.dayId);
    if (!d.blocks.some(b => b.ex.includes(id))) { d.blocks[d.blocks.length - 1].ex.push(id); d.plan = Object.assign({}, d.plan, { [id]: planOf(x) }); upsert(S.programs, p); }
    commit();
  } else save();
  closeSheet(); render(); $("#ex-" + id).scrollIntoView({ block: "center" });
  toast(own ? "Додано у список" : "Додано на сьогодні");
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
  a.finishedAt = late ? Math.max(a.lastAt, a.startedAt) : Date.now(); delete a.blocks; delete a.plan; delete a.lastAt;
  /* у вільному тренуванні незроблене не є пропущеним */
  if (a.free) { Object.entries(a.entries).forEach(([id, e]) => { if (!doneSets(e).length && !e.note) delete a.entries[id]; }); delete a.free; delete a.open; }
  ui.pick = null; ui.notes = {};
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
  const cur = view === "workout" ? "today" : view === "edit" || view === "csv" || view === "cycle" ? "programs" : view === "hedit" ? "history" : view;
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
/* програму ще не вибрано. Перенесена історія без тренувань базової програми вибором не вважається */
const isNew = () => !S.settings.started && !S.draft && !S.active && !S.current && !S.programs.length && !S.sessions.some(s => dayOf(s.dayId));
function vWelcome() {
  const opt = (act, name, txt, pri) => `<div class="card ${pri ? "today" : ""}"><h3>${name}</h3><div class="mut sm" style="margin:4px 0 12px">${txt}</div><button class="btn ${pri ? "pri" : ""} full" data-act="${act}">Вибрати</button></div>`;
  return `<h1>Привіт!</h1><div class="mut sm">${S.sessions.length ? `Історія на місці: ${workouts(S.sessions.length)}. Лишилось вибрати програму, її` : "З чого почнемо? Програму"} потім можна змінити будь-коли.</div>
    ${opt("prognew", "Створити свою програму", "Вибери вправи, підходи й повторення для кожного тренування.", true)}
    ${opt("csvopen", "Створити з ШІ", "Опиши, чого хочеш. Апка дасть готове завдання для ШІ й перетворить його відповідь на програму.")}
    ${opt("welbase", "Взяти готову", `Два тренування на все тіло: ${BASE.days.map(d => esc(d.blocks.map(b => b.name.toLowerCase()).join(", "))).join("; ")}.`)}
    ${S.sessions.length ? "" : opt("welcloud", "У мене вже є дані", "Підключи хмару або віднови резервну копію.")}`;
}
function vToday() {
  if (isNew()) return vWelcome();
  const next = nextDay(), cp = curProgram();
  let h = `<h1>Тренування</h1><div class="mut sm">Програма: ${esc(cp.name)}</div>`;
  if (Sync.cfg && Sync.cfg.auth) h += `<div class="banner warn">Історія не зберігається в хмару. ${esc(Sync.cfg.err)}</div>`;
  if (S.active) h += `<div class="card today"><div class="row"><div class="sp"><h3>${esc(sessName(S.active))}</h3><div class="mut sm">Триває ${dur(Date.now() - S.active.startedAt)}</div></div><button class="btn pri" data-act="resume">Продовжити</button></div></div>`;
  if (cp.cyc) return h + cycToday(cp);
  if (!S.active) h += `<div class="mut sm">Наступне за чергою: ${esc(next.name)}</div>`;
  P.forEach(d => {
    const last = finished().find(s => s.dayId === d.id), hot = d === (dayOf(ui.pick) || next) && !S.active;
    h += `<div class="card daycard ${hot ? "today" : ""}" data-act="pickday" data-d="${d.id}"><h3>${esc(d.name)}</h3><div class="mut sm">${last ? "Востаннє " + dateLabel(last.startedAt) : "Ще не було"}</div>
      ${d.blocks.map(b => `${b.name ? `<div class="blk">${esc(b.name)}</div>` : ""}<ul class="exlist">${b.ex.map(id => `<li><span>${esc(EX[id].name)}</span><span class="plan">${planTxt(withPlan(id, d.plan))}</span></li>`).join("")}</ul>`).join("")}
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
  const ex = withPlan(id, S.active.plan), e = S.active.entries[id], L = lastEntry(id);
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
      <div class="meta">${ex.hint ? esc(ex.hint) + " · " : ""}${id === "bench" && S.active.cyc ? cycTxt(S.active.cyc, S.active.cyc.step).join(", ") : `${planTxt(ex)} · RIR ${ex.rir}`} · відпочинок ${mmss(ex.rest)}</div></div></div>
    ${id === "bench" && S.active.cyc ? cycLine(S.active.cyc) : sugLine(ex)}
    <table class="sets"><tr><th>#</th><th>Минулого</th><th>${ex.bw ? "+Кг" : ex.perHand ? "Кг/рука" : "Кг"}</th><th>Повт</th><th>RIR</th><th>✓</th></tr>${rows}</table>
    ${noteOpen ? `<div style="padding:0 12px"><textarea class="note" placeholder="Нотатка: хват, самопочуття…" data-ex="${id}" data-f="note">${esc(e.note)}</textarea></div>` : ""}
    <div class="exfoot"><button class="btn sm" data-act="addset" data-ex="${id}">+ Підхід</button><button class="btn sm" data-act="delset" data-ex="${id}">− Підхід</button>${noteOpen ? "" : `<button class="btn sm" data-act="note" data-ex="${id}">Нотатка</button>`}${S.active.free ? `<button class="btn sm" data-act="fclose" data-ex="${id}">Згорнути</button>` : `<button class="btn sm" data-act="swap" data-ex="${id}">Замінити</button>`}</div></div>`;
}
function vWorkout() {
  const a = S.active; if (!a) { view = "today"; return vToday(); }
  let h = `<div class="whead"><div class="row"><div class="sp"><div style="font-weight:700">${esc(sessName(a))}</div><div class="mut xs"><span id="elapsed">${durClock(Date.now() - a.startedAt)}</span></div></div>
    <button class="btn ok sm" data-act="finish">Завершити</button></div></div>`;
  a.blocks.forEach(b => { h += (b.name ? `<h2>${esc(b.name)}</h2>` : "") + b.ex.map(id => a.free && !a.open[id] ? freeRow(id) : exCard(id)).join(""); });
  if (a.free) h += `<button class="btn full" style="margin-top:4px;min-height:44px" data-act="wnew">+ Вправа</button>`;
  h += `<div style="margin:18px 0"><button class="btn bad full" data-act="cancel">Скасувати тренування</button></div>`;
  return h;
}
function infoSheet(id) {
  const ex = withPlan(id, S.active && S.active.plan);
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
  if (a.cyc && a.cyc.step === CYC_N - 1 && doneSets(a.entries.bench).length) {
    const was = benchTop(a.id), now = Math.max(...doneSets(a.entries.bench).map(x => num(x.w))), d = was ? now - was.w : 0;
    h += `<h3 style="margin-top:16px">Цикл завершено</h3><div class="kv"><span class="mut">Ціль</span><b>${fmt(a.cyc.goal)} кг</b><span class="mut">Результат</span><b>${fmt(now)} кг</b>${was ? `<span class="mut">До цього</span><b>${fmt(was.w)} кг (${d > 0 ? "+" : d < 0 ? "−" : ""}${fmt(Math.abs(d))})</b>` : ""}</div>`;
  }
  if (cycMissed(a)) h += `<div class="banner warn">Не всі заплановані підходи жиму вийшли. Повторити цей день чи йти далі за планом?</div><button class="btn full" data-act="cycagain" data-id="${a.id}">Повторити цей день</button>`;
  if (Sync.cfg) h += `<div class="mut sm" style="margin-top:14px" data-syncst="1">${esc(syncTxt())}</div>`;
  h += `<button class="btn pri full" style="margin-top:16px" data-act="closeov">${cycMissed(a) ? "Далі за планом" : "Готово"}</button>`;
  openSheet(h);
}
/* ---------- program from CSV ---------- */
const CSV_COLS = ["тренування", "група", "вправа", "підходи", "повтори_від", "повтори_до", "rir", "відпочинок_с", "тип", "основна_група", "допоміжні"];
const CSV_TYPES = { "загальна": "std", "на руку": "hand", "власна вага": "bw" };
const norm = t => String(t || "").toLowerCase().replace(/[’ʼ`‘´]/g, "'").replace(/[\s_]+/g, " ").replace(/^[\s"'.*-]+|[\s"'.*-]+$/g, "");
function csvCells(line, sep) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += ch; i++; } else q = false; } else cur += ch; }
    else if (ch === '"' && !cur.trim()) { q = true; cur = ""; }
    else if (ch === sep) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim()); return out;
}
/* Повертає { name, rows, errors }. Зайвий текст ШІ навколо таблиці пропускається */
function parseCsv(text) {
  const all = String(text).replace(/^\uFEFF/, "").split(/\r\n|\r|\n/), errors = [], rows = [];
  let head = null, sep = ",", start = -1, name = "";
  for (let i = 0; i < all.length && !head; i++) {
    const m = all[i].match(/^\s*#\s*(.+)/); if (m) { name = m[1].replace(/^(назва( програми)?|програма)\s*:\s*/i, "").trim(); continue; }
    for (const sp of [",", ";", "\t"]) {
      const c = csvCells(all[i], sp).map(norm);
      if (c.includes("вправа") && c.includes("підходи")) { head = c; sep = sp; start = i; break; }
    }
  }
  if (!head) return { name, rows, errors: ["Не знайдено рядок заголовків. Він має починатися так: " + CSV_COLS.slice(0, 4).join(",")] };
  const at = k => head.indexOf(norm(k)), miss = ["тренування", "повтори_від", "повтори_до"].filter(k => at(k) < 0);
  if (miss.length) return { name, rows, errors: ["Бракує колонок: " + miss.join(", ")] };
  const muscle = t => { const n = norm(t), m = MUSCLES.find(([id, l]) => id === n || norm(l) === n || norm(l.replace(/\s*\(.*\)/, "")) === n); return m ? m[0] : null; };
  for (let i = start + 1; i < all.length; i++) {
    const line = all[i], no = `Рядок ${i + 1}`;
    if (!line.trim() || /^\s*#/.test(line)) continue;
    if (/^\s*```/.test(line)) break;
    const c = csvCells(line, sep), g = k => (at(k) < 0 ? "" : c[at(k)] || "");
    if (c.length === 1) { if (rows.length) break; continue; }
    if (c.length > head.length && c.slice(head.length).some(Boolean)) { errors.push(`${no}: забагато колонок. Текст із комами має бути в лапках`); continue; }
    const day = g("тренування"), ex = g("вправа");
    if (!day || !ex) { errors.push(`${no}: немає назви ${day ? "вправи" : "тренування"}`); continue; }
    const range = g("повтори_від").match(/^(\d+)\s*[-–]\s*(\d+)$/), rest = g("відпочинок_с").match(/^(\d+):(\d\d)$/);
    const r0 = num(range ? range[1] : g("повтори_від")), r1 = num(range ? range[2] : g("повтори_до") || g("повтори_від"));
    const plan = { sets: num(g("підходи")), reps: [r0, r1], rir: g("rir") ? num(g("rir")) : 3, rest: rest ? rest[1] * 60 + +rest[2] : g("відпочинок_с") ? num(g("відпочинок_с")) : 120 };
    const err = planError(plan); if (err) { errors.push(`${no}, ${ex}: ${err}`); continue; }
    const type = norm(g("тип")), main = g("основна_група"), sup = g("допоміжні").split(/[+;|/]/).map(x => x.trim()).filter(Boolean);
    if (type && !CSV_TYPES[type]) { errors.push(`${no}, ${ex}: невідомий тип «${g("тип")}». Можна: ${Object.keys(CSV_TYPES).join(", ")}`); continue; }
    const bad = [main].concat(sup).filter(x => x && !muscle(x)); if (bad.length) { errors.push(`${no}, ${ex}: невідома група м'язів «${bad.join("», «")}»`); continue; }
    rows.push({ no, day, group: g("група"), name: ex, plan, type: CSV_TYPES[type] || "std", main: main ? muscle(main) : "", sup: sup.map(muscle).filter(x => x !== muscle(main)) });
  }
  if (!rows.length && !errors.length) errors.push("Після заголовків немає жодної вправи");
  return { name, rows, errors };
}
/* назви з CSV звіряємо з наявними вправами; решту можна створити або прив'язати вручну */
function checkCsv() {
  const c = ui.csv, res = parseCsv(c.text); c.map = {}; TMP = {};
  const known = Object.fromEntries(Object.values(EX).map(x => [norm(x.name), x.id]));
  res.rows.forEach(r => {
    r.key = norm(r.name); if (r.key in c.map) return;
    c.map[r.key] = known[r.key] || "";
    if (known[r.key]) return;
    r.tmp = "new-" + Object.keys(TMP).length;
    TMP[r.tmp] = Object.assign({ id: r.tmp, key: r.key, name: r.name, icon: r.type === "bw" ? "pullup" : r.type === "hand" ? "dumbbell" : "barbell", inc: r.type === "hand" ? 2 : 2.5, main: r.main, sup: r.sup, bw: r.type === "bw", perHand: r.type === "hand" }, r.plan);
  });
  c.name = res.name || c.name || "Програма від ШІ"; c.res = res;
}
const csvId = key => ui.csv.map[key] || (Object.values(TMP).find(x => x.key === key) || {}).id;
function csvDays() {
  const days = [];
  ui.csv.res.rows.forEach(r => {
    let d = days.find(x => norm(x.name) === norm(r.day)); if (!d) days.push(d = { name: r.day, blocks: [], ex: [], plan: {}, dup: [] });
    const id = csvId(r.key);
    if (d.ex.includes(id)) { d.dup.push(`${r.no}: «${exAny(id).name}» вже є в «${d.name}»`); return; }
    let b = d.blocks.find(x => norm(x.name) === norm(r.group)); if (!b) d.blocks.push(b = { name: r.group, ex: [] });
    b.ex.push(id); d.plan[id] = r.plan;
  });
  /* тренування без групи не може стояти після групи: інакше вправи візуально потраплять у чужу */
  days.forEach(d => { d.blocks.sort((a, b) => !!a.name - !!b.name); d.ex = d.blocks.flatMap(b => b.ex); });
  return days;
}
function saveCsv() {
  const c = ui.csv, days = csvDays(), name = c.name.trim();
  if (!name) { toast("Вкажи назву програми"); return; }
  if (c.res.errors.length || days.some(d => d.dup.length)) { toast("Спершу виправ помилки"); return; }
  const ids = {};
  new Set(days.flatMap(d => d.ex)).forEach(id => { if (EX[id]) return; const x = clone(TMP[id]); delete x.key; ids[id] = x.id = uid(); upsert(S.exs, x); });
  const real = id => ids[id] || id, p = { id: uid(), name, days: days.map(d => ({ id: uid(), name: d.name, blocks: d.blocks.map(b => ({ name: b.name, ex: b.ex.map(real) })), plan: Object.fromEntries(d.ex.map(id => [real(id), d.plan[id]])) })) };
  upsert(S.programs, p); S.current = { id: p.id, rev: Date.now() };
  ui.csv = null; TMP = {}; ui.pick = null; commit(); view = "today"; render(); toTop(); toast("Програму додано");
}
function csvPrompt() {
  const c = ui.csv, label = Object.fromEntries(MUSCLES), list = Object.values(EX).filter(x => !x.hidden);
  return `Склади мені програму силових тренувань і поверни її як CSV, щоб я завантажив її у свій трекер.
${c.wish.trim() ? `\nЩО Я ХОЧУ\n${c.wish.trim()}\n` : ""}
ФОРМАТ
Перший рядок: # назва програми. Другий рядок: заголовки. Далі один рядок на кожну вправу. Поверни лише CSV в одному блоці коду, пояснення дай окремо після нього.

# Верх/Низ
${CSV_COLS.join(",")}
Верх,Груди,Жим лежачи,4,6,8,2,180,загальна,Грудні,Трицепс+Передня дельта
Верх,Спина,Тяга гантелі в нахилі,3,8,12,2,120,на руку,Верх спини,Широкі (спина)+Біцепс
Низ,Ноги,Присідання,4,6,10,2,180,загальна,Стегна,Сідниці

ПРАВИЛА
- тренування: назва дня. Тренування йдуть по колу в тому порядку, в якому стоять у файлі.
- група: заголовок усередині тренування, може бути порожнім.
- вправа: якщо вона є у списку нижче, пиши назву точно так само, інакше загубиться моя історія. Одна вправа в одному тренуванні лише раз.
- підходи 1-20, повтори 1-200, rir 0-10 (скільки повторень лишити в запасі), відпочинок_с у секундах, 5-1800. Усе цілі числа.
- тип: ${Object.keys(CSV_TYPES).join(", ")}. «на руку» для гантелей, де записую вагу однієї.
- основна_група: рівно одна. допоміжні: через знак +, можна порожньо. Дозволені групи: ${MUSCLES.map(m => m[1]).join(", ")}.
- Не став ком усередині назв.

МОЇ ВПРАВИ
${list.map(x => `- ${x.name}${label[x.main] ? ` (${label[x.main].toLowerCase()})` : ""}`).join("\n")}
${c.hist ? `\nМОЇ ДАНІ\n${aiText(3, true)}` : ""}`;
}
function vCsv() {
  const c = ui.csv; if (!c) { view = "programs"; return vPrograms(); }
  return `<h1>Програма з ШІ</h1><div class="mut sm">Скопіюй завдання, віддай його будь-якому ШІ, а відповідь встав сюди.</div>
    <h2>1. Завдання для ШІ</h2><div class="card"><div class="field" style="margin-top:0"><label class="mut sm" for="csvwish">Чого хочеш від програми</label><textarea id="csvwish" rows="3" data-cf="wish" placeholder="3 дні на тиждень, більше на спину, до години">${esc(c.wish)}</textarea></div>
      <label class="row"><input type="checkbox" data-ch="hist" ${c.hist ? "checked" : ""}> <span>Додати поточну програму й тренування за 3 місяці</span></label>
      <button class="btn pri full" style="margin-top:12px" data-act="csvcopy">Скопіювати завдання</button></div>
    <h2>2. Відповідь ШІ</h2><div class="card"><div class="field" style="margin-top:0"><label class="mut sm" for="csvtext">Встав CSV або вибери файл</label><textarea id="csvtext" rows="5" data-cf="text" autocapitalize="off" spellcheck="false" placeholder="${CSV_COLS.slice(0, 4).join(",")}…">${esc(c.text)}</textarea><input type="file" data-ch="file" accept=".csv,.txt,text/csv,text/plain" aria-label="Файл CSV"></div>
      <button class="btn pri full" data-act="csvcheck">Перевірити</button></div>
    <div id="csvres">${c.res ? csvPreview() : ""}</div>
    <button class="btn full" style="margin-top:16px" data-act="csvclose">Закрити</button>`;
}
/* наскільки назви схожі: частка спільних початків слів */
function alike(a, b) { const w = t => norm(t).split(" ").filter(x => x.length > 2).map(x => x.slice(0, 5)), A = w(a), B = w(b); return A.filter(x => B.includes(x)).length / Math.max(1, Math.min(A.length, B.length)); }
function csvPreview() {
  const c = ui.csv, days = csvDays(), errors = c.res.errors.concat(days.flatMap(d => d.dup)), fresh = Object.values(TMP);
  let h = `<h2>3. Перегляд</h2>`;
  if (errors.length) h += `<div class="banner warn"><b>Треба виправити:</b><ul style="margin:6px 0 0;padding-left:18px">${errors.slice(0, 12).map(e => `<li>${esc(e)}</li>`).join("")}</ul>${errors.length > 12 ? `<div>Ще ${errors.length - 12}</div>` : ""}</div><button class="btn full" data-act="csverr">Скопіювати помилки для ШІ</button>`;
  if (!days.length) return h;
  if (fresh.length) h += `<div class="card"><h3>Нові вправи</h3><div class="mut sm">Якщо це твоя вправа під іншою назвою, вибери її, щоб не загубити історію.</div>${fresh.map((x, i) => {
    const list = Object.values(EX).map(e => [e, alike(x.name, e.name)]).sort((p, q) => q[1] - p[1] || p[0].name.localeCompare(q[0].name, "uk")), top = list[0], got = c.map[x.key];
    return `<div class="field"><label for="cm${i}"><b>${esc(x.name)}</b>${!got && top && top[1] > 0.5 ? ` <span class="pill warn">Схожа: ${esc(top[0].name)}</span>` : ""}${!got && !x.main ? ` <span class="pill warn">Без групи м'язів</span>` : ""}</label><select id="cm${i}" data-cm="${x.id}"><option value="">Створити нову</option>${list.map(([e]) => `<option value="${e.id}" ${got === e.id ? "selected" : ""}>${esc(e.name)}</option>`).join("")}</select></div>`; }).join("")}</div>`;
  h += `<div class="field"><label class="mut sm" for="csvname">Назва програми</label><input id="csvname" data-cf="name" autocomplete="off" value="${esc(c.name)}"></div>`;
  days.forEach(d => { h += `<div class="card daycard" style="cursor:auto"><h3>${esc(d.name)}</h3>${d.blocks.map(b => `${b.name ? `<div class="blk">${esc(b.name)}</div>` : ""}<ul class="exlist">${b.ex.map(id => `<li><span>${esc(exAny(id).name)}${EX[id] ? "" : ` <span class="pill acc">нова</span>`}</span><span class="plan">${planTxt(d.plan[id])}</span></li>`).join("")}</ul>`).join("")}</div>`; });
  return h + `<button class="btn full" data-act="load" data-id="csv">Навантаження на м'язи</button><button class="btn ok full" style="margin-top:8px" data-act="csvsave" ${errors.length ? "disabled" : ""}>Додати програму</button>`;
}
async function readCsvFile(f) {
  const buf = await f.arrayBuffer(); let txt;
  /* Excel на Windows часто зберігає не в UTF-8 */
  try { txt = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (e) { txt = new TextDecoder("windows-1251").decode(buf); }
  if (!ui.csv) return;
  ui.csv.text = txt; checkCsv(); render(); showCsvRes();
}
function showCsvRes() { const el = $("#csvres"); if (el) el.scrollIntoView({ block: "start" }); }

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
const aiSessions = (m = ui.ai.m) => { const from = m ? monthsAgo(m) : 0; return finished().filter(s => s.startedAt >= from).reverse(); };
function aiText(m = ui.ai.m, prog = ui.ai.prog) {
  const list = aiSessions(m), one = t => String(t).replace(/\s+/g, " ").trim(), used = new Set();
  const body = list.map(s => {
    const rows = Object.entries(s.entries).map(([id, e]) => {
      const ex = EX[id] || { name: id }, done = doneSets(e), note = one(e.note || "");
      if (!done.length && !note) return "";
      if (ex.perHand) used.add("hand");
      return `- ${ex.name}${ex.perHand ? " (на руку)" : ""}: ${done.length ? shortSets(ex, done) : "пропущено"}${note ? ` [${note}]` : ""}`;
    }).filter(Boolean);
    return `${dmy(s.startedAt)}, ${sessName(s)}, ${dur(s.finishedAt - s.startedAt)}\n${rows.join("\n")}`;
  });
  let h = `Мої силові тренування, ${m ? `${dmy(monthsAgo(m))}–${dmy(Date.now())}` : "весь час"}: ${workouts(list.length)}, від старих до нових.
Формат: вага × повторення кожного підходу. Число після @ це RIR (скільки повторень лишалося в запасі), у [дужках] нотатка.${used.has("hand") ? " «На руку»: вага однієї гантелі." : ""}\n`;
  if (prog) {
    const { by } = muscleLoad(P);
    h += `\nПОТОЧНА ПРОГРАМА: ${curProgram().name}${curProgram().cyc ? ` (ціль ${fmt(curProgram().cyc.goal)} кг, 6 тижнів, ${cycStep(curProgram()) < CYC_N ? "далі " + cycTitle(cycStep(curProgram())).toLowerCase() : "завершено"})` : ""}, тренування по колу. Формат: підходи × повторення, цільовий RIR, відпочинок.\n` +
      P.map(d => `${d.name}\n${d.ex.map(id => withPlan(id, d.plan)).map(x => `- ${x.name}: ${planTxt(x)}, RIR ${x.rir}, ${mmss(x.rest)}`).join("\n")}`).join("\n") +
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
  let h = `<h1>Історія</h1><div class="mut sm">${workouts(list.length)}${list.length ? " " + sinceLabel(list[list.length - 1].startedAt) : ""}</div>`;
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
    if (p.cyc) {
      const st = cycStep(p), end = st >= CYC_N;
      h += `<div class="card ${on ? "today" : ""}"><div class="row"><h3 class="sp">${esc(p.name)}</h3>${on ? `<span class="pill acc">Поточна</span>` : ""}</div>
        <div class="mut sm" style="margin:4px 0 10px">${end ? `Завершено. ${cycDone(p)}` : `Ціль: ${fmt(p.cyc.goal)} кг. Далі: ${cycTitle(st).toLowerCase()}`}</div>
        ${ui.confirmDel === p.id ? `<div class="row"><span class="sm mut sp">Видалити цикл? Історія лишиться.</span><button class="btn sm" data-act="delno">Ні</button><button class="btn sm bad" data-act="progdelyes" data-id="${p.id}">Видалити</button></div>`
        : `<div class="row" style="flex-wrap:wrap">${end ? "" : `<button class="btn sm" data-act="cycedit" data-id="${p.id}">Ціль і вправи</button>`}<button class="btn sm" data-act="load" data-id="${p.id}">Навантаження</button>${on ? `<button class="btn sm" data-act="cycleave">${end ? "Повернутись до програми" : "Зупинити"}</button>` : `${end ? "" : `<button class="btn sm pri" data-act="progsel" data-id="${p.id}">Продовжити</button>`}<button class="btn sm bad" data-act="del" data-id="${p.id}">Видалити</button>`}</div>`}</div>`;
      return;
    }
    h += `<div class="card ${on ? "today" : ""}"><div class="row"><h3 class="sp">${esc(p.name)}</h3>${on ? `<span class="pill acc">Поточна</span>` : ""}</div>
      <div class="mut sm" style="margin:4px 0 10px">${p.days.map(d => esc(d.name)).join(" → ")}</div>
      ${ui.confirmDel === p.id ? `<div class="row"><span class="sm mut sp">Видалити програму?</span><button class="btn sm" data-act="delno">Ні</button><button class="btn sm bad" data-act="progdelyes" data-id="${p.id}">Видалити</button></div>`
      : `<div class="row" style="flex-wrap:wrap"><button class="btn sm" data-act="load" data-id="${p.id}">Навантаження</button>${on ? "" : `<button class="btn sm pri" data-act="progsel" data-id="${p.id}">Вибрати</button>`}<button class="btn sm" data-act="progedit" data-id="${p.id}">Редагувати</button><button class="btn sm" data-act="progcopy" data-id="${p.id}">Копіювати</button>${on ? "" : `<button class="btn sm bad" data-act="del" data-id="${p.id}">Видалити</button>`}</div>`}</div>`;
  });
  return h + `<button class="btn pri full" style="margin-top:8px" data-act="prognew">+ Нова програма</button><button class="btn full" style="margin-top:8px" data-act="csvopen">Створити з ШІ або CSV</button>${programs().some(p => p.cyc && cycStep(p) < CYC_N) ? "" : `<button class="btn full" style="margin-top:8px" data-act="cycnew">Цикл на жим, 6 тижнів</button>`}`;
}
function vEdit() {
  const d = S.draft; if (!d) { view = "today"; return vToday(); }
  const mv = (di, i, n) => `<button class="mv" data-act="up" data-di="${di}" data-i="${i}" ${i ? "" : "disabled"} aria-label="вище">↑</button><button class="mv" data-act="down" data-di="${di}" data-i="${i}" ${i < n - 1 ? "" : "disabled"} aria-label="нижче">↓</button><button class="mv" data-act="rmitem" data-di="${di}" data-i="${i}" aria-label="прибрати">✕</button>`;
  let h = `<h1>${d.isNew ? "Нова програма" : "Редагування"}</h1><div class="field"><label class="mut sm" for="dname">Назва програми</label><input id="dname" data-df="name" autocomplete="off" value="${esc(d.name)}"></div>`;
  d.days.forEach((x, di) => {
    h += `<div class="card"><div class="field" style="margin-top:0"><label class="mut sm" for="dday${di}">Назва тренування</label><input id="dday${di}" data-df="day" data-di="${di}" autocomplete="off" value="${esc(x.name)}"></div>
      ${x.items.map((it, i) => `<div class="edrow">${it.ex
        ? `<button class="nm" data-act="planedit" data-di="${di}" data-i="${i}" data-ex="${it.ex}">${esc(EX[it.ex] ? EX[it.ex].name : "?")}<div class="mut xs">${EX[it.ex] ? (x => `${planTxt(x)} · RIR ${x.rir} · ${mmss(x.rest)}`)(Object.assign({}, EX[it.ex], it.p)) : ""}</div></button>`
        : `<input class="hd" data-df="head" data-di="${di}" data-i="${i}" autocomplete="off" placeholder="Назва групи" aria-label="назва групи" value="${esc(it.h)}">`}${mv(di, i, x.items.length)}</div>`).join("")}
      <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn sm pri" data-act="picker" data-di="${di}">+ Вправа</button><button class="btn sm" data-act="addhead" data-di="${di}">+ Група</button><span class="sp"></span>${d.days.length > 1 ? `<button class="btn sm bad" data-act="rmday" data-di="${di}">Прибрати</button>` : ""}</div></div>`;
  });
  return h + `<button class="btn full" data-act="addday">+ Тренування</button><button class="btn full" style="margin-top:8px" data-act="load" data-id="draft">Навантаження на м'язи</button>
    <div class="row" style="margin-top:16px"><button class="btn sp" data-act="draftx">Скасувати</button><button class="btn ok sp" data-act="draftsave">Зберегти</button></div>`;
}
function vProgress() {
  const ex = EX[ui.progEx], pts = [], all = finished(); let best = null, top = null;
  all.slice().reverse().forEach(s => {
    const done = doneSets(s.entries[ex.id]);
    if (!done.length) return;
    const score = x => ex.bw ? num(x.r) : e1rm(num(x.w), num(x.r));
    done.forEach(x => { if (!best || score(x) > score(best)) best = x;
      /* найбільша вага, а для неї найбільше повторів; без додаткової ваги не показуємо */
      if (num(x.w) > 0 && (!top || num(x.w) > num(top.x.w) || (num(x.w) === num(top.x.w) && num(x.r) > num(top.x.r)))) top = { x, t: s.startedAt }; });
    const d = new Date(s.startedAt), y = ex.bw ? done.reduce((n, x) => n + num(x.r), 0) : Math.max(...done.map(score));
    pts.push({ y: Math.round(y * 10) / 10, l: `${d.getDate()}.${pad(d.getMonth() + 1)}${d.getFullYear() === new Date().getFullYear() ? "" : "." + d.getFullYear()}`, s, done });
  });
  /* вправи поза поточною програмою показуємо, якщо в них є історія */
  const inP = new Set(P.flatMap(d => d.ex)), other = Object.keys(EX).filter(k => !inP.has(k) && (k === ex.id || finished().some(s => doneSets(s.entries[k]).length)));
  const groups = other.length ? P.concat({ name: "Інші вправи", ex: other }) : P;
  const seg = [["ex", "Вправи"], ["week", "М'язи за тиждень"]].map(([k, l]) => `<button class="chip ${ui.progTab === k ? "on" : ""}" aria-pressed="${ui.progTab === k}" data-act="progtab" data-id="${k}">${l}</button>`).join("");
  let h = `<h1>Прогрес</h1><div class="mut sm">${workouts(all.length)}${all.length ? " " + sinceLabel(all[all.length - 1].startedAt) : ""}</div><div class="chips">${seg}</div>`;
  if (ui.progTab === "week") return h + weekView();
  h += `
    <div class="field" style="margin:14px 0"><select data-prog="1" aria-label="вправа">${groups.map(d => `<optgroup label="${esc(d.name)}">${d.ex.map(k => `<option value="${k}" ${k === ex.id ? "selected" : ""}>${esc(EX[k].name)}</option>`).join("")}</optgroup>`).join("")}</select></div>
    <div class="card"><h3>${esc(ex.name)}</h3><div class="mut sm" style="margin-bottom:8px">${ex.bw ? "Повторів разом за тренування" : "Розрахунковий максимум на 1 повтор, кг"}${pts.length ? `<br>${workouts(pts.length)} ${sinceLabel(pts[0].s.startedAt)}` : ""}</div>${chart(pts)}`;
  if (top) h += `<div class="sm" style="margin-top:10px">Найбільша вага: <b>${ex.bw ? "+" : ""}${fmt(num(top.x.w))} кг × ${fmt(num(top.x.r))}</b> <span class="mut">${dateLabel(top.t)}</span></div>`;
  if (best) h += `<div class="sm" style="margin-top:${top ? 4 : 10}px">Найкращий підхід: <b>${setTxt(ex, best)}</b></div>`;
  if (pts.length) h += `<table class="mini" style="margin-top:10px">${pts.slice().reverse().map(p => `<tr><td class="mut">${dateLabel(p.s.startedAt)}</td><td>${p.done.map(x => setTxt(ex, x)).join(", ")}</td></tr>`).join("")}</table>`;
  return h + `</div>`;
}
/* id, назва, акцент, тло. Кольори теми описані в index.html; вибір зберігається лише на цьому пристрої */
const THEMES = [["yellow", "Жовта", "#f2c230", "#17181a"], ["red", "Червона", "#ff7468", "#17181a"], ["blue", "Синя", "#6fb0ff", "#17181a"], ["green", "Зелена", "#62d08c", "#17181a"], ["pink", "Рожева", "#ff94c6", "#17181a"], ["chalk", "Крейда", "#c8202f", "#e9ecee"]];
const themeId = () => THEMES.some(t => t[0] === S.settings.theme) ? S.settings.theme : "yellow";
function applyTheme() {
  const id = themeId(), r = document.documentElement;
  if (r.dataset.theme === id) return;
  r.dataset.theme = id; document.querySelector('meta[name="theme-color"]').content = THEMES.find(t => t[0] === id)[3];
}
function vSettings() {
  const st = S.settings;
  return `<h1>Налаштування</h1><div class="mut sm">${Sync.cfg ? "Дані зберігаються на пристрої та в хмарі" : "Дані зберігаються лише на цьому пристрої"}</div>
  <div class="card">
    <label class="row"><input type="checkbox" ${st.sound ? "checked" : ""} data-set="sound"> <span>Звук наприкінці відпочинку</span></label>
  </div>
  <h2>Тема</h2>
  <div class="card themes">${THEMES.map(([id, name, acc, bg]) => `<button class="theme ${themeId() === id ? "on" : ""}" aria-pressed="${themeId() === id}" data-act="theme" data-id="${id}"><span style="background:${bg};border-color:${acc}"></span>${name}</button>`).join("")}</div>
  <h2>Хмара</h2>
  <div class="card">${Sync.cfg ? `<div class="sm" data-syncst="1">${esc(syncTxt())}</div>` : `<div class="mut sm">Історія сама зберігатиметься у твій приватний репозиторій GitHub після кожного тренування.</div>`}${Sync.cfg ? `<div class="mut xs" style="margin-top:4px">${esc(Sync.cfg.repo)}</div>` : ""}
    ${!Sync.cfg || Sync.cfg.auth ? `<div class="field"><label class="mut sm" for="syncrepo">Приватний репозиторій</label><input id="syncrepo" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="власник/назва" value="${esc(Sync.cfg ? Sync.cfg.repo : st.repo || "")}"></div><div class="field"><label class="mut sm" for="synctok">Токен GitHub</label><input id="synctok" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></div><button class="btn sm pri" data-act="syncon">Підключити</button>` : ""}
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
  applyTheme();
  const app = $("#app");
  const y = $("#main").scrollTop;
  /* інакше iOS може не повернути екран на місце, коли поле з клавіатурою зникає */
  if ($("#app").contains(document.activeElement)) document.activeElement.blur();
  let h;
  if (view === "workout") h = vWorkout();
  else if (view === "programs") h = vPrograms();
  else if (view === "edit") h = vEdit();
  else if (view === "csv") h = vCsv();
  else if (view === "cycle") h = vCycle();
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
      const left = Object.entries(S.active.entries).reduce((n, [id, e]) => n + (e.sets ? e.sets.filter(x => !x.done && (!S.active.free || isFinite(num(x.r)))).length : 0), 0);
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
    case "synconyes": syncConnect(t, true); break;
    case "theme": S.settings.theme = t.dataset.id; save(); render(); break;
    case "welbase": S.settings.started = true; save(); render(); break;
    case "welcloud": view = "settings"; render(); toTop(); { const el = $("#syncrepo"); if (el) el.scrollIntoView({ block: "center" }); } break;
    case "syncnow": Sync.run().then(ok => { render(); if (ok) toast("Синхронізовано"); }); break;
    case "syncoff": Sync.disconnect(); render(); toast("Хмару відключено"); break;
    case "load": ui.load = { id: t.dataset.id, day: -1, open: null }; loadSheet(); break;
    case "csvopen": if (!ui.csv) ui.csv = { wish: "", hist: true, text: "", name: "", res: null, map: {} }; view = "csv"; render(); toTop(); break;
    case "csvclose": ui.csv = null; TMP = {}; view = "programs"; render(); toTop(); break;
    case "csvcopy": copyText(csvPrompt()); break;
    case "csvcheck": if (!ui.csv.text.trim()) { toast("Встав відповідь ШІ або вибери файл"); break; } checkCsv(); render(); showCsvRes(); break;
    case "csverr": copyText(`Виправ CSV і поверни його повністю в одному блоці коду. Помилки:\n${ui.csv.res.errors.concat(csvDays().flatMap(d => d.dup)).map(e => "- " + e).join("\n")}`); break;
    case "csvsave": saveCsv(); break;
    case "cycnew": cycOpen(null); break;
    case "cycedit": cycOpen(programs().find(p => p.id === t.dataset.id)); break;
    case "cycx": ui.cyc = null; view = "programs"; render(); toTop(); break;
    case "cycsave": cycSave(); break;
    case "cycpick": cycPick(+t.dataset.di); break;
    case "cycadd": ui.cyc.ex[+t.dataset.di].push(ex); closeSheet(); render(); break;
    case "cycrm": ui.cyc.ex[+t.dataset.di].splice(+t.dataset.i, 1); render(); break;
    case "cycleave": cycLeave(); break;
    case "cycskip": ask("Пропустити цей день?", `${cycTitle(cycStep(curProgram()))}. Повернутись до нього не можна.`, "Пропустити", 'data-act="cycskipyes"'); break;
    case "cycskipyes": { const p = clone(curProgram()); p.cyc.skip = cycStep(p) + 1; upsert(S.programs, p); closeSheet(); commit(); render(); toTop(); break; }
    case "cycagain": { const s = S.sessions.find(x => x.id === t.dataset.id); if (s) { s.cyc.again = true; upsert(S.sessions, s); save(); Sync.push(); } closeSheet(); render(); break; }
    case "progtab": ui.progTab = t.dataset.id; render(); break;
    case "weekopen": ui.weekOpen = ui.weekOpen === t.dataset.id ? null : t.dataset.id; render(); break;
    case "swap": swapSheet(ex); break;
    case "fopen": freeOpen(ex, true); break;
    case "fclose": freeOpen(ex, false); break;
    case "wnew": addSheet(); break;
    case "wpick": addAsk(ex); break;
    case "wadd": addToday(ex, !!t.dataset.keep); break;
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
    case "pick": S.draft.days[+t.dataset.di].items.push({ ex, p: planOf(EX[ex]) }); save(); closeSheet(); render(); break;
    case "exnew": exSheet(null, t.dataset.di); break;
    case "exedit": exSheet(ex); break;
    case "planedit": if (EX[ex]) planSheet(+t.dataset.di, +t.dataset.i); break;
    case "plansave": savePlan(+t.dataset.di, +t.dataset.i); break;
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
  if (t.dataset.cf && ui.csv) {
    ui.csv[t.dataset.cf] = t.value;
    if (t.dataset.cf === "text" && ui.csv.res) { ui.csv.res = null; $("#csvres").innerHTML = ""; }
    return;
  }
  if (t.dataset.cy && ui.cyc) { ui.cyc[t.dataset.cy] = t.value; $("#cyprev").innerHTML = cycPreview(); return; }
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
  if (t.dataset.ch && ui.csv) { if (t.dataset.ch === "hist") ui.csv.hist = t.checked; else if (t.files[0]) readCsvFile(t.files[0]).catch(() => toast("Не вдалося прочитати файл")); return; }
  if (t.dataset.cm && ui.csv) { ui.csv.map[TMP[t.dataset.cm].key] = t.value; render(); return; }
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
async function syncConnect(btn, sure) {
  const repo = repoName($("#syncrepo").value), token = $("#synctok").value.trim();
  if (!repo) { toast("Вкажи репозиторій так: власник/назва"); return; }
  if (!token) { toast("Встав токен"); return; }
  btn.disabled = true;
  try { await Sync.connect(token, repo, sure); } catch (e) {
    btn.disabled = false;
    if (e.mix) ask("Це твої дані?", `У ${esc(repo)} вже є ${workouts(e.mix)}, і жодного з них немає на цьому пристрої. Якщо підключити, історії об'єднаються, і розділити їх буде важко.`, "Мої, об'єднати", 'data-act="synconyes"');
    else toast(e.ui || "Не вдалося підключити");
    return;
  }
  if (sure) closeSheet();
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
