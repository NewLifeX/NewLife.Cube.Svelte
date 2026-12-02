# NewLife.Cube.Svelte - thème SvelteKit 2 + Svelte 5 + Tailwind CSS 4 pour NewLife.Cube

![Nuget](https://img.shields.io/nuget/v/newlife.cube.svelte?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.svelte?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Svelte?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

Le **thème Svelte** pour l'interface Web API de troisième génération de Cube (NewLife.Cube), distribué comme package NuGet et dépôt indépendants. Basé sur **SvelteKit 2 + Svelte 5 + Tailwind CSS 4**, il rend des listes et formulaires pilotés par les métadonnées et respecte la spécification de conception des thèmes Cube.

## Points forts

- Prêt à l'emploi : référencez le package NuGet, exécutez `AddCube` + `UseCube` et la console d'administration intégrée est disponible ; aucun fichier front-end physique n'est nécessaire.
- Piloté par les métadonnées : listes, formulaires, recherche et détails sont rendus depuis `meta` ; ajouter une entité ne demande aucun travail front-end.
- Cœur npm partagé : utilise `@newlifex/cube` pour l'API, la logique de page, le mapping des champs et l'authentification ; le cœur est partagé par tous les thèmes Cube.
- Changement de thème : Cube détecte automatiquement les packages de thème référencés ; basculez via le réglage `SpaSkin`.

## Démarrage rapide

Référencez `NewLife.Cube` et `NewLife.Cube.Svelte`, puis démarrez l'hôte :

```bash
dotnet add package NewLife.Cube
dotnet add package NewLife.Cube.Svelte
```

```csharp
services.AddCube();

var app = builder.Build();
app.UseCube(app.Environment);
app.MapControllers();
app.Run();
```

## Développement local

Démarrez le backend de démonstration et le serveur Vite :

```bash
# backend (SQLite, http://localhost:7125)
dotnet run --project CubeDemo/SvelteCubeDemo.csproj

# frontend (http://localhost:5186)
cd NewLife.Cube.Svelte/web
pnpm install
pnpm dev
```

### Canal de frontière local

.NET : `dotnet build 魔方Svelte.slnx -p:UseLocalNewLifeSource=true` utilise les sources voisines `../NewLife.Cube`. npm : `pnpm link:local` / `pnpm unlink:local` bascule vers `../NewLife.Cube/packages/cube` et inversement.

## Build et tests

Construisez le front-end, exécutez les vérifications et packez le NuGet :

```bash
cd NewLife.Cube.Svelte/web
pnpm build
pnpm test:unit

dotnet build 魔方Svelte.slnx -c Release
dotnet pack NewLife.Cube.Svelte/NewLife.Cube.Svelte.csproj -c Release -o out
```

## Publication

La CI construit le front-end, intègre `wwwroot` dans la DLL, puis publie `NewLife.Cube.Svelte` sur NuGet.

## Dépôts associés

| Dépôt | Description |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | Cœur de Cube, package npm `@newlifex/cube` et spécification des thèmes. |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | Thème React (React 19 + Ant Design). |
| [NewLife.Cube.Svelte](https://github.com/NewLifeX/NewLife.Cube.Svelte) | Thème Svelte 5. |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Thème Soybean Admin. |

## License

MIT
