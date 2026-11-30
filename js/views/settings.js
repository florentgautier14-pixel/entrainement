// Réglages : progression tractions, dimanche par défaut, son, sauvegarde.
import { getMeta, setMeta, exportData, importData } from '../db.js';
import { todayKey } from '../dates.js';
import { phaseInfo } from '../data/daily.js';
import { refresh, toast } from '../ui/components.js';

export function render(el) {
  const today = todayKey();
  const pullStart = getMeta('pullStart', today);
  const ph = phaseInfo(pullStart, today);
  const sunday = getMeta('sundayDefault', 'solo');
  const sound = getMeta('sound', true);

  el.innerHTML = `
    <div class="wk-head">
      <a class="icon-btn" href="#/" aria-label="Retour">‹</a>
      <div class="wk-title"><b>Réglages</b></div>
      <span style="width:42px"></span>
    </div>

    <h2 class="section-title">Programme</h2>
    <div class="card">
      <div class="field">
        <div class="fl-l">Début de la progression tractions<small>Aujourd'hui : phase ${ph.n} (${ph.title}), semaine ${ph.week}</small></div>
        <input type="date" id="pullStart" value="${pullStart}" max="${today}">
      </div>
      <div class="field">
        <div class="fl-l">Sortie du dimanche par défaut<small>Pour les prochaines semaines générées</small></div>
        <div class="seg run" style="margin:0;min-width:170px">
          <button data-act="sunday" data-v="solo" class="${sunday === 'solo' ? 'on' : ''}">Solo</button>
          <button data-act="sunday" data-v="groupe" class="${sunday === 'groupe' ? 'on' : ''}">Groupe</button>
        </div>
      </div>
      <div class="field">
        <div class="fl-l">Bips du renfo guidé<small>La vibration reste active</small></div>
        <div class="seg renfo" style="margin:0;min-width:140px">
          <button data-act="sound" data-v="1" class="${sound ? 'on' : ''}">Oui</button>
          <button data-act="sound" data-v="0" class="${!sound ? 'on' : ''}">Non</button>
        </div>
      </div>
    </div>

    <h2 class="section-title">Strava</h2>
    <div class="card">
      <div class="fl-l">Bientôt (v2)<small>Connexion à ton compte, coche auto des sorties, km de la semaine, records et segments/KOM.</small></div>
    </div>

    <h2 class="section-title">Sauvegarde</h2>
    <div class="card">
      <p class="muted" style="margin:0 0 12px;font-size:14px">Les données sont stockées uniquement sur ce téléphone. Exporte de temps en temps un fichier de sauvegarde.</p>
      <div class="actions" style="margin-top:0">
        <button class="btn" data-act="export">⬇ Exporter</button>
        <button class="btn" data-act="import">⬆ Importer</button>
      </div>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
    </div>
    <p class="hint" style="text-align:center;margin-top:16px">Mon entraînement · v1.0</p>
  `;

  el.querySelector('#pullStart').addEventListener('change', (e) => {
    if (!e.target.value) return;
    setMeta('pullStart', e.target.value);
    toast('Date de début enregistrée');
    refresh();
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'sunday') { setMeta('sundayDefault', b.dataset.v); return refresh(); }
    if (act === 'sound') { setMeta('sound', b.dataset.v === '1'); return refresh(); }
    if (act === 'export') {
      const blob = new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `entrainement-${today}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return;
    }
    if (act === 'import') el.querySelector('#importFile').click();
  });

  el.querySelector('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!confirm('Remplacer toutes les données de l’appli par ce fichier ?')) return;
    try {
      await importData(JSON.parse(await file.text()));
      toast('Sauvegarde restaurée ✓');
      refresh();
    } catch (err) {
      toast(`Import impossible : ${err.message}`);
    }
  });
}
