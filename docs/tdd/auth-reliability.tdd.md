# Preuves TDD — fiabilité de l'authentification et de l'inscription

Date : 4 décembre 2026. Les parcours ont été dérivés de l'incident réel « premier login refusé après plusieurs semaines » et de l'audit des parcours de récupération/provisioning.

## Parcours couverts

- En tant qu'utilisateur, je ne dois pas être accusé d'avoir dépassé un quota lorsque la base est indisponible.
- En tant qu'utilisateur, mes connexions réussies ne doivent pas consommer mon quota de cinq échecs.
- En tant qu'utilisateur, une récupération de mot de passe ou un déblocage admin doit réellement me permettre de me reconnecter.
- En tant qu'admin, ma session doit pouvoir être renouvelée même sans compte bancaire associé.
- En tant qu'admin, la création d'un client et l'envoi de ses identifiants doivent signaler tout échec au lieu d'un faux succès.

## Checkpoints RED / GREEN

| Cycle | Checkpoint RED | Preuve RED | Checkpoint GREEN | Preuve GREEN |
|---|---|---|---|---|
| Throttling et CSRF | `a3c2fdc` | 10 échecs ciblés, 18 contrôles verts : faux 429, succès consommé, rejeu d'un 403 métier | `54ad32e` | 28/28 tests ciblés, `tsc --noEmit` propre |
| Email d'inscription | `a7d4367` | 4 échecs : `userId` absent, faux succès HTTP, état SMTP absent/obsolète | `f019984` | 14/14 tests ciblés, `tsc --noEmit` propre |
| Sessions admin | `deaf222` | 3 échecs : admin 403, durée 7 jours ramenée à 1, faux succès sans refresh | `d469698` | 7/7 tests ciblés, `tsc --noEmit` propre |
| Health check | `57d9d0d` | échec d'import : endpoint absent | `465d3fb` | 2/2 tests de santé |

Les commits RED sont restés locaux pendant le travail et n'ont pas été déployés.

## Garanties ajoutées après les cycles principaux

- Purge exacte du bucket courant après succès et de tous les buckets email après récupération.
- Email de login hashé et normalisé dans la clé du limiteur.
- Inconnu / cinquième échec / lock expiré / lock actif sur le login.
- Reset transactionnel : jeton consommé, mot de passe changé et sessions révoquées ensemble ; échec sans purge des limites.

## Validation finale

- `npx vitest run --pool=threads --no-file-parallelism` : **14 fichiers, 113/113 tests**.
- `npx tsc --noEmit` : **0 erreur**.
- `npm run build` dans une copie NTFS : **Next.js 16.5.0 + Turbopack, compilation et TypeScript réussis, 41 pages générées**. Le disque E: du projet est exFAT et ne permet pas les jonctions Turbopack ; la copie NTFS vérifie le code sans déplacer le projet.
- `/api/health`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/reset-password` et le proxy sont présents dans le manifeste de build.

## Couverture ciblée

Commande : Vitest V8 sur les routes login/refresh/reset/health/provisioning/send-credentials et les bibliothèques rate-limit/csrf-client/email-notify.

- **59/59 tests** dans ce run ;
- **80,07 % instructions** (442/552) ;
- **80,61 % lignes** (420/521) ;
- 79,59 % fonctions (39/49) ;
- 66,25 % branches (216/326).

Le seuil de 80 % est atteint pour instructions et lignes, pas pour branches/fonctions. Les branches non couvertes sont surtout les erreurs rares de rotation et des variantes de templates email ; elles restent documentées au lieu d'être présentées comme exhaustives.

## Limites et travail restant

- La base Supabase configurée est injoignable : aucune connexion réelle n'a été tentée pendant la correction. La remise en service exige la restauration/mise à jour de l'infrastructure selon `docs/runbooks/auth-database-outage.md`.
- `npm audit --omit=dev` laisse 3 alertes high dans `effect`, dépendance de la CLI Prisma. La seule correction automatique proposée rétrograde Prisma vers 6.12 et est refusée comme cassante ; aucune rétrogradation n'a été appliquée.
- Le lint Next 16 démarre correctement mais révèle 51 erreurs préexistantes dans des pages/scripts hors périmètre. Elles n'ont pas été masquées par une désactivation globale.
- Aucun test E2E réel de login n'est marqué comme réussi tant que `/api/health` ne renvoie pas 200 en production.
