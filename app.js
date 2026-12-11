/* The Big Book of Cooking: weekly plan → grocery list → recipes. */

const AISLES = [
  ['produce', 'Fruit and veg'],
  ['meat', 'Meat'],
  ['deli', 'Deli'],
  ['dairy', 'Dairy and eggs'],
  ['frozen', 'Frozen'],
  ['tins', 'Tins, jars and sauces'],
  ['rice', 'Rice, pasta and noodles'],
  ['international', 'International'],
  ['health', 'Health food and gluten-free'],
  ['baking', 'Baking'],
  ['spices', 'Herbs and spices'],
  ['stock', 'Stock'],
  ['oils', 'Oils'],
  ['other', 'Other'],
];
const AISLE_ORDER = Object.fromEntries(AISLES.map(([k], i) => [k, i]));
const AISLE_NAME = Object.fromEntries(AISLES);

const STORE_KEY = 'bigbook_v1';
const state = {
  view: 'plan',
  week: {},        // recipeId -> 1 | 2 (batches this week)
  checked: {},     // list key -> timestamp it was ticked (order in the trolley)
  custom: [],      // [{id, name}] items typed in by hand
  detail: null,    // recipe id open in the detail view
  prevView: 'recipes',
};

/* ── STORAGE ── */
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (saved) ['week', 'checked', 'custom'].forEach(k => { if (saved[k]) state[k] = saved[k]; });
  } catch (e) {}
}
function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ week: state.week, checked: state.checked, custom: state.custom }));
  } catch (e) {}
}

/* ── HELPERS ── */
const byId = id => RECIPES.find(r => r.id === id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function servesOf(r) {
  const m = r.portions.match(/(\d+)\s*(portions|breakfasts|snacks?)/);
  return m ? parseInt(m[1], 10) : 0;
}

function frac(n) {
  const whole = Math.floor(n + 1e-9), rest = Math.round((n - whole) * 100) / 100;
  const f = { 0.25: '¼', 0.5: '½', 0.75: '¾', 0.33: '⅓', 0.67: '⅔' }[rest];
  if (!rest) return String(whole);
  if (f) return (whole ? whole : '') + f;
  return String(Math.round(n * 10) / 10);
}

const PLURAL = { clove: 'cloves', can: 'cans', bag: 'bags', bunch: 'bunches', head: 'heads', stick: 'sticks', jar: 'jars' };

// Spoon measures are added up in teaspoons; everything else in its own unit.
function baseUnit(unit) { return unit === 'tbsp' ? 'tsp' : unit; }
function toBase(qty, unit) { return unit === 'tbsp' ? qty * 3 : qty; }

function fmtQty(qty, unit) {
  if (!qty) return '';
  if (unit === 'g') return qty >= 1000 ? +(qty / 1000).toFixed(2) + ' kg' : Math.round(qty) + ' g';
  if (unit === 'ml') return qty >= 1000 ? +(qty / 1000).toFixed(2) + ' L' : Math.round(qty) + ' ml';
  if (unit === 'tsp' || unit === 'tbsp') {
    const tsp = toBase(qty, unit);
    const tb = Math.floor(tsp / 3 + 1e-9), rest = Math.round((tsp - tb * 3) * 100) / 100;
    if (!tb) return frac(rest) + ' tsp';
    return tb + ' tbsp' + (rest ? ' + ' + frac(rest) + ' tsp' : '');
  }
  if (!unit) return frac(qty);
  return frac(qty) + ' ' + (qty > 1 ? (PLURAL[unit] || unit + 's') : unit);
}

/* ── GROCERY LIST ── */
// Combine every ingredient of the week's recipes, × batches, into one line per item + unit.
function buildList() {
  const lines = {};
  Object.entries(state.week).forEach(([id, mult]) => {
    const r = byId(id);
    if (!r || !mult) return;
    r.ingredients.forEach(ing => {
      const unit = baseUnit(ing.unit);
      const key = ing.item.toLowerCase() + '|' + unit;
      if (!lines[key]) lines[key] = { key, name: ing.item, unit, qty: 0, aisle: ing.aisle || 'other', pantry: !!ing.pantry, from: [] };
      const line = lines[key];
      line.qty += toBase(ing.qty, ing.unit) * mult;
      if (!line.from.includes(r.name)) line.from.push(r.name);
    });
  });
  return Object.values(lines).map(l => ({ ...l, qtyText: fmtQty(l.qty, l.unit) }));
}

function customLines() {
  return state.custom.map(c => ({ key: 'c:' + c.id, name: c.name, qtyText: '', from: [], custom: true, id: c.id }));
}

/* ── RENDER: THIS WEEK ── */
function renderPlan() {
  const ids = Object.keys(state.week).filter(id => state.week[id] && byId(id));
  const meals = ids.reduce((n, id) => n + servesOf(byId(id)) * state.week[id], 0);
  document.getElementById('planSummary').innerHTML =
    `<div><div class="num">${ids.length}</div><div class="lbl">recipe${ids.length === 1 ? '' : 's'}</div></div>`
    + `<div><div class="num">${meals}</div><div class="lbl">portions</div></div>`
    + (ids.length ? `<button class="accent-btn go" onclick="switchView('shop')">Shop list →</button>` : '');

  const group = (title, cat) => {
    const list = RECIPES.filter(r => r.category === cat);
    return `<div class="section-label">${title}</div>` + list.map(r => {
      const m = state.week[r.id] || 0;
      const step = [0, 1, 2].map(v =>
        `<button class="${m === v ? (v ? 'sel' : 'sel zero') : ''}" onclick="setBatches('${r.id}',${v})" aria-label="${v ? '×' + v : 'not this week'}">${v ? '×' + v : '–'}</button>`).join('');
      return `<div class="plan-card${m ? ' on' : ''}">
          <div class="plan-info" onclick="openRecipe('${r.id}')">
            <div class="plan-name">${esc(r.name)}</div>
            <div class="plan-meta">${esc(r.gear)} · ${esc(r.time)} · ${esc(r.portions)}${r.batch ? ' · <span class="batch-tag">batch</span>' : ''}</div>
          </div>
          <div class="stepper">${step}</div>
        </div>`;
    }).join('');
  };
  document.getElementById('planList').innerHTML = group('Breakfasts', 'breakfast') + group('Lunches and dinners', 'main') + group('Snacks', 'snack');
}

function setBatches(id, n) {
  if (n) state.week[id] = n; else delete state.week[id];
  save();
  renderPlan();
  updateShopCount();
}

function newWeek() {
  if (!Object.keys(state.week).length && !state.custom.length && !Object.keys(state.checked).length) return;
  if (!confirm('Clear this week’s recipes and the whole shopping list?')) return;
  state.week = {}; state.checked = {}; state.custom = [];
  save();
  render();
  toast('New week started');
}

/* ── RENDER: SHOP ── */
const TICK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:var(--on-accent)"><path d="M3.5 8.5l3 3 6-7"/></svg>';

function itemHtml(l) {
  const isChecked = !!state.checked[l.key];
  const from = l.from && l.from.length ? `<div class="si-from">${esc(l.from.join(' · '))}</div>` : '';
  const del = l.custom ? `<button class="si-del" onclick="event.stopPropagation();removeCustom('${l.id}')" aria-label="Remove">×</button>` : '';
  return `<div class="shop-item${isChecked ? ' checked' : ''}" data-key="${esc(l.key)}" onclick="toggleItem(this)" role="checkbox" aria-checked="${isChecked}">
      <div class="box">${TICK}</div>
      <div class="si-text"><div class="si-name">${esc(l.name)}</div>${from}</div>
      <div class="si-qty">${esc(l.qtyText)}</div>${del}
    </div>`;
}

function renderShop() {
  const all = buildList();
  const custom = customLines();
  const open = l => !state.checked[l.key];

  const shop = all.filter(l => !l.pantry && open(l))
    .sort((a, b) => (AISLE_ORDER[a.aisle] - AISLE_ORDER[b.aisle]) || a.name.localeCompare(b.name));
  const pantry = all.filter(l => l.pantry && open(l)).sort((a, b) => a.name.localeCompare(b.name));
  const done = [...custom, ...all].filter(l => !open(l)).sort((a, b) => state.checked[a.key] - state.checked[b.key]);
  const extras = custom.filter(open);

  let html = '';
  if (!all.length && !custom.length) {
    html = `<div class="empty"><strong>Nothing to buy yet</strong>Pick recipes under This week and the list builds itself.</div>`;
  } else {
    if (extras.length) html += `<div class="section-label">Added by you</div><div class="shop-group">${extras.map(itemHtml).join('')}</div>`;
    // Unticked items, grouped by aisle in walking order.
    let aisle = null, buf = [];
    const flush = () => { if (buf.length) html += `<div class="section-label">${AISLE_NAME[aisle] || 'Other'}</div><div class="shop-group">${buf.join('')}</div>`; buf = []; };
    shop.forEach(l => { if (l.aisle !== aisle) { flush(); aisle = l.aisle; } buf.push(itemHtml(l)); });
    flush();
    if (pantry.length) {
      html += `<div class="section-label">Check pantry <span class="count">${pantry.length}</span></div>`
        + `<div class="pantry-note">Staples you probably have. Tick what you've got; buy what's run out.</div>`
        + `<div class="shop-group">${pantry.map(itemHtml).join('')}</div>`;
    }
    if (done.length) {
      html += `<div class="section-label">In the trolley <span class="count">${done.length}</span></div><div class="shop-group">${done.map(itemHtml).join('')}</div>`;
      html += `<button class="ghost-btn" onclick="uncheckAll()">Untick everything</button>`;
    }
    if (!shop.length && !extras.length && all.length) html = `<div class="empty"><strong>All done</strong>Everything's in the trolley.</div>` + html;
  }
  document.getElementById('shopList').innerHTML = html;
  updateShopCount();
}

// Tick: strike through for a beat, then drop to the bottom. Untick: back up to its aisle.
let toggleBusy = false;
function toggleItem(el) {
  if (toggleBusy) return;
  toggleBusy = true;
  const key = el.dataset.key;
  const nowChecked = !state.checked[key];
  el.classList.add(nowChecked ? 'checking' : 'unchecking');
  el.setAttribute('aria-checked', nowChecked);
  if (nowChecked) state.checked[key] = Date.now(); else delete state.checked[key];
  save();
  setTimeout(() => { toggleBusy = false; renderShop(); }, 260);
}

function uncheckAll() {
  state.checked = {};
  save();
  renderShop();
}

function addCustomItem(ev) {
  ev.preventDefault();
  const input = document.getElementById('customItem');
  const name = input.value.trim();
  if (!name) return;
  state.custom.unshift({ id: Date.now().toString(36), name: name.slice(0, 80) });
  input.value = '';
  save();
  renderShop();
}

function removeCustom(id) {
  state.custom = state.custom.filter(c => c.id !== id);
  delete state.checked['c:' + id];
  save();
  renderShop();
}

function updateShopCount() {
  const all = buildList();
  const n = all.filter(l => !l.pantry && !state.checked[l.key]).length + state.custom.filter(c => !state.checked['c:' + c.id]).length;
  document.getElementById('shopCount').textContent = n ? n : '';
}

/* ── RENDER: RECIPES ── */
function renderRecipes() {
  const row = r => {
    const m = state.week[r.id];
    return `<div class="recipe-row" onclick="openRecipe('${r.id}')">
        <div class="plan-info"><div class="plan-name">${esc(r.name)}</div>
        <div class="plan-meta">${esc(r.gear)} · ${esc(r.time)}${r.batch ? ' · <span class="batch-tag">batch</span>' : ''}</div></div>
        ${m ? `<span class="in-week">×${m}</span>` : ''}<span class="chev">›</span>
      </div>`;
  };
  document.getElementById('recipeList').innerHTML =
    `<div class="section-label">Breakfasts</div>` + RECIPES.filter(r => r.category === 'breakfast').map(row).join('')
    + `<div class="section-label">Lunches and dinners</div>` + RECIPES.filter(r => r.category === 'main').map(row).join('')
    + `<div class="section-label">Snacks</div>` + RECIPES.filter(r => r.category === 'snack').map(row).join('');
}

function openRecipe(id) {
  if (state.view !== 'recipe') state.prevView = state.view;
  state.detail = id;
  switchView('recipe');
}

function renderDetail() {
  const r = byId(state.detail);
  if (!r) { switchView('recipes'); return; }
  const ingRow = i => `<li><span class="n">${esc(i.item)}${i.note ? ` <small>· ${esc(i.note)}</small>` : ''}</span><span class="q">${esc(fmtQty(i.qty, i.unit))}</span></li>`;
  const main = r.ingredients.filter(i => !i.serve), serve = r.ingredients.filter(i => i.serve);
  const m = state.week[r.id] || 0;
  document.getElementById('recipeDetail').innerHTML = `<div class="detail">
      <button class="back-btn" onclick="switchView(state.prevView)">← Back</button>
      <h1>${esc(r.name)}</h1>
      <div class="meta-row"><span class="chip">${esc(r.gear)}</span><span class="chip">${esc(r.time)}</span><span class="chip">${esc(r.portions)}</span>${r.batch ? '<span class="chip">Batch · freezes</span>' : ''}</div>
      <div class="macro-box">${esc(r.macros)}</div>
      <h2>Ingredients</h2><ul class="ing-list">${main.map(ingRow).join('')}</ul>
      ${serve.length ? `<h2>To serve</h2><ul class="ing-list">${serve.map(ingRow).join('')}</ul>` : ''}
      <h2>Method</h2><ol class="steps">${r.method.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      ${r.bigPot ? `<h2>Big pot instead</h2><ul class="tips"><li>${esc(r.bigPot)}</li></ul>` : ''}
      <h2>Storage and swaps</h2><ul class="tips">${r.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <div class="detail-actions">
        <button class="accent-btn wide${m ? ' off' : ''}" onclick="toggleWeek('${r.id}')">${m ? `In this week ×${m} · remove` : 'Add to this week'}</button>
      </div>
    </div>`;
}

function toggleWeek(id) {
  const had = state.week[id];
  setBatches(id, had ? 0 : 1);
  renderDetail();
  toast(had ? 'Removed from this week' : 'Added to this week');
}

/* ── VIEW SWITCHING ── */
function switchView(v) {
  state.view = v;
  document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.id === 'view-' + v));
  const tab = v === 'recipe' ? 'recipes' : v;
  document.querySelectorAll('#viewToggle .vt-btn').forEach(b => b.classList.toggle('active', b.dataset.view === tab));
  render();
  window.scrollTo(0, 0);
}

function render() {
  if (state.view === 'plan') renderPlan();
  if (state.view === 'shop') renderShop();
  if (state.view === 'recipes') renderRecipes();
  if (state.view === 'recipe') renderDetail();
  updateShopCount();
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
}

load();
switchView('plan');
