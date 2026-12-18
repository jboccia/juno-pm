// Nexus Daily: page logic. Reads Jira through the local server (read-only)
// or uses window.NEXUS_DEMO in demo mode. Nothing here writes to Jira.
'use strict';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 864e5;
const todayStr = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time

let STATUS, CFG, BASE, F;
let DATA = null;
const UI = { epicFilter: 'all', epicSort: 'risk', open: new Set() };

// ---------- local state: what you ticked off / snoozed ----------
const STORE_KEY = 'nexus-daily:v1';
const store = (() => {
  let s;
  try { s = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { s = {}; }
  s.done ||= {}; s.snooze ||= {};
  return s;
})();
const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(store));

// An item counts as handled if you ticked it today, or (for "sticky" items
// such as a mention) if you ticked it at any time and nothing new happened since.
function isDone(item) {
  const d = store.done[item.id];
  if (!d || d.sig !== item.sig) return false;
  return item.sticky || d.date === todayStr();
}
function isSnoozed(item) {
  const until = store.snooze[item.id];
  return until && until > todayStr();
}

// ---------- Jira access ----------
async function api(path) {
  const r = await fetch(path);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (j.errorMessages || []).concat(Object.values(j.errors || {})).join(' ') || j.error || `HTTP ${r.status}`;
    throw new Error(msg);
  }
  return j;
}
async function search(jql, fields, cap = 1000) {
  const out = [];
  let startAt = 0;
  while (true) {
    const q = new URLSearchParams({ jql, fields: fields.join(','), startAt, maxResults: 100 });
    const page = await api('/api/search?' + q);
    out.push(...page.issues);
    startAt += page.issues.length;
    if (!page.issues.length || startAt >= page.total || startAt >= cap) break;
  }
  return out;
}
const chunk = (a, n) => a.reduce((acc, x, i) => (i % n ? acc[acc.length - 1].push(x) : acc.push([x]), acc), []);

function jqlStrings(me) {
  const scope = `(${CFG.scope.jql})`;
  const open = CFG.scope.includeDoneEpics ? '' : ' AND statusCategory != Done';
  return {
    scope,
    pm: `${scope} AND issuetype = Epic AND "${CFG.pmField.jqlName}" = currentUser()${open}`,
    watch: `${scope} AND issuetype = Epic AND watcher = currentUser()${open}`,
    mentions: `${scope} AND updated >= -${CFG.lookbackDays}d AND comment ~ "${me.name}"`,
    assigned: `${scope} AND assignee = currentUser() AND statusCategory != Done`,
  };
}

async function loadLive(warnings) {
  const me = await api('/api/me');
  const J = jqlStrings(me);
  const epicFields = ['summary', 'status', 'assignee', 'duedate', 'updated', 'description', 'issuetype', 'priority', F.goal, F.epicName];
  const kidFields = ['summary', 'status', 'assignee', 'updated', 'description', 'issuetype', F.storyPoints, F.acceptanceCriteria, F.epicLink];

  const [pm, watch, mentions, assigned] = await Promise.all([
    search(J.pm, epicFields).catch((e) => { warnings.push(`Could not load epics where you are PM (field "${CFG.pmField.jqlName}"): ${e.message} Check pmField.jqlName in config.json.`); return []; }),
    search(J.watch, epicFields).catch((e) => { warnings.push(`Could not load watched epics: ${e.message}`); return []; }),
    search(J.mentions, ['summary', 'status', 'issuetype', 'updated', 'assignee', 'comment', F.epicLink]).catch((e) => { warnings.push(`Could not load mentions: ${e.message}`); return []; }),
    search(J.assigned, ['summary', 'status', 'issuetype', 'updated', 'duedate', 'priority']).catch((e) => { warnings.push(`Could not load your assigned issues: ${e.message}`); return []; }),
  ]);

  const byKey = new Map();
  for (const e of [...pm, ...watch]) byKey.set(e.key, e);
  const epics = [...byKey.values()];

  let children = [];
  for (const keys of chunk(epics.map((e) => e.key), 50)) {
    try {
      children.push(...await search(`"Epic Link" in (${keys.join(',')})`, kidFields, 3000));
    } catch (e) { warnings.push(`Could not load stories for some epics: ${e.message}`); }
  }
  return { me, epics, pmKeys: pm.map((e) => e.key), watchKeys: watch.map((e) => e.key), children, mentions, assigned };
}

// ---------- analysis ----------
function plain(text) {
  return String(text ?? '')
    .replace(/\[~([^\]]+)\]/g, '@$1')
    .replace(/\{[^}]*\}/g, '')
    .replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, '$1')
    .replace(/h\d\.\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function isBlank(text) {
  const t = plain(text).toLowerCase();
  if (t.length < CFG.rules.minTextLength) return true;
  return CFG.rules.placeholderPhrases.some((p) => t.length < 60 && t.includes(p));
}
const cat = (i) => i.fields.status?.statusCategory?.key; // new | indeterminate | done
const isDoneIssue = (i) => cat(i) === 'done';
const typeName = (i) => i.fields.issuetype?.name || '';

function epicGaps(e, kids) {
  const r = CFG.rules.epic, g = [];
  if (r.description && isBlank(e.fields.description)) g.push({ t: 'No description', c: 'gap' });
  if (r.goal && isBlank(e.fields[F.goal])) g.push({ t: 'No goal / exit criteria', c: 'gap' });
  if (r.dueDate && !e.fields.duedate) g.push({ t: 'No due date', c: 'gap' });
  if (r.children && kids.length === 0) g.push({ t: 'No stories yet', c: 'gap' });
  const d = dueInfo(e);
  if (d && d.days < 0 && !isDoneIssue(e)) g.push({ t: `Past due by ${-d.days}d`, c: 'crit' });
  return g;
}
function storyGaps(s) {
  const r = CFG.rules.story, g = [];
  const isStory = /story/i.test(typeName(s));
  if (r.description && isBlank(s.fields.description)) g.push({ t: 'No description', c: 'gap' });
  if (r.acceptanceCriteria && isStory && isBlank(s.fields[F.acceptanceCriteria])) g.push({ t: 'No acceptance criteria', c: 'gap' });
  if (r.storyPoints && isStory && (s.fields[F.storyPoints] == null || s.fields[F.storyPoints] === '')) g.push({ t: 'Not estimated', c: 'gap' });
  if (r.assignee && !s.fields.assignee && cat(s) === 'indeterminate') g.push({ t: 'In progress, unassigned', c: 'warn' });
  if (r.epicLink && !s.fields[F.epicLink]) g.push({ t: 'No epic link', c: 'gap' });
  return g;
}
function dueInfo(i) {
  if (!i.fields.duedate) return null;
  const due = new Date(i.fields.duedate + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return { date: i.fields.duedate, days: Math.round((due - today) / DAY) };
}
function ago(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  const h = Math.round(ms / 36e5);
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

function findMention(issue, me) {
  const tags = [me.name, me.key].filter(Boolean).map((n) => `[~${n.toLowerCase()}]`);
  const comments = [...(issue.fields.comment?.comments || [])].sort((a, b) => new Date(a.created) - new Date(b.created));
  const since = Date.now() - CFG.lookbackDays * DAY;
  let last = null;
  for (const c of comments) {
    const mine = c.author?.name === me.name;
    if (!mine && new Date(c.created) >= since && tags.some((t) => (c.body || '').toLowerCase().includes(t))) last = c;
  }
  if (!last) return null;
  const replied = comments.some((c) => c.author?.name === me.name && new Date(c.created) > new Date(last.created));
  return { comment: last, replied };
}

function analyse(raw) {
  const kidsByEpic = new Map();
  for (const c of raw.children) {
    const k = c.fields[F.epicLink];
    if (!kidsByEpic.has(k)) kidsByEpic.set(k, []);
    kidsByEpic.get(k).push(c);
  }
  const pm = new Set(raw.pmKeys), watch = new Set(raw.watchKeys);

  const epics = raw.epics.map((e) => {
    const kids = kidsByEpic.get(e.key) || [];
    const n = { done: 0, prog: 0, todo: 0 };
    let pts = 0, ptsDone = 0;
    for (const k of kids) {
      const c = cat(k);
      if (c === 'done') n.done++; else if (c === 'indeterminate') n.prog++; else n.todo++;
      const p = Number(k.fields[F.storyPoints]) || 0;
      pts += p; if (c === 'done') ptsDone += p;
    }
    const total = kids.length;
    const pct = total ? Math.round((n.done / total) * 100) : 0;
    const due = dueInfo(e);
    const gaps = epicGaps(e, kids);
    const kidGaps = kids.filter((k) => !isDoneIssue(k)).map((k) => ({ k, gaps: storyGaps(k) })).filter((x) => x.gaps.length);
    let health = { c: 'none', t: 'No due date', rank: 2 };
    if (due) {
      if (isDoneIssue(e)) health = { c: 'ok', t: 'Done', rank: 4 };
      else if (due.days < 0) health = { c: 'crit', t: `● Overdue ${-due.days}d`, rank: 0 };
      else if (due.days <= CFG.atRisk.dueWithinDays && pct < CFG.atRisk.minPercentDone) health = { c: 'warn', t: `▲ At risk · due in ${due.days}d`, rank: 1 };
      else health = { c: 'ok', t: `✓ On track · due in ${due.days}d`, rank: 3 };
    }
    return { e, kids, n, total, pct, pts, ptsDone, due, gaps, kidGaps, health, roles: { pm: pm.has(e.key), watch: watch.has(e.key) } };
  });

  // To-do items
  const items = { mentions: [], epics: [], stories: [], assigned: [] };
  for (const m of raw.mentions) {
    const hit = findMention(m, raw.me);
    if (!hit || hit.replied) continue;
    items.mentions.push({
      id: `m:${m.key}`, sig: hit.comment.created, sticky: true, issue: m,
      quote: plain(hit.comment.body).slice(0, 220), who: hit.comment.author?.displayName, when: hit.comment.created,
    });
  }
  items.mentions.sort((a, b) => new Date(b.when) - new Date(a.when));

  for (const x of epics) {
    if (x.gaps.length && !isDoneIssue(x.e)) items.epics.push({ id: `e:${x.e.key}`, sig: x.gaps.map((g) => g.t).join('|'), issue: x.e, chips: x.gaps, roles: x.roles });
    for (const { k, gaps } of x.kidGaps) {
      items.stories.push({ id: `s:${k.key}`, sig: gaps.map((g) => g.t).join('|'), issue: k, chips: gaps, epic: x.e });
    }
  }
  items.epics.sort((a, b) => (b.roles.pm - a.roles.pm) || (b.chips.length - a.chips.length));

  for (const a of raw.assigned) {
    const d = dueInfo(a);
    const chips = [{ t: a.fields.status?.name || '', c: '' }];
    if (d) chips.push({ t: d.days < 0 ? `Overdue ${-d.days}d` : `Due in ${d.days}d`, c: d.days < 0 ? 'crit' : d.days <= 3 ? 'warn' : '' });
    items.assigned.push({ id: `a:${a.key}`, sig: a.fields.status?.name, issue: a, chips, due: d });
  }
  items.assigned.sort((a, b) => (a.due?.days ?? 1e9) - (b.due?.days ?? 1e9));

  return { me: raw.me, epics, items };
}

// ---------- rendering ----------
const browse = (key) => `${BASE}/browse/${encodeURIComponent(key)}`;
const jqlLink = (jql) => `${BASE}/issues/?jql=${encodeURIComponent(jql)}`;
function typeIcon(i) {
  const t = typeName(i).toLowerCase();
  const cls = t.includes('epic') ? 't-epic' : t.includes('story') ? 't-story' : t.includes('bug') ? 't-bug' : t.includes('task') ? 't-task' : 't-other';
  return `<span class="typeicon ${cls}" title="${esc(typeName(i))}">${esc((typeName(i)[0] || '?').toUpperCase())}</span>`;
}
const chipsHtml = (chips) => chips.filter((c) => c.t).map((c) => `<span class="chip ${c.c}">${esc(c.t)}</span>`).join('');

function todoRow(item, extra = '') {
  const i = item.issue, checked = isDone(item);
  return `<div class="todo ${checked ? 'checked' : ''}" data-id="${esc(item.id)}">
    <input type="checkbox" ${checked ? 'checked' : ''} aria-label="Mark ${esc(i.key)} handled">
    <div>
      <div class="line1">${typeIcon(i)}<a class="key" href="${browse(i.key)}" target="_blank" rel="noopener">${esc(i.key)}</a><span class="summary">${esc(i.fields.summary)}</span></div>
      ${extra}
      ${item.chips ? `<div class="chips">${chipsHtml(item.chips)}</div>` : ''}
    </div>
    <div class="actions"><button class="btn small" data-snooze="${esc(item.id)}" title="Hide until 3 days from now">Snooze 3d</button></div>
  </div>`;
}

function renderTodo() {
  const { items } = DATA;
  const sections = [
    { key: 'mentions', title: 'Mentioned you, no reply yet', empty: `No open mentions in the last ${CFG.lookbackDays} days.`,
      row: (it) => todoRow(it, `<div class="quote">${esc(it.quote)}</div><div class="meta">${esc(it.who || 'Someone')} · ${ago(it.when)} · ${esc(it.issue.fields.status?.name)}</div>`) },
    { key: 'epics', title: 'Epics missing information', empty: 'All your epics have a description, goal, due date and stories.',
      row: (it) => todoRow(it, `<div class="meta">${it.roles.pm ? 'You are PM' : 'Watching'} · ${esc(it.issue.fields.status?.name)} · updated ${ago(it.issue.fields.updated)}</div>`) },
    { key: 'stories', title: 'Stories missing information', empty: 'Every open story in your epics is complete.', grouped: true,
      row: (it) => todoRow(it, `<div class="meta">${esc(it.issue.fields.status?.name)} · ${esc(it.issue.fields.assignee?.displayName || 'Unassigned')}</div>`) },
    { key: 'assigned', title: 'Assigned to you', empty: 'Nothing open is assigned to you.', row: (it) => todoRow(it) },
  ];

  let html = '', open = 0, total = 0;
  const doneItems = [];
  for (const s of sections) {
    const visible = items[s.key].filter((it) => !isSnoozed(it));
    const pending = visible.filter((it) => !isDone(it));
    doneItems.push(...visible.filter(isDone).map((it) => ({ it, s })));
    open += pending.length; total += visible.length;
    html += `<div class="section-title">${esc(s.title)} <span class="n">${pending.length}</span></div>`;
    if (!pending.length) { html += `<div class="empty">${esc(s.empty)}</div>`; continue; }
    if (s.grouped) {
      const groups = new Map();
      for (const it of pending) {
        const k = it.epic.key;
        if (!groups.has(k)) groups.set(k, { epic: it.epic, list: [] });
        groups.get(k).list.push(it);
      }
      for (const g of groups.values()) {
        html += `<div class="group-title">${esc(g.epic.key)} · ${esc(g.epic.fields.summary)}</div>`;
        html += g.list.map(s.row).join('');
      }
    } else html += pending.map(s.row).join('');
  }
  if (doneItems.length) {
    html += `<details class="donebox"><summary>Handled (${doneItems.length})</summary>${doneItems.map(({ it, s }) => s.row(it)).join('')}</details>`;
  }
  const snoozed = Object.values(DATA.items).flat().filter(isSnoozed).length;
  if (snoozed) html += `<div class="empty" style="padding-left:16px">${snoozed} snoozed item${snoozed > 1 ? 's' : ''} hidden. <a href="#" id="unsnooze">Show them again</a></div>`;

  $('#todo').innerHTML = html;
  $('#todo-count').textContent = `${open} open of ${total}`;
  return { open, total };
}

function renderKpis(todo) {
  const ep = DATA.epics;
  const atRisk = ep.filter((x) => x.health.rank <= 1).length;
  const withKids = ep.filter((x) => x.total);
  const avg = withKids.length ? Math.round(withKids.reduce((a, x) => a + x.pct, 0) / withKids.length) : 0;
  const mentions = DATA.items.mentions.filter((it) => !isDone(it) && !isSnoozed(it)).length;
  const k = [
    { label: "Today's to-do", value: todo.open, note: `${todo.total - todo.open} handled` },
    { label: 'Mentions awaiting you', value: mentions, note: `last ${CFG.lookbackDays} days` },
    { label: 'Epics tracked', value: ep.length, note: `${ep.filter((x) => x.roles.pm).length} as PM · avg ${avg}% done` },
    { label: 'Overdue or at risk', value: atRisk, note: `due ≤ ${CFG.atRisk.dueWithinDays}d and < ${CFG.atRisk.minPercentDone}% done` },
  ];
  $('#kpis').innerHTML = k.map((x) => `<div class="kpi"><div class="label">${esc(x.label)}</div><div class="value">${x.value}</div><div class="note">${esc(x.note)}</div></div>`).join('');
}

function renderLinks() {
  const J = jqlStrings(DATA.me);
  const epicKeys = DATA.epics.map((x) => x.e.key);
  const inMyEpics = epicKeys.length ? `"Epic Link" in (${epicKeys.join(',')}) AND statusCategory != Done` : null;
  const cf = (id) => `cf[${id.replace('customfield_', '')}]`;
  const generated = [
    { group: 'My work', label: `Epics I'm PM on`, url: jqlLink(J.pm) },
    { group: 'My work', label: 'Epics I watch', url: jqlLink(J.watch) },
    { group: 'My work', label: `Mentions (last ${CFG.lookbackDays}d)`, url: jqlLink(J.mentions) },
    { group: 'My work', label: 'Assigned to me', url: jqlLink(J.assigned) },
    inMyEpics && { group: 'Hygiene', label: 'Stories missing acceptance criteria', url: jqlLink(`${inMyEpics} AND issuetype = Story AND ${cf(F.acceptanceCriteria)} is EMPTY`) },
    inMyEpics && { group: 'Hygiene', label: 'Unestimated stories', url: jqlLink(`${inMyEpics} AND issuetype = Story AND ${cf(F.storyPoints)} is EMPTY`) },
    { group: 'Hygiene', label: 'NXS epics past due', url: jqlLink(`${J.scope} AND issuetype = Epic AND duedate < now() AND statusCategory != Done`) },
    { group: 'Hygiene', label: 'NXS epics with no due date', url: jqlLink(`${J.scope} AND issuetype = Epic AND duedate is EMPTY AND statusCategory != Done`) },
  ].filter(Boolean);
  const all = [...CFG.quickLinks, ...generated];
  const groups = new Map();
  for (const l of all) { const g = l.group || 'Links'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(l); }
  let html = '';
  for (const [g, list] of groups) {
    html += `<div class="grp">${esc(g)}</div>` + list.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}<span class="arrow">↗</span></a>`).join('');
  }
  html += `<div class="hint">Add your own boards and reports under <code>quickLinks</code> in config.json.</div>`;
  $('#links').innerHTML = html;
}

function renderEpics() {
  let list = DATA.epics.filter((x) => UI.epicFilter === 'all' || (UI.epicFilter === 'pm' ? x.roles.pm : x.roles.watch));
  const s = UI.epicSort;
  list = [...list].sort((a, b) => {
    if (s === 'risk') return (a.health.rank - b.health.rank) || ((a.due?.days ?? 1e9) - (b.due?.days ?? 1e9));
    if (s === 'due') return (a.due?.days ?? 1e9) - (b.due?.days ?? 1e9);
    if (s === 'pct') return a.pct - b.pct;
    return a.e.key.localeCompare(b.e.key, undefined, { numeric: true });
  });
  $('#epic-count').textContent = `${list.length} epic${list.length === 1 ? '' : 's'}`;
  if (!list.length) { $('#epics').innerHTML = `<div class="empty">No epics match this filter.</div>`; return; }

  const rows = list.map((x) => {
    const seg = (cls, n, label) => n ? `<span class="${cls}" style="flex:${n}" data-tip="${esc(`${label}: ${n} of ${x.total}`)}"></span>` : '';
    const bar = x.total
      ? `<div class="bar">${seg('s-done', x.n.done, 'Done')}${seg('s-prog', x.n.prog, 'In progress')}${seg('s-todo', x.n.todo, 'To do')}</div>`
      : `<span class="sub">No stories</span>`;
    const roles = `${x.roles.pm ? '<span class="role">PM</span>' : ''}${x.roles.watch ? '<span class="role">WATCHING</span>' : ''}`;
    const gapCount = x.gaps.filter((g) => g.c === 'gap').length + x.kidGaps.length;
    const isOpen = UI.open.has(x.e.key);
    let kids = '';
    if (isOpen) {
      const gapsByKey = new Map(x.kidGaps.map((g) => [g.k.key, g.gaps]));
      kids = `<tr class="kids"><td colspan="7"><div class="kidlist">${x.kids.length ? x.kids.map((k) => `
        ${typeIcon(k)}
        <span><a href="${browse(k.key)}" target="_blank" rel="noopener">${esc(k.key)}</a> ${esc(k.fields.summary)}</span>
        <span class="st">${esc(k.fields.status?.name)}</span>
        <span class="st">${esc(k.fields.assignee?.displayName || 'Unassigned')}</span>
        <span>${chipsHtml(gapsByKey.get(k.key) || [])}</span>`).join('') : '<span></span><span class="sub">No stories linked to this epic yet.</span><span></span><span></span><span></span>'}
      </div></td></tr>`;
    }
    return `<tr class="epic-row" data-epic="${esc(x.e.key)}" aria-expanded="${isOpen}">
      <td style="width:28px;color:var(--text-3)">${isOpen ? '▾' : '▸'}</td>
      <td><div class="name"><a href="${browse(x.e.key)}" target="_blank" rel="noopener">${esc(x.e.key)}</a> ${esc(x.e.fields.summary)}</div>
          <div class="sub">${roles}${esc(x.e.fields.status?.name)} · ${esc(x.e.fields.assignee?.displayName || 'No owner')} · updated ${ago(x.e.fields.updated)}</div></td>
      <td style="width:22%">${bar}</td>
      <td class="num"><b>${x.total ? x.pct + '%' : '–'}</b><div class="sub">${x.n.done}/${x.total} issues</div></td>
      <td class="num hide-sm">${x.pts ? `${x.ptsDone}/${x.pts}` : '–'}<div class="sub">points</div></td>
      <td><span class="health ${x.health.c}">${esc(x.health.t)}</span>${x.due ? `<div class="sub">${esc(x.due.date)}</div>` : ''}</td>
      <td class="num hide-sm">${gapCount ? `<span class="chip gap">${gapCount} gap${gapCount > 1 ? 's' : ''}</span>` : '<span class="sub">Complete</span>'}</td>
    </tr>${kids}`;
  }).join('');

  $('#epics').innerHTML = `<table class="ep"><thead><tr><th></th><th>Epic</th><th>Progress</th><th class="num">% done</th><th class="num hide-sm">Points</th><th>Health</th><th class="num hide-sm">Missing info</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderAll() {
  const todo = renderTodo();
  renderKpis(todo);
  renderEpics();
}

// ---------- events ----------
document.addEventListener('change', (ev) => {
  const row = ev.target.closest('.todo');
  if (!row || ev.target.type !== 'checkbox') return;
  const item = Object.values(DATA.items).flat().find((it) => it.id === row.dataset.id);
  if (ev.target.checked) store.done[item.id] = { date: todayStr(), sig: item.sig };
  else delete store.done[item.id];
  save(); renderAll();
});
document.addEventListener('click', (ev) => {
  const sn = ev.target.closest('[data-snooze]');
  if (sn) {
    store.snooze[sn.dataset.snooze] = new Date(Date.now() + 3 * DAY).toLocaleDateString('en-CA');
    save(); renderAll(); return;
  }
  if (ev.target.id === 'unsnooze') { ev.preventDefault(); store.snooze = {}; save(); renderAll(); return; }
  const f = ev.target.closest('#epic-filter button');
  if (f) {
    UI.epicFilter = f.dataset.f;
    document.querySelectorAll('#epic-filter button').forEach((b) => b.setAttribute('aria-pressed', b === f));
    renderEpics(); return;
  }
  const tr = ev.target.closest('tr.epic-row');
  if (tr && !ev.target.closest('a')) {
    const k = tr.dataset.epic;
    UI.open.has(k) ? UI.open.delete(k) : UI.open.add(k);
    renderEpics();
  }
});
$('#epic-sort').addEventListener('change', (e) => { UI.epicSort = e.target.value; renderEpics(); });
$('#refresh').addEventListener('click', () => load());
$('#reset-today').addEventListener('click', () => {
  for (const [id, d] of Object.entries(store.done)) if (d.date === todayStr()) delete store.done[id];
  save(); renderAll();
});
const tip = $('#tip');
document.addEventListener('mousemove', (e) => {
  const t = e.target.closest('[data-tip]');
  if (!t) { tip.style.display = 'none'; return; }
  tip.textContent = t.dataset.tip;
  tip.style.display = 'block';
  tip.style.left = e.clientX + 12 + 'px';
  tip.style.top = e.clientY + 14 + 'px';
});

// ---------- boot ----------
async function load() {
  const warnings = [];
  $('#banners').innerHTML = '';
  $('#refresh').disabled = true;
  try {
    STATUS = await api('/api/status');
    CFG = STATUS.config; BASE = STATUS.jiraBaseUrl; F = CFG.fields;
    const demo = STATUS.mode === 'demo';
    $('#mode').className = `badge ${demo ? 'demo' : 'live'}`;
    $('#mode').textContent = demo ? '● Demo data' : '● Live · read-only';
    const raw = demo ? window.NEXUS_DEMO : await loadLive(warnings);
    DATA = analyse(raw);
    $('#subtitle').textContent = `${CFG.scope.label} · ${DATA.me.displayName} · ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`;
    $('#refreshed').textContent = `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    if (demo) warnings.unshift('Demo mode: the people, epics and stories below are made up. Start the server with JIRA_PAT set to see your NXS data (see README).');
    renderLinks();
    renderAll();
    $('#footer').textContent = `Scope: ${CFG.scope.jql} · Read-only: nothing on this page changes Jira. Ticks and snoozes are saved in this browser only.`;
  } catch (e) {
    $('#banners').innerHTML = `<div class="banner error"><b>Could not load data.</b> ${esc(e.message)}</div>`;
    $('#todo').innerHTML = '';
    $('#epics').innerHTML = '';
  } finally {
    $('#refresh').disabled = false;
  }
  $('#banners').innerHTML += warnings.map((w) => `<div class="banner">${esc(w)}</div>`).join('');
}
load();
