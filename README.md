# SCOUTDOCS CI
Site temporaire privé de centralisation des reçus PDF des Scouts de Côte d’Ivoire. L’interface utilise HTML/CSS/JavaScript natifs; les fonctions serveur Vercel stockent les documents exclusivement dans un bucket Supabase Storage privé.

> Le dossier `scoutdocs-ci` était déjà occupé par un projet Next.js. Pour ne rien écraser, ce projet indépendant se trouve dans `scoutdocs-ci-standalone`.

## Démarrage local
Node.js 20+, npm et Git requis. Dans PowerShell, depuis le dossier du projet :

```powershell
npm install
Copy-Item .env.example .env.local
# Renseigner .env.local avec les paramètres de votre projet Supabase.
npm run dev
```

Ouvrir `http://localhost:3000`. Le serveur Vercel local sert les pages et les fonctions API. Elles nécessitent des paramètres réels Supabase; les identifiants ne sont pas fournis ici. Vérifications :

```powershell
npm run check
npm run lint
```

## Configuration Supabase (à faire par le propriétaire)
1. Créer un projet Supabase, activer MFA sur le compte et choisir une région appropriée.
2. Dans Storage, créer le bucket `scoutdocs-receipts` avec **Public bucket désactivé**, limite 20 Mo et type MIME `application/pdf`.
3. N’ajouter aucune règle publique. L’application utilise la clé de service côté serveur uniquement; les URLs de lecture sont signées pour cinq minutes.
4. Dans **Project Settings → API**, récupérer l’URL, la clé publique/anon et la clé secrète `service_role`.

Aucune base SQL n’est créée. Le site conserve le PDF dans Storage avec un nom d’objet aléatoire, le nom original en métadonnée et une date d’ajout. Les dates sont renvoyées par l’API de liste Storage.

## Variables secrètes
Copier `.env.example` vers `.env.local` en local. Dans Vercel, les ajouter sous **Project → Settings → Environment Variables**. Variables requises : `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_BUCKET_NAME=scoutdocs-receipts`, `ADMIN_ACCESS_CODE` (secret long), `VIEW_LINK_TOKEN` (au moins 64 caractères hexadécimaux).

Générer 32 octets aléatoires dans PowerShell (ne pas committer la valeur) :

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
[BitConverter]::ToString($bytes).Replace('-', '').ToLower()
$rng.Dispose()
```

Le `.env.local` est ignoré par Git. Ne jamais exposer la clé `service_role`, le code admin ou le jeton du Commissaire dans les pages/scripts publics.

## Utilisation
- `/` : page d’accueil.
- `/admin.html` : code admin, dépôt multiple/glisser-déposer, progression, liste, ouverture/téléchargement et suppression confirmée.
- `/consultation.html#JETON` : liste lecture seule. Le jeton est placé dans le fragment, puis transmis à l’API dans `X-Viewer-Token` et n’est pas inclus dans la requête HTTP.

Le lien complet du Commissaire est présenté dans l’admin. Les nouveaux reçus apparaissent après actualisation. Remplacer `VIEW_LINK_TOKEN` révoque le lien précédent.

## Sécurité et limites
- Connexion admin vérifiée côté serveur; les opérations upload/delete contrôlent le code. Les tentatives de connexion sont limitées à huit par fenêtre de quinze minutes **par instance** de fonctions (limitation non partagée entre instances Vercel).
- Le serveur vérifie le type, la signature PDF, la limite 20 Mo et l’empreinte SHA-256 avant stockage. Il reçoit temporairement le PDF en mémoire, sans l’écrire sur disque.
- Supabase Storage doit rester privé. Une URL signée peut être utilisée par quiconque la possède jusqu’à son expiration; ne transmettre ni journaliser de telles URLs.
- Les pages admin/consultation et réponses API ont des en-têtes de non-cache et de non-indexation. Le fragment privé ne doit pas être consigné par des outils tiers.
- Vérifier en environnement de test qu’une URL non signée échoue, qu’une signée expire et que les accès admin/viewer ont les bons droits. Aucune validation de bout en bout avec Supabase n’est possible sans projet et identifiants réels.

## Publication (aucun compte connecté)
1. Relire le code, exécuter `npm run check` et `npm run lint`, puis vérifier `.gitignore`.
2. Créer un dépôt GitHub **privé** et n’y pousser que le code. Ne jamais y stocker de PDF, `.env.local` ou clés.
3. Importer le dépôt privé dans Vercel et ajouter les variables uniquement dans les paramètres Vercel.
4. Ne déployer qu’après validation de la confidentialité du bucket et essais avec des PDF de test. Le propriétaire doit créer les comptes et fournir les secrets; aucun compte externe n’a été créé/connecté par ce travail.

## Tests avant l’opération
Tester la page sur ordinateur/téléphone, code valide/invalide, upload simple/multiple, refus des formats non PDF et fichiers >20 Mo, liste/actualisation, aperçu, téléchargement, suppression admin, refus suppression viewer et accès aux URL non signées/expirées. Les opérations dépendant d’un vrai projet Supabase/Vercel restent à réaliser par le propriétaire.

## Sauvegarde et fermeture
1. Télécharger tous les reçus, compter les fichiers, vérifier leur ouverture et conserver la copie dans un emplacement chiffré autorisé.
2. **Après validation explicite du propriétaire**, vider et vérifier le bucket Supabase.
3. Après validation, supprimer le projet Supabase, puis le projet Vercel, et enfin le dépôt GitHub privé.
4. Révoquer les secrets et supprimer les copies locales selon les règles de l’organisation.

Aucune suppression externe n’est automatisée.
