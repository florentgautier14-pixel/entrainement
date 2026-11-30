// Semaine type — reprise de l'onglet "Semaine type" du Google Sheet.
// Clé = jour de la semaine (1 = lundi … 7 = dimanche).
// km = estimation utilisée tant que Strava n'est pas branché (modifiable au check).

export const WEEK_TEMPLATE = {
  1: { run: { title: 'Footing EF', detail: 'Footing facile 40-50 min — si possible', km: 9, optional: true }, renfo: 'A' },
  2: { run: { title: 'EF ou repos', detail: "Footing facile, ou un peu d'allure si en forme", km: 8, optional: true }, renfo: 'B' },
  3: { run: { title: 'Footing EF', detail: 'Footing facile 40-50 min — si possible', km: 9, optional: true }, renfo: 'C' },
  4: { run: { title: 'Footing + lignes droites', detail: 'Footing + 4-6 lignes droites (ou repos)', km: 8, optional: true }, renfo: 'D' },
  5: { run: { title: 'Footing court ou repos', detail: 'Au feeling', km: 6, optional: true }, renfo: 'E' },
  6: { rest: 'Rien (famille)' },
  7: { sunday: true },
};

// Le dimanche : sortie longue solo le matin OU sortie en groupe le soir.
export const SUNDAY_VARIANTS = {
  solo: {
    label: '☀️ Solo matin',
    title: 'Sortie longue · solo',
    detail: '1h00-1h15, EF/vallonné — la séance à ne pas rater',
    slot: 'matin',
    km: 13,
  },
  groupe: {
    label: '👥 Groupe soir',
    title: 'Sortie en groupe',
    detail: '~1h, un peu moins longue — la séance à ne pas rater',
    slot: 'soir',
    km: 11,
  },
};

export const RUN_SLOT = 'midi'; // en semaine : pause déj
export const KM_TARGET = { min: 30, max: 40 };
export const SLOT_LABEL = { matin: 'Matin', midi: 'Midi', soir: 'Soir' };
