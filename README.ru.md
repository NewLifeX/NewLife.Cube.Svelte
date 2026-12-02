# NewLife.Cube.Svelte - тема SvelteKit 2 + Svelte 5 + Tailwind CSS 4 для NewLife.Cube

![Nuget](https://img.shields.io/nuget/v/newlife.cube.svelte?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.svelte?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Svelte?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Português](README.pt.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

**Тема Svelte** для фронтенда Web API третьего поколения Cube (NewLife.Cube), поставляется отдельным NuGet-пакетом и репозиторием. Построена на **SvelteKit 2 + Svelte 5 + Tailwind CSS 4**, отображает списки и формы на основе метаданных и соответствует спецификации дизайна тем Cube.

## Ключевые возможности

- Готово к работе: подключите NuGet-пакет, выполните `AddCube` + `UseCube`, и встроенная админ-панель доступна; физические файлы фронтенда не нужны.
- Управление метаданными: списки, формы, поиск и детали отрисовываются из `meta`; добавление сущности не требует работы над фронтендом.
- Общее npm-ядро: `@newlifex/cube` предоставляет API, логику страниц, сопоставление полей и аутентификацию; ядро используется всеми темами Cube.
- Переключение темы: Cube автоматически находит подключённые пакеты тем; переключение через настройку `SpaSkin`.

## Быстрый старт

Подключите `NewLife.Cube` и `NewLife.Cube.Svelte`, затем запустите хост:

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

## Локальная разработка

Запустите демо-бэкенд и dev-сервер Vite:

```bash
# backend (SQLite, http://localhost:7125)
dotnet run --project CubeDemo/SvelteCubeDemo.csproj

# frontend (http://localhost:5186)
cd NewLife.Cube.Svelte/web
pnpm install
pnpm dev
```

### Локальный канал разработки

.NET: `dotnet build 魔方Svelte.slnx -p:UseLocalNewLifeSource=true` использует соседние исходники `../NewLife.Cube`. npm: `pnpm link:local` / `pnpm unlink:local` переключает на `../NewLife.Cube/packages/cube` и обратно.

## Сборка и тесты

Соберите фронтенд, выполните проверки и упакуйте NuGet:

```bash
cd NewLife.Cube.Svelte/web
pnpm build
pnpm test:unit

dotnet build 魔方Svelte.slnx -c Release
dotnet pack NewLife.Cube.Svelte/NewLife.Cube.Svelte.csproj -c Release -o out
```

## Публикация

CI собирает фронтенд, встраивает `wwwroot` в DLL и публикует `NewLife.Cube.Svelte` в NuGet.

## Связанные репозитории

| Репозиторий | Описание |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | Ядро Cube, npm-пакет `@newlifex/cube` и спецификация тем. |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | Тема React (React 19 + Ant Design). |
| [NewLife.Cube.Svelte](https://github.com/NewLifeX/NewLife.Cube.Svelte) | Тема Svelte 5. |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Тема Soybean Admin. |

## License

MIT
