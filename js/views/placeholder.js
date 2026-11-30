// Écrans prévus pour les prochaines versions.
const PAGES = {
  journal: {
    icon: '📖',
    title: 'Journal',
    text: 'Arrive en v1.1.',
    items: [
      'Vue mois en calendrier',
      'Chaque jour : course, renfo, routine, km',
      'Code couleur et historique consultable',
    ],
  },
  perfs: {
    icon: '🏆',
    title: 'Records & perfs',
    text: 'Arrive en v2, avec la connexion Strava.',
    items: [
      'Records par distance (5 km, 10 km, semi…)',
      'Top 3 de l’année sur chaque distance',
      'Segments / KOM à portée',
    ],
  },
};

export function render(el, _arg, name) {
  const p = PAGES[name] || PAGES.journal;
  el.innerHTML = `
    <h1 class="page-h">${p.title}</h1>
    <div class="card placeholder">
      <div class="big">${p.icon}</div>
      <p>${p.text}</p>
      <ul>${p.items.map((i) => `<li>${i}</li>`).join('')}</ul>
    </div>`;
}
