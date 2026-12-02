# NewLife.Cube.Svelte - tema SvelteKit 2 + Svelte 5 + Tailwind CSS 4 para NewLife.Cube

![Nuget](https://img.shields.io/nuget/v/newlife.cube.svelte?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.svelte?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Svelte?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Русский](README.ru.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

O **tema Svelte** para a interface Web API de terceira geração do Cube (NewLife.Cube), distribuído como pacote NuGet e repositório independentes. Baseado em **SvelteKit 2 + Svelte 5 + Tailwind CSS 4**, renderiza listas e formulários orientados por metadados e segue a especificação de design de temas do Cube.

## Destaques

- Pronto para usar: referencie o pacote NuGet, execute `AddCube` + `UseCube` e o console administrativo integrado fica disponível; não são necessários arquivos front-end físicos.
- Orientado por metadados: listas, formulários, pesquisa e detalhes são renderizados a partir de `meta`; adicionar uma entidade não exige trabalho front-end.
- Núcleo npm compartilhado: usa `@newlifex/cube` para API, lógica de páginas, mapeamento de campos e autenticação; o núcleo é compartilhado por todos os temas do Cube.
- Troca de tema: o Cube descobre automaticamente os pacotes de tema referenciados; alterne pela configuração `SpaSkin`.

## Início rápido

Referencie `NewLife.Cube` e `NewLife.Cube.Svelte` e inicie o host:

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

## Desenvolvimento local

Inicie o backend de demonstração e o servidor Vite:

```bash
# backend (SQLite, http://localhost:7125)
dotnet run --project CubeDemo/SvelteCubeDemo.csproj

# frontend (http://localhost:5186)
cd NewLife.Cube.Svelte/web
pnpm install
pnpm dev
```

### Canal de fronteira local

.NET: `dotnet build 魔方Svelte.slnx -p:UseLocalNewLifeSource=true` usa o código-fonte irmão `../NewLife.Cube`. npm: `pnpm link:local` / `pnpm unlink:local` alterna para `../NewLife.Cube/packages/cube` e vice-versa.

## Build e testes

Compile os ativos web, execute as verificações e empacote o NuGet:

```bash
cd NewLife.Cube.Svelte/web
pnpm build
pnpm test:unit

dotnet build 魔方Svelte.slnx -c Release
dotnet pack NewLife.Cube.Svelte/NewLife.Cube.Svelte.csproj -c Release -o out
```

## Publicação

O CI compila o front-end, incorpora `wwwroot` na DLL e publica `NewLife.Cube.Svelte` no NuGet.

## Repositórios relacionados

| Repositório | Descrição |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | Núcleo do Cube, pacote npm `@newlifex/cube` e especificação de temas. |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | Tema React (React 19 + Ant Design). |
| [NewLife.Cube.Svelte](https://github.com/NewLifeX/NewLife.Cube.Svelte) | Tema Svelte 5. |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Tema Soybean Admin. |

## License

MIT
