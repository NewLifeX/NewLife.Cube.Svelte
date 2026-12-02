# NewLife.Cube.Svelte - 魔方 SvelteKit 2 + Svelte 5 + Tailwind CSS 4 面板

![Nuget](https://img.shields.io/nuget/v/newlife.cube.svelte?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.svelte?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Svelte?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [简体中文](README.zh-CN.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

魔方（NewLife.Cube）第三代 WebAPI 前端的 **Svelte 面板**，獨立 NuGet 套件 + 獨立儲存庫。基於 **SvelteKit 2 + Svelte 5 + Tailwind CSS 4**，由後端欄位中繼資料驅動清單與表單，符合魔方面板設計規範。

## 亮點

- 開箱即用：引用 NuGet 套件，`AddCube` + `UseCube` 後即可獲得完整管理後台，建置產物內嵌 DLL，無實體檔案依賴。
- 欄位中繼資料驅動：清單、表單、搜尋與詳情全部由後端 `meta` 動態渲染，新增實體無需前端開發。
- 共用 npm 核心：基於 `@newlifex/cube` 的 API、頁面邏輯、欄位對應與認證，多面板共用框架無關核心。
- 多面板切換：魔方自動探索已引用的面板套件，透過 `SpaSkin` 設定切換。

## 快速開始

引用 `NewLife.Cube` 與 `NewLife.Cube.Svelte`，啟動宿主即可：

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

## 本機開發

同時啟動示範後端與 Vite 開發伺服器：

```bash
# backend (SQLite, http://localhost:7125)
dotnet run --project CubeDemo/SvelteCubeDemo.csproj

# frontend (http://localhost:5186)
cd NewLife.Cube.Svelte/web
pnpm install
pnpm dev
```

### 本機邊界通道

.NET：`dotnet build 魔方Svelte.slnx -p:UseLocalNewLifeSource=true` 切到同層 `../NewLife.Cube` 原始碼。npm：`pnpm link:local` / `pnpm unlink:local` 在 `../NewLife.Cube/packages/cube` 與發佈版之間切換。

## 建置與測試

建置前端、執行檢查並封裝 NuGet：

```bash
cd NewLife.Cube.Svelte/web
pnpm build
pnpm test:unit

dotnet build 魔方Svelte.slnx -c Release
dotnet pack NewLife.Cube.Svelte/NewLife.Cube.Svelte.csproj -c Release -o out
```

## 發佈

CI 先建置前端並把 `wwwroot` 內嵌 DLL，再封裝發佈 `NewLife.Cube.Svelte` 到 NuGet。

## 相關儲存庫

| 儲存庫 | 說明 |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | 魔方核心、共用 npm 套件 `@newlifex/cube` 與面板設計規範。 |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | React 面板（React 19 + Ant Design）。 |
| [NewLife.Cube.Svelte](https://github.com/NewLifeX/NewLife.Cube.Svelte) | Svelte 5 面板。 |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Soybean Admin 面板。 |

## License

MIT
