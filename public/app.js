// Draws the page from /api/wrapped. The club's name and texts are in the page itself, from its settings.
const SITE = JSON.parse(document.getElementById('site').textContent);
const app = document.getElementById('app');
const nf = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 1 });
const fmt = v => nf.format(v);
const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const COMPASS = { north: 'N', south: 'S', west: 'V', east: 'Ö' };

// Builds an element. Text is always set as text, never as HTML.
function h(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.setAttribute('style', v);
    else e.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const svg = markup => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild; };

const count = (value, decimals = false) => h('span', { 'data-count': value, 'data-dec': decimals ? '1' : null }, fmt(value));
const place = p => (p && p.place ? h('div', { class: 'place reveal' }, `Plats ${p.place} av ${p.of} ${p.group}`) : null);
const label = text => h('div', { class: 'label reveal' }, text);
const screen = (cls, id, ...children) => h('section', { class: `screen ${cls}`, id }, ...children);
const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

const PLANE = '<svg class="plane" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8l5 18 19 8v5l-19-4-2 13 7 5v4l-10-3-10 3v-4l7-5-2-13-19 4v-5l19-8z" fill="currentColor"/></svg>';
const SOCK = `<svg class="sockpic reveal" viewBox="0 0 200 140" aria-hidden="true">
  <rect x="18" y="10" width="6" height="128" fill="currentColor"/>
  <circle cx="21" cy="10" r="6" fill="currentColor"/>
  <path d="M24 22 L190 40 L190 66 L24 78 Z" fill="#fff"/>
  <path d="M24 22 L57 26 L57 74 L24 78 Z M90 29 L123 33 L123 66 L90 70 Z M157 36 L190 40 L190 66 L157 66 Z" fill="currentColor"/>
</svg>`;

function flap(text) {
  return h('span', { class: 'flap', 'aria-label': text }, [...text].map(c => h('span', { 'aria-hidden': 'true' }, c === ' ' ? '\u00a0' : c)));
}

function dateText(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

// ---------- Login ----------
function renderLogin(message) {
  app.replaceChildren();
  const err = h('p', { class: 'error', role: 'alert' }, message ?? '');
  const user = h('input', { name: 'username', autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false' });
  const pass = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn', type: 'submit' }, 'Gå ombord');
  const form = h('form', {
    onsubmit: async ev => {
      ev.preventDefault();
      btn.disabled = true; err.textContent = '';
      try {
        const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: user.value, password: pass.value }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { err.textContent = d.error ?? 'Inloggningen misslyckades.'; btn.disabled = false; pass.value = ''; return; }
        load();
      } catch { err.textContent = 'Kunde inte nå servern.'; btn.disabled = false; }
    },
  },
  h('label', {}, 'Användarnamn i myWebLog', user),
  h('label', {}, 'Lösenord', pass),
  err, btn,
  h('p', { class: 'fine' }, `Lösenordet kontrolleras mot myWebLog och sparas inte här.${SITE.usageNotice ? ' Vi sparar ditt namn och när du besöker sidan i tre månader, för att se hur Wrapped används.' : ''}`));

  app.append(screen('night center', 'login',
    h('div', { class: 'label' }, SITE.title),
    h('h2', {}, `Wrapped ${SITE.year}`),
    h('div', { class: 'pass' },
      h('div', { class: 'pass-top' }, h('b', {}, 'BOARDING PASS'), h('span', { class: 'mono' }, 'Medlemmar')),
      h('div', { class: 'pass-route' },
        h('div', {}, h('small', {}, 'Från'), h('b', {}, SITE.short), h('span', {}, SITE.home)),
        h('div', { style: 'text-align:right' }, h('small', {}, 'Till'), h('b', {}, String(SITE.year)), h('span', {}, 'Ditt flygår'))),
      form)));
  user.focus();
}

// ---------- Part 1 ----------
function personal(me, club) {
  const out = [];
  if (!me.flew) {
    out.push(screen('night', 'me',
      label('Del 1 / Ditt flygår'),
      h('h2', { class: 'reveal' }, `Hej ${me.name}!`),
      h('p', { class: 'lead reveal' }, me.instructorHours
        ? `Du har inte flugit som pilot i år, men ${fmt(me.instructorHours)} timmar som lärare. Tack för att du delar med dig!`
        : 'Vi hittar inga flygpass i loggboken med dig i år. Banan finns kvar, och nästa år är ett nytt år.'),
      h('button', { class: 'btn reveal', onclick: () => scrollTo('club') }, 'Till klubbens år →')));
    return out;
  }
  const t = me.time;
  out.push(screen('sign', 'me',
    label(`Del 1 / Ditt flygår, ${me.name}`),
    h('h2', { class: 'reveal' }, 'Din flygtid'),
    h('div', { class: 'big reveal' }, count(t.hours), h('small', {}, 'h'), count(t.minutes), h('small', {}, 'min')),
    h('p', { class: 'reveal' }, `Det är ${fmt(t.days)} dygn i luften som pilot.`),
    place(t)));

  if (me.cost) {
    const c = me.cost;
    out.push(screen('night', 'cost',
      label('Din flygnota'),
      h('h2', { class: 'reveal' }, 'Vad kostade flygåret?'),
      h('div', { class: 'big reveal' }, count(c.amount), h('small', {}, 'kr')),
      h('dl', { class: 'kpis reveal' },
        c.perHour ? h('div', {}, h('dt', {}, 'Per flygtimme'), h('dd', {}, count(c.perHour), h('small', {}, ' kr'))) : null,
        h('div', {}, h('dt', {}, 'Per flygpass'), h('dd', {}, count(c.perFlight), h('small', {}, ' kr'))),
        h('div', {}, h('dt', {}, 'Per månad'), h('dd', {}, count(c.perMonth), h('small', {}, ' kr'))),
        c.clubPerHour ? h('div', {}, h('dt', {}, 'Klubbens snitt per timme'), h('dd', {}, count(c.clubPerHour), h('small', {}, ' kr'))) : null),
      h('p', { class: 'fine reveal' }, 'Nettot av dina debiteringar i myWebLog som hör till flygpass. Bara du ser din nota.')));
  }

  const f = me.flights;
  out.push(screen('grass', 'flights',
    label('I loggboken'),
    h('h2', { class: 'reveal' }, f.landings === null ? 'Flygpass' : 'Flygpass och landningar'),
    h('dl', { class: 'kpis reveal' },
      h('div', {}, h('dt', {}, 'Flygpass'), h('dd', {}, count(f.count), h('span', { class: 'rank' }, `Plats ${f.place} av ${f.of}`))),
      f.landings === null ? null : h('div', {}, h('dt', {}, 'Landningar'), h('dd', {}, count(f.landings), f.landingsPlace.place ? h('span', { class: 'rank' }, `Plats ${f.landingsPlace.place} av ${f.landingsPlace.of}`) : null))),
    h('p', { class: 'reveal' }, f.count && f.landings !== null ? `Det blir ${fmt(Math.round(f.landings / f.count * 10) / 10)} landningar per pass i snitt.` : ''),
    h('div', { class: 'runway', 'aria-hidden': 'true' }, Array.from({ length: 6 }, () => h('i')))));

  const a = me.aircraft;
  const maxA = Math.max(...a.list.map(x => x.hours), 0.1);
  out.push(screen('paper', 'aircraft',
    label('Flygplan'),
    h('h2', { class: 'reveal' }, 'Din trogna följeslagare'),
    h('div', { class: 'tail reveal' }, a.favourite.reg),
    h('p', { class: 'reveal' }, `${fmt(a.favourite.hours)} timmar tillsammans i år.`),
    place(a),
    h('div', { class: 'list reveal', style: 'margin-top:12px' }, a.list.map(x =>
      h('div', { class: 'hbar' }, h('span', {}, x.reg),
        h('div', { class: 'track', style: 'background:rgba(14,26,43,.12)' }, h('div', { class: 'fill', style: `--w:${x.hours / maxA * 100};background:var(--ink)` })),
        h('span', {}, `${fmt(x.hours)} h`))))));

  const s = me.season;
  const maxM = Math.max(...s.months, 0.1);
  out.push(screen('night', 'season',
    label('Flygsäsongen'),
    h('h2', { class: 'reveal' }, `Mest flygtid: ${MONTHS[s.best]}.`),
    h('div', { class: 'big reveal' }, count(s.bestHours, true), h('small', {}, 'h')),
    h('p', { class: 'reveal' }, `Du flög under ${s.monthsFlown} av årets tolv månader.`),
    h('div', { style: 'color:var(--sign)' },
      h('div', { class: 'bars', role: 'img', 'aria-label': 'Flygtid per månad' }, s.months.map((v, i) => h('div', { class: i === s.best ? 'best' : '', style: `--h:${v / maxM * 100}`, title: `${MONTHS[i]}: ${fmt(v)} h` }))),
      h('div', { class: 'bars-legend' }, MONTHS.map(m => h('span', {}, m[0].toUpperCase())))),
    h('p', { class: 'fine' }, 'Flygtid per månad, i timmar.')));

  if (me.student) {
    out.push(screen('sign', 'student',
      label('Framtidens piloter'),
      h('h2', { class: 'reveal' }, 'Ditt år som elev'),
      h('dl', { class: 'kpis reveal' }, me.student.map(x =>
        h('div', {}, h('dt', {}, x.title), h('dd', {}, count(x.value, x.unit === 'h'), h('small', {}, ` ${x.unit}`), h('span', { class: 'rank' }, `Plats ${x.place} av ${x.of} ${x.group}`)))))));
  }

  const p = me.profile;
  out.push(screen('sock', 'profile',
    label('Din pilotprofil · Du är'),
    h('h1', { class: 'reveal', style: 'font-size:clamp(40px,12vw,68px)' }, p.title),
    h('p', { class: 'lead reveal' }, p.text),
    h('div', { class: 'reveal' }, h('div', { class: 'big', style: 'font-size:56px' }, count(p.value, !Number.isInteger(p.value))), h('b', {}, p.label)),
    svg(SOCK)));

  if (me.trophies.length) {
    out.push(screen('night', 'trophies',
      label('Dina höjdpunkter'),
      h('h2', { class: 'reveal' }, `Ditt prisskåp ${club.year}`),
      h('p', { class: 'reveal' }, `Profil: ${p.title}. Här är dina bästa placeringar i år:`),
      h('div', { class: 'list reveal' }, me.trophies.map(x =>
        h('div', { class: 'trophy' }, h('div', { class: 'no' }, x.place), h('div', {}, h('b', {}, x.title), h('span', {}, `Plats ${x.place} av ${x.of} ${x.group}`)))))));
  }

  if (me.compare) {
    const c = me.compare;
    const row = (name, [was, now], unit) => {
      const d = Math.round((now - was) * 10) / 10;
      return h('div', { class: 'compare-row' }, h('span', {}, name), h('span', { class: 'was' }, `${fmt(was)}`), h('span', { class: 'now' }, count(now, unit === 'h')), h('span', { class: 'diff' }, `${d > 0 ? '+' : ''}${fmt(d)}`));
    };
    out.push(screen('paper', 'compare',
      label(`Jämfört med ${c.year}`),
      h('h2', { class: 'reveal' }, c.hours[1] >= c.hours[0] ? 'Mer i luften än i fjol.' : 'Ett lugnare år än i fjol.'),
      h('div', { class: 'compare reveal' },
        h('div', { class: 'compare-row mono', style: 'font-size:11px;font-weight:700;border:0;padding:0' }, h('span'), h('span', {}, String(c.year)), h('span', {}, String(club.year)), h('span', {}, 'Skillnad')),
        row('Timmar', c.hours, 'h'), row('Flygpass', c.flights), c.landings ? row('Landningar', c.landings) : null)));
  }
  return out;
}

// ---------- Part 2 ----------
function clubPart(club) {
  const out = [];
  out.push(screen('sign center', 'to-club',
    label('Nästa kapitel'),
    h('h2', { class: 'reveal' }, 'Men hur gick det för resten av klubben?'),
    h('p', { class: 'reveal' }, SITE.texts.nextChapter),
    h('button', { class: 'btn dark reveal', style: 'align-self:center', onclick: () => scrollTo('club') }, 'Till klubbens år →')));

  const rows = [
    ['Timmar i luften', `${fmt(club.hours)} h`], ['Flygpass', fmt(club.flights)], club.landings !== null ? ['Landningar', fmt(club.landings)] : null,
    ['Aktiva piloter', fmt(club.pilots)], ['Flygfält', fmt(club.fields)], ['Länder', fmt(club.countries)],
    club.cost !== null ? ['Klubbens flygnota', `${fmt(club.cost)} kr`] : null,
  ].filter(Boolean);
  out.push(screen('night', 'club',
    label(`Del 2 / Klubbens år ${club.year}`),
    h('h2', { class: 'reveal' }, 'Tillsammans i luften.'),
    h('div', { class: 'board reveal' },
      h('div', { class: 'board-row board-head' }, h('span', {}, `${SITE.texts.board} · Årsstatistik`), h('span', {}, `T.o.m. ${dateText(club.asOf)}`)),
      rows.map(([k, v]) => h('div', { class: 'board-row' }, h('span', {}, k), h('b', {}, v)))),
    club.cost !== null ? h('p', { class: 'fine reveal' }, 'Flygnotan är summan av debiteringar för flygpass i myWebLog, inte klubbens driftkostnad.') : null,
    club.withoutPosition.length ? h('p', { class: 'fine reveal' }, `Platser utan känd position räknas inte i sträckor och väderstreck: ${club.withoutPosition.join(', ')}.`) : null));

  club.chapters.forEach((ch, i) => {
    out.push(h('div', { class: 'band night' }, screen('night', `chapter-${ch.id}`,
      h('div', { class: 'chapter-head' },
        label(`Kapitel ${i + 1}`),
        h('h2', { class: 'reveal', style: 'color:var(--sign)' }, ch.title),
        h('p', { class: 'reveal' }, ch.intro)),
      h('div', { class: 'list' }, ch.awards.map(a => {
        const many = a.winners.length > 1;
        return h('article', { class: 'award reveal' },
          h('div', { class: 'main' },
            h('h3', {}, a.title),
            h('div', { class: 'who' }, `${many ? 'Delad vinst' : 'Vinnare'} · ${a.winners.join(', ')}`),
            h('div', { class: 'how' }, a.how),
            a.detail ? h('div', { class: 'detail' }, a.detail) : null),
          a.value === null
            ? h('div', { class: 'stub icon' }, h('b', {}, COMPASS[a.id] ?? '★'), h('small', {}, 'väderstreck'))
            : h('div', { class: 'stub' }, h('b', {}, count(a.value, (a.unit ?? '').startsWith('h'))), h('small', {}, a.unit ?? '')));
      })),
      i < club.chapters.length - 1
        ? h('button', { class: 'btn ghost next reveal', onclick: () => scrollTo(`chapter-${club.chapters[i + 1].id}`) }, 'Nästa kapitel →')
        : null)));
  });

  out.push(screen('sign center', 'end',
    label(`Slut på loggboken / ${club.year}`),
    h('h1', { class: 'reveal' }, 'Vi ses på fältet!'),
    h('p', { class: 'reveal' }, SITE.title === SITE.club ? SITE.club : `${SITE.title} · ${SITE.club}`),
    h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center', class: 'reveal' },
      h('button', { class: 'btn dark', onclick: () => scrollTo('start') }, 'Till början'),
      h('button', { class: 'btn ghost', onclick: logout }, 'Logga ut'))));
  return out;
}

// The top bar, with a menu that jumps to each part and chapter.
function topbar(club) {
  const entries = [
    ['start', 'Start'], ['me', 'Ditt flygår'], ['club', 'Klubbens år'],
    ...club.chapters.map((ch, i) => [`chapter-${ch.id}`, `Kapitel ${i + 1} · ${ch.title}`]),
    ['end', 'Slut på loggboken'],
  ];
  const button = h('button', { 'aria-expanded': 'false', 'aria-controls': 'chapters' }, 'Kapitel');
  const close = () => { panel.hidden = true; button.setAttribute('aria-expanded', 'false'); };
  const panel = h('nav', { id: 'chapters', class: 'chapters', hidden: true, 'aria-label': 'Kapitel' },
    h('ol', {}, entries.map(([id, text]) => h('li', {},
      h('button', { onclick: () => { close(); scrollTo(id); } }, text)))));
  button.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) panel.querySelector('button')?.focus();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { close(); button.focus(); } });
  document.addEventListener('click', e => { if (!panel.hidden && !panel.contains(e.target) && e.target !== button) close(); });
  return h('div', { class: 'topbar', id: 'topbar' },
    h('span', {}, `${SITE.short} · Wrapped ${SITE.year}`),
    h('div', { class: 'topbar-actions' }, button, h('button', { onclick: logout }, 'Logga ut')),
    panel);
}

async function logout() {
  await fetch('/api/logout', { method: 'POST' }).catch(() => {});
  document.getElementById('topbar')?.remove();
  window.scrollTo(0, 0);
  renderLogin();
}

function renderWrapped({ club, me }) {
  app.replaceChildren();
  document.getElementById('topbar')?.remove();
  document.body.prepend(topbar(club));
  const start = screen('night', 'start',
    svg(PLANE),
    label(`Årskrönika / t.o.m. ${dateText(club.asOf)}`),
    h('div', { class: 'board reveal' },
      h('div', { class: 'board-row board-head' }, h('span', {}, 'Avgångar'), h('span', {}, 'Gate')),
      h('div', { class: 'board-row' }, flap(SITE.home.toUpperCase()), h('b', {}, SITE.texts.gate)),
      h('div', { class: 'board-row' }, h('span', {}, 'Ditt flygår'), h('b', {}, '1 · Boarding')),
      h('div', { class: 'board-row' }, h('span', {}, 'Klubbens år'), h('b', {}, '2 · I tid'))),
    h('h1', { class: 'reveal' }, 'Wrapped', h('br'), h('span', { style: 'color:var(--sign)' }, String(club.year))),
    h('p', { class: 'lead reveal' }, SITE.texts.lead),
    h('button', { class: 'btn reveal', onclick: () => scrollTo('me') }, '▶ Starta mitt flygår'));
  app.append(start, ...personal(me, club), ...clubPart(club));
  watch();
}

// Shows sections and counts numbers up as they come into view.
function watch() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const io = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const s = en.target;
      s.classList.add('in');
      io.unobserve(s);
      if (!reduce) s.querySelectorAll('[data-count]').forEach(countUp);
    }
  }, { threshold: 0.25 });
  document.querySelectorAll('.screen').forEach(s => io.observe(s));
}

function countUp(el) {
  const target = Number(el.dataset.count);
  const dec = el.dataset.dec === '1';
  const t0 = performance.now();
  const dur = 1100;
  const step = now => {
    const k = Math.min(1, (now - t0) / dur);
    const v = target * (1 - Math.pow(1 - k, 3));
    el.textContent = fmt(dec ? Math.round(v * 10) / 10 : Math.round(v));
    if (k < 1) requestAnimationFrame(step); else el.textContent = fmt(target);
  };
  requestAnimationFrame(step);
}

async function load() {
  document.getElementById('topbar')?.remove();
  try {
    const res = await fetch('/api/wrapped', { cache: 'no-store' });
    if (res.status === 401) return renderLogin();
    const d = await res.json();
    if (!res.ok) {
      app.replaceChildren(screen('night center', 'wait', h('p', { class: 'mono' }, d.error ?? 'Något gick fel.')));
      if (res.status === 503) setTimeout(load, 15000);
      return;
    }
    renderWrapped(d);
  } catch {
    app.replaceChildren(screen('night center', 'wait', h('p', { class: 'mono' }, 'Kunde inte nå servern.')));
  }
}

load();
