# Notes de test & prochaines versions

## Fait en v3.0 (1er déc. 2026)

- [x] Accueil : suggestion de segments Strava retirée de la séance du jour
      (l'écran Perfs garde sa section Segments / KOM).
- [x] Écran **Forme** (accès depuis l'accueil) : VFC avec zone normale 60 j, FC repos,
      score et durée de sommeil, ressenti du sommeil, pas, étages, VO2max, vues 4 sem. / 6 mois / 1 an.
- [x] Synthèse **Forme** sur l'accueil + note de la nuit (😫 → 😃).
- [x] Source : Garmin → Intervals.icu → appli (clé API dans les réglages, synchro auto toutes les 15 min).

## Fait en v3.1 (1er déc. 2026), suite aux retours de test

- [x] Série : réglage « Début de ta série » (jours passés comptés, série réelle depuis le 24/11).
- [x] Ressenti des nuits retiré : données uniquement.
- [x] Accueil refait : tout tient sur un écran (séances en lignes compactes, routine avec anneau 7 jours).
- [x] Renfo : « Terminer la séance plus tôt » (valider ou quitter), aperçu animé de tous les exercices avant de démarrer.
- [x] Animations : style mannequin (membres d'épaisseur variable, ombre, maintien en fin de mouvement), matériel redessiné.
- [x] Journal : carte de chaleur des km, total par semaine, stats du mois vs mois précédent, plus longue sortie, meilleure semaine.
- [x] Perfs : records et top 3 vides corrigés (Strava nomme les distances « 5k » en minuscules).

## Fait en v3.2

- [x] Accueil adaptatif à la hauteur d'écran (plus aéré sur grand téléphone, compact sur petit), avec resserrage automatique si ça dépasse.

## Fait en v3.3

- [x] Heure de coucher conseillée en semaine (score ≥ 90), lever réglable (6h45 par défaut).
- [x] Carte « Cette semaine » de l'accueil en barres de km par jour.
- [x] Records : best efforts redemandés à Strava (include_all_efforts) + diagnostic dans Perfs.

## Fait en v3.4

- [x] Records : Strava traduit les noms des distances (« 5 km », « Semi-marathon ») → reconnaissance par distance en mètres + noms FR/EN.
- [x] Journal : temps de course, D+, allure moyenne du mois, 6 derniers mois en barres, liste des sorties du mois.

## Fait en v4.3 (issues #1 à #6)

- [x] Renfo : tout l'écran en couleur (orange = ACTION, bleu = REPOS) + gros libellé, lisible de loin (#3).
- [x] Météo des cartes semaine = créneau 12h-14h, Météo-France pour J à J+3, jours au-delà de J+5 grisés avec « ~ » (#6).
- [x] Semaine en cours : codes de séance jour par jour (✓ faites, barrées si manquées), jours touchables (#5).
- [x] Carte Forme en deux blocs : « Cette nuit » (sommeil, durée, VFC) et « Hier » (FC repos, pas, étages ; VO2max dans l'en-tête) (#4).
- [x] Serveur : notification du coucher envoyée une seule fois (#2) ; notification du renfo du matin à 6h45, réglable (#1).

## Fait en v4.5 (audit du 12/12/2026, étape 1)

- [x] Sauvegarde automatique sur le serveur (2 fois par jour au plus, 30 jours d'historique), restauration depuis les réglages. Garde-fou : un téléphone presque vide n'écrase pas une sauvegarde complète.
- [x] Perfs : « Tes allures » (footing → vitesse) et temps équivalents, calculés depuis la meilleure course des 12 derniers mois (VDOT). Envoyées aussi au coach Claude.
- [x] Renfo guidé : annonces vocales (exercice, série, répétitions, repos, « dix secondes »), réglables.
- [x] Raccourcis de l'icône (appui long) : Renfo du jour, Journal, Coach, Perfs.
- [x] Mises à jour : rechargement automatique au retour sur l'appli si une nouvelle version s'est installée en arrière-plan.
- [x] Les exports ne contiennent plus le jeton du serveur.

## Fait en v5.0 (audit, étape 2)

- [x] Objectif de course (nom, date, distance 5 km → marathon, temps visé facultatif) depuis l'accueil (badge de phase) ou les réglages.
- [x] Phases automatiques : Foncier → Spécifique → Affûtage → Semaine de course, récup toutes les 4 semaines et après la course. Volume visé adapté à la phase.
- [x] Séance de qualité hebdomadaire (jour réglable, mardi par défaut) avec tes allures : côtes, fartlek, seuil, VMA, allure spécifique, rappel d'allure. Sortie longue avec rythme en phase spécifique.
- [x] Semaine type modifiable dans les réglages (course et renfo jour par jour) + volume de référence + « Appliquer aux semaines à venir ».
- [x] Panneau « Mon plan » : objectif, prédiction, phase en cours, semaines jusqu'à la course.
- [x] Le coach Claude reçoit l'objectif, les phases et les séances prévues.

## Fait en v5.1 (audit, étape 3)

- [x] Feu du jour (🟢 🟠 🔴) sur l'accueil et l'écran Forme : VFC, sommeil, FC de repos, charge, douleurs et ressentis. En orange / rouge, la séance de qualité du jour peut être remplacée par un footing en un toucher (réversible).
- [x] Charge d'entraînement (effort relatif Strava, toutes activités) : 12 semaines + ratio 7 j / 4 semaines sur l'écran Forme.
- [x] Ressenti après chaque séance (effort 1-10 + douleur éventuelle), demandé après la coche ou le renfo guidé, « Ressenti ? » sinon. Envoyé au coach ; une douleur qui revient passe le feu au rouge.
- [x] HIIT Strava = renfo : une activité HIIT de 5 min ou plus coche le renfo du jour (ou en crée un).

## Fait en v5.2 (audit, étape 4)

- [x] Progression du renfo : répétitions de la meilleure série notées en fin de séance guidée, « Dernière fois 11 · vise 12 » sur l'écran de départ, progression sur 3 mois dans la liste.
- [x] Questions au coach Claude depuis l'écran Coach (réponse avec tout ton contexte).
- [x] Trophées dans le Journal (série de routine, km de l'année, renfos, séances de qualité, records) + message à chaque nouveau palier.
- [x] « Partager ma semaine » (écran Semaine) : image prête pour WhatsApp.
- [x] Test automatique (GitHub Actions « Tester l'appli ») : chaque écran est ouvert dans Chromium avant toute mise en ligne.

## Fait en v5.3

- [x] Séance de qualité envoyée sur la montre : menu de la séance → « Envoyer sur ma montre » (calendrier Intervals.icu → Garmin Connect, si « Upload planned workouts » est coché côté Intervals.icu). À vérifier en vrai : les allures cibles arrivent-elles sur la montre ?
- [x] Accueil simplifié (réglage) : séance du jour et feu en grand, forme / semaine / météo repliées.

## Fait en v6.2

- [x] Courses test pendant la prépa (Mon plan) : semaine allégée avant, jours faciles après, séance de qualité repoussée. La côte 112 à Esquay (4 avril 2027) est ajoutée d'office.

## Fait en v6.2.1

- [x] Rappel du coucher envoyé 10 min avant (au lieu de 30), avec l'heure à laquelle dormir pour viser un score ≥ 90.

## Fait en v6.3

- [x] Onglet « Flamme » à la place de « Renfo » : série pompes + tractions en cours, prochain objectif, objectifs à venir datés, chemin parcouru, et 7 niveaux de pompes et de tractions (« Le défi dans le défi ») à glisser dans la routine. Les séances de renfo A à E restent accessibles en bas de la page.

## Fait en v6.4

- [x] La page « La Flamme » s'appelle « Défi ».
- [x] Chaque renfo guidé commence par les 20 pompes puis les tractions du jour, enchaînées, puis 1 min de récup et le travail spécialisé du jour. La validation de la séance note aussi la routine. Ce qui est déjà noté dans la journée n'est pas redemandé.
- [x] Séances A à E allégées : 15 min maximum au total, plus de pompes ni de tractions classiques en dehors de l'ouverture.

## Fait en v6.4.1

- [x] Superman retiré de la séance D (Florent n'aime pas cet exercice).
- [x] Pompes et tractions du début écrites dans la description de chaque séance de renfo.

## Fait en v6.4.2

- [x] Renfo : 1 min de récup entre les pompes et les tractions du début. Une série de hollow (A) et une de dead bug (B) en moins pour rester sous 15 min.

## Prochaines étapes (audit)

- Tester l'envoi sur la montre avec Florent (cibles d'allure vers Garmin).

## À décider

- Notifications (coucher − 10 min, nouvelle activité) + analyses Claude (activité, progression) :
  nécessite un petit serveur (Cloudflare Worker gratuit) et une clé API Claude.

## Retours de test (à traiter)

- (rien pour l'instant)

## Historique de la réflexion v3 « Forme »

**Objectif :** suivre l'évolution sur des semaines, des mois, voire un an :
- score de sommeil (+ durée),
- fréquence cardiaque de repos,
- VFC (HRV) nocturne.

**Le problème :** récupérer les données Garmin. Il n'y a pas d'API Garmin ouverte aux particuliers,
et les connecteurs communautaires sont souvent payants (Kailo est déjà relié à mon Garmin,
mais en formule gratuite la lecture des données est bloquée).

### Pistes étudiées (1er déc. 2026)

| Piste | Automatique ? | Coût | Fiabilité | Remarques |
|---|---|---|---|---|
| **Intervals.icu** (partenaire officiel Garmin) | ✅ oui, chaque jour | Gratuit | ✅ bonne (sync officielle) | L'appli peut lire son API directement (**CORS vérifié OK**). Clé API perso stockée sur le téléphone, comme Strava. Champs « wellness » : sommeil (score, durée), FC repos, VFC (rMSSD)… |
| Script non officiel (garminconnect / garth) sur GitHub Actions | ✅ oui | Gratuit | ⚠️ peut casser, zone grise des CGU | Identifiants Garmin à stocker côté GitHub. Les données ne doivent **pas** aller dans le dépôt public : il faudrait un dépôt privé + un jeton. Plus lourd. |
| Export manuel Garmin Connect (CSV des rapports) chaque semaine | ❌ manuel | Gratuit | ✅ | Routine hebdo : exporter puis importer dans l'appli. Pénible sur la durée. |
| Brancher la montre au PC une fois par semaine (lecture des fichiers FIT) | ❌ manuel | Gratuit | ⚠️ | Les fichiers de la montre ne contiennent pas toujours le score de sommeil ni le statut VFC calculés par Garmin Connect. Complexe à décoder. |
| Health Connect (Android) | ✅ | Gratuit | — | Inaccessible depuis une web app (API native uniquement). |
| Kailo en formule payante | ✅ | Payant | ✅ | Lisible par Claude (pour des analyses à la demande), pas par l'appli elle-même. |

**✅ Test du 1er déc. 2026 : compte Intervals.icu créé et relié à Garmin. Sommeil, FC repos et VFC remontent bien.**
Historique récupéré : **depuis début juillet 2026** (≈ 5 mois). Suffisant pour démarrer les vues
4 semaines et 6 mois. La vue 1 an se remplira toute seule d'ici l'été 2027. Option si besoin :
importer une seule fois l'export complet Garmin (demande de données sur le compte Garmin) pour l'historique d'avant juillet.

**Piste retenue : Intervals.icu.**
1. Créer un compte gratuit sur intervals.icu et le relier à Garmin Connect (« Settings → Connections → Garmin »).
2. Vérifier que les données wellness arrivent bien : sommeil, FC repos, VFC. Vérifier aussi
   **combien d'historique est récupéré** au branchement (à tester).
3. Récupérer l'**Athlete ID** et la **clé API** (Settings → Developer).
4. L'appli les lit chaque jour, comme pour Strava. Pas de serveur, pas de routine manuelle.
5. Plan B pour l'historique ancien : un export Garmin unique, importé une seule fois.

### Idées d'écran « Forme » (à affiner)

- Nouvel onglet ou section **Forme**, avec des vues **4 semaines / 6 mois / 1 an**.
- **VFC** : valeur de la nuit + moyenne glissante 7 j + bande « normale » calculée sur 60 j
  (même principe que le statut VFC Garmin). Signal doux si la moyenne 7 j passe sous la bande.
- **FC repos** : moyenne 7 j et tendance (une FC repos qui monte = fatigue ou maladie).
- **Sommeil** : score + durée, moyenne de la semaine, régularité.
- Tendances en un coup d'œil : ↑ ↓ par rapport au mois précédent.
- Croisement avec l'entraînement : km de la semaine et renfos à côté des courbes.
- Accueil (optionnel) : petit indicateur « forme du jour » (VFC / sommeil de la nuit).

### Questions ouvertes

- Onglet dédié « Forme », ou section dans « Perfs » ?
- Indicateur sur l'accueil : oui / non ?
- Autres données utiles : poids, body battery, VO2max, pas ?
