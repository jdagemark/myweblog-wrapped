// Fills the club's name, colours and texts into the page and the icon.
const escape = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function renderPage(html, club, year) {
  const { lead, gate, board, nextChapter } = club.texts;
  // Seen by anyone, also before login. Only what the page needs.
  const site = { club: club.club, title: club.title, short: club.short, home: club.home.name, year, usageNotice: club.recordUsage && club.usageNotice, texts: { lead, gate, board, nextChapter } };
  const values = {
    title: escape(club.title),
    night: club.colours.night,
    colours: Object.entries(club.colours).map(([k, v]) => `--${k}:${v}`).join(';'),
    site: JSON.stringify(site).replace(/</g, '\\u003c'),
  };
  return html.replace(/\{\{(\w+)\}\}/g, (all, key) => values[key] ?? all);
}

export const renderIcon = (svg, club) => svg.replaceAll('#ffc20e', club.colours.sign).replaceAll('#0e1a2b', club.colours.ink);
