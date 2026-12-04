# Incident authentification — base Supabase indisponible

Date du diagnostic : 4 décembre 2026.

## Symptôme

La page de connexion affiche « Troppi tentativi. Riprova tra 15 minuti. » dès la première tentative, même après plusieurs semaines sans connexion.

## Preuves recueillies

- Les connexions PostgreSQL directe et pooler échouent avec `tenant/user ... not found`.
- Le hostname du projet Supabase configuré ne répond plus dans le DNS (`NXDOMAIN`).
- Le hostname du pooler Supabase répond, mais rejette le tenant.
- En production, une invitation volontairement inexistante reçoit immédiatement `429` avec `Retry-After: 900` au lieu de `404`. Une clé neuve ne peut pas avoir dépassé dix lectures : c'est le refus fail-closed du limiteur lorsque sa table est injoignable.

**Conclusion : il ne s'agit pas d'un compteur de tentatives resté actif. La base configurée est indisponible et l'ancien code transformait cette panne en faux 429.**

## Remise en service — ordre obligatoire

1. Dans Supabase, vérifier si le projet historique est suspendu, supprimé ou remplacé.
2. Le restaurer / le réactiver avec ses données. **Ne pas créer une base vide pour faire repartir le login** : les utilisateurs, comptes et transactions ne doivent pas être reconstruits à zéro.
3. Si le projet ou la région a changé, récupérer les nouvelles URL depuis Supabase et mettre à jour les secrets Vercel :
   - `DATABASE_URL` : pooler Supabase, port `6543`, avec `pgbouncer=true` ;
   - `DIRECT_URL` : connexion de session, port `5432`, utilisée pour les migrations ;
   - conserver les mêmes références de projet dans les deux URL.
4. Mettre à jour le `.env` local avec les mêmes valeurs. Ne jamais committer ce fichier.
5. Ne pas changer `AUTH_SECRET` ou `CSRF_SECRET` pendant cette remise en service : les changer invaliderait les sessions et jetons encore valides.
6. Redéployer Vercel après correction des variables.

## Vérification après remise en service

```text
GET https://banca.monivia.it/api/health
```

- `200 {"status":"ok"}` : la base répond ;
- `503 {"status":"unavailable"}` : ne pas lancer de campagne de connexions, la base est encore injoignable.

Puis, avec un jeton d'invitation inexistant :

```text
GET https://banca.monivia.it/api/invites/<64-zéros>
```

- attendu : `404 Invito non valido` ;
- `429` signifie un vrai quota dépassé sur cette IP ;
- `503` signifie que la base/limiter store reste indisponible.

Une seule connexion réelle par rôle peut ensuite être faite. Ne pas utiliser plusieurs scripts de login en parallèle.

## Prévention

### Activité planifiée Vercel

`vercel.json` déclare deux appels quotidiens à `/api/health`, à 06:00 et 18:00 UTC. Chaque appel exécute un vrai `SELECT 1` : une page statique ne compterait pas comme activité de la base.

Cette cadence est compatible avec le plan Hobby : chaque tâche ne s'exécute qu'une fois par jour, dans l'heure planifiée. Elle réduit le risque de pause mais Supabase ne garantit pas un seuil précis d'activité. Le plan payant Supabase reste la seule suppression définitive de la mise en pause automatique.

### Alerte externe à configurer

Créer un monitor HTTPS (UptimeRobot, Better Stack ou équivalent) avec :

- URL : `https://banca.monivia.it/api/health` ;
- intervalle recommandé : 5 minutes ;
- succès attendu : HTTP 200 et corps `{"status":"ok"}` ;
- alerte email après 2 échecs consécutifs pour éviter les faux positifs ;
- aucune authentification et aucun secret dans l'URL.

Ces lectures servent aussi d'activité réelle supplémentaire. Ne pas utiliser un cron sur un PC local qui peut être éteint.

### Exploitation

- Surveiller dans Vercel les messages `[RATE-LIMIT] store unavailable` et `[HEALTH] database unavailable`.
- Vérifier l'historique des deux cron après leur première heure d'exécution : leur présence dans `vercel.json` ne prouve pas qu'ils ont déjà tourné.
- Tout 503 du limiteur doit être traité comme un incident d'infrastructure, pas comme une faute de l'utilisateur.
- Les mots de passe et secrets ne doivent jamais apparaître dans les logs ou ce runbook.
