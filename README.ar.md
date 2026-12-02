# NewLife.Cube.Svelte - واجهة SvelteKit 2 + Svelte 5 + Tailwind CSS 4 لـ NewLife.Cube

![Nuget](https://img.shields.io/nuget/v/newlife.cube.svelte?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.svelte?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Svelte?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [한국어](README.ko.md)
<!-- lang:end -->

**واجهة Svelte** لواجهة Web API للجيل الثالث من Cube (NewLife.Cube)، تُقدَّم كحزمة NuGet ومستودع مستقلين. مبنية على **SvelteKit 2 + Svelte 5 + Tailwind CSS 4**، وتعرض القوائم والنماذج المدفوعة بالبيانات الوصفية وتتبع مواصفة تصميم واجهات Cube.

## أبرز المزايا

- جاهز للاستخدام: أضف مرجع حزمة NuGet وشغّل `AddCube` + `UseCube` لتصبح لوحة الإدارة المدمجة متاحة؛ دون الحاجة إلى ملفات واجهة أمامية فعلية.
- مدفوع بالبيانات الوصفية: تُعرض القوائم والنماذج والبحث والتفاصيل من `meta` الخلفية؛ وإضافة كيان جديد لا تتطلب عملًا على الواجهة الأمامية.
- نواة npm مشتركة: تستخدم `@newlifex/cube` لواجهة API ومنطق الصفحات وربط الحقول والمصادقة؛ وتُشارك النواة بين جميع واجهات Cube.
- تبديل الواجهة: يكتشف Cube حزم الواجهات المرتبطة تلقائيًا؛ ويمكن التبديل عبر إعداد `SpaSkin`.

## بدء سريع

أضف مرجع `NewLife.Cube` و`NewLife.Cube.Svelte` ثم شغّل المضيف:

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

## التطوير المحلي

شغّل الخادم الخلفي التجريبي وخادم Vite:

```bash
# backend (SQLite, http://localhost:7125)
dotnet run --project CubeDemo/SvelteCubeDemo.csproj

# frontend (http://localhost:5186)
cd NewLife.Cube.Svelte/web
pnpm install
pnpm dev
```

### قناة الحدود المحلية

.NET: يستخدم `dotnet build 魔方Svelte.slnx -p:UseLocalNewLifeSource=true` مصدر `../NewLife.Cube` المجاور. npm: يبدّل `pnpm link:local` / `pnpm unlink:local` إلى `../NewLife.Cube/packages/cube` والعكس.

## البناء والاختبار

ابنِ أصول الواجهة الأمامية ونفّذ الفحوصات ثم حزم NuGet:

```bash
cd NewLife.Cube.Svelte/web
pnpm build
pnpm test:unit

dotnet build 魔方Svelte.slnx -c Release
dotnet pack NewLife.Cube.Svelte/NewLife.Cube.Svelte.csproj -c Release -o out
```

## النشر

يبني CI الواجهة الأمامية ويضمّن `wwwroot` في DLL ثم ينشر `NewLife.Cube.Svelte` إلى NuGet.

## المستودعات ذات الصلة

| المستودع | الوصف |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | نواة Cube وحزمة npm `@newlifex/cube` ومواصفة الواجهات. |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | واجهة React (React 19 + Ant Design). |
| [NewLife.Cube.Svelte](https://github.com/NewLifeX/NewLife.Cube.Svelte) | واجهة Svelte 5. |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | واجهة Soybean Admin. |

## License

MIT
