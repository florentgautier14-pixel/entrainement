// Analyses par Claude : chaque sortie running / vélo, et bilan de progression hebdomadaire.
import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-opus-5-5';

const SYSTEM = `Tu es le coach personnel de l'athlète : course à pied surtout, vélo parfois.
Tu écris en français, tu le tutoies, ton ton est direct, précis et bienveillant.
Règles :
- Appuie-toi uniquement sur les données fournies. Si une donnée manque, n'invente rien.
- Donne des constats concrets et chiffrés (allures en min/km, durées lisibles comme 1h05, FC en bpm), pas de généralités.
- Tiens compte de son profil, de sa phase d'entraînement et de son programme (fournis dans le contexte).
- Pas de jargon inutile, pas de formules de politesse, pas d'emoji superflu.`;

async function ask(env, prompt, { maxTokens, effort }) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  // Fallbacks côté serveur : si le modèle décline (classifieurs de sécurité), l'API relance
  // la même demande sur un modèle de repli au lieu de ne rien renvoyer.
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  });
  if (res.stop_reason === 'refusal') throw new Error('Claude n’a pas pu produire cette analyse.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  if (!text) throw new Error('Réponse vide de Claude.');
  return text;
}

/** Première ligne = résumé (notification), le reste = texte complet. */
function split(text) {
  const lines = text.split('\n');
  const headline = lines.shift().replace(/^#+\s*/, '').replace(/^\*\*|\*\*$/g, '').trim();
  return { headline: headline.slice(0, 160), body: lines.join('\n').trim() || headline };
}

const fmt = (obj) => JSON.stringify(obj, null, 0);

export async function analyseActivity(env, { activity, recent, wellness, ctx }) {
  const prompt = `CONTEXTE ATHLÈTE
Profil : ${ctx.athleteNote || 'non renseigné'}
Programme (semaine type) : ${fmt(ctx.program || {})}
Plan (objectif, phases, séances de qualité) : ${fmt(ctx.plan || {})}
Feu du jour et charge (calculés dans l'appli) : ${fmt({ feu: ctx.feu_du_jour, charge: ctx.charge })}
Séance prévue ce jour-là dans l'appli : ${fmt((ctx.sessions || []).filter((s) => s.date === activity.date.slice(0, 10)))}
Records actuels : ${fmt(ctx.records || {})}
Allures personnelles (calculées dans l'appli) : ${fmt(ctx.allures || {})}

SOMMEIL / RÉCUPÉRATION (7 dernières nuits, Garmin) : ${fmt(wellness)}

ACTIVITÉS DES 4 DERNIÈRES SEMAINES : ${fmt(recent)}

SORTIE À ANALYSER : ${fmt(activity)}

CONSIGNE
Écris d'abord UNE ligne de résumé de 90 caractères maximum (elle sert de notification), puis une ligne vide,
puis l'analyse en 4 à 6 phrases (120 mots maximum) : ce qui ressort de la sortie (allure, régularité des km,
FC / effort, dénivelé), la comparaison avec les dernières semaines, la cohérence avec le programme et la
récupération, et un conseil concret pour la prochaine séance.`;
  return split(await ask(env, prompt, { maxTokens: 6000, effort: 'medium' }));
}

export async function weeklyReview(env, { weeks, activities, wellnessWeeks, ctx }) {
  const prompt = `CONTEXTE ATHLÈTE
Profil : ${ctx.athleteNote || 'non renseigné'}
Programme (semaine type) : ${fmt(ctx.program || {})}
Plan (objectif de course, phase de chaque semaine, km visés, séance de qualité) : ${fmt(ctx.plan || {})}
Charge d'entraînement (effort relatif Strava, 7 j vs moyenne 4 sem.) : ${fmt(ctx.charge || {})}
Objectif de volume cette semaine : ${fmt(ctx.kmTarget || {})} km de course
Records : ${fmt(ctx.records || {})}
Allures personnelles (calculées dans l'appli) : ${fmt(ctx.allures || {})}
Routine quotidienne pompes + tractions : ${fmt(ctx.routine || {})}
Séances de l'appli (8 semaines, prévu / fait / annulé, renfo compris, avec ressenti 1-10 et douleurs notées) : ${fmt(ctx.sessionsByWeek || [])}

SYNTHÈSE PAR SEMAINE (Strava) : ${fmt(weeks)}
DÉTAIL DES ACTIVITÉS (8 semaines) : ${fmt(activities)}
SOMMEIL / VFC / FC REPOS PAR SEMAINE (Garmin) : ${fmt(wellnessWeeks)}

CONSIGNE
Fais le bilan de ses 8 dernières semaines, avec un regard de coach.
Écris d'abord UNE ligne de résumé de 90 caractères maximum (notification), puis une ligne vide, puis exactement :
## ✅ Ce qui va
(2 à 4 puces)
## ⚠️ Ce qui ne va pas
(2 à 4 puces)
## 🔧 Ce qu'il faut changer
(2 à 4 puces concrètes)
## 📅 Programme des 2 prochaines semaines
(adaptation concrète du plan si utile : jours, séances de qualité, volumes, en t'appuyant sur ses allures et la phase en cours ; sinon dis que le plan convient)
300 mots maximum au total.`;
  return split(await ask(env, prompt, { maxTokens: 12000, effort: 'high' }));
}

/** Question libre de l'athlète (écran Coach), avec tout son contexte et l'historique récent. */
export async function answerQuestion(env, { question, history, weeks, activities, wellnessWeeks, ctx }) {
  const prompt = `CONTEXTE ATHLÈTE
Profil : ${ctx.athleteNote || 'non renseigné'}
Programme (semaine type) : ${fmt(ctx.program || {})}
Plan (objectif, phases, séances de qualité) : ${fmt(ctx.plan || {})}
Allures personnelles : ${fmt(ctx.allures || {})}
Feu du jour et charge : ${fmt({ feu: ctx.feu_du_jour, charge: ctx.charge })}
Records : ${fmt(ctx.records || {})}
Séances de l'appli (avec ressentis et douleurs) : ${fmt(ctx.sessions || [])}

SYNTHÈSE PAR SEMAINE (Strava) : ${fmt(weeks)}
DÉTAIL DES ACTIVITÉS (8 semaines) : ${fmt(activities)}
SOMMEIL / VFC / FC REPOS PAR SEMAINE (Garmin) : ${fmt(wellnessWeeks)}

ÉCHANGES PRÉCÉDENTS : ${fmt(history || [])}

QUESTION DE L'ATHLÈTE : ${question}

CONSIGNE
Réponds directement à la question, en t'appuyant sur ses données. Écris d'abord UNE ligne de résumé
de 90 caractères maximum, puis une ligne vide, puis ta réponse (200 mots maximum, puces si utile).
Si la question touche à une douleur qui dure ou à la santé, conseille aussi de consulter.`;
  return split(await ask(env, prompt, { maxTokens: 8000, effort: 'medium' }));
}
