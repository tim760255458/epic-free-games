# Epic 每周免费游戏

纯静态站点，显示 Epic 游戏商城当前可领的免费游戏、剩余时间和下周预告。
无框架、无构建工具、无第三方依赖，产物就是仓库里的文件本身，可直接丢到
GitHub Pages / Cloudflare Pages。

数据源（无需 key）：

```
https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=zh-CN&country=CN&allowCountries=CN
```

## 目录结构

```
epic-free-games/
├── index.html                  # 页面
├── assets/
│   ├── style.css               # 样式（深色、移动端优先）
│   ├── app.js                  # 渲染 + 倒计时
│   └── games.js                # 由 build 生成，内联的数据（勿手改）
├── data/
│   ├── games.json              # 抓取结果（数据源）
│   ├── widget.json             # 小组件专用精简数据，由 build 生成（勿手改）
│   └── translation-cache.json  # 简介翻译缓存（自动生成）
├── scripts/
│   ├── fetch-games.mjs         # 抓取 API → data/games.json
│   ├── translate.mjs           # 简介英文 → 中文（带缓存）
│   ├── build.mjs               # games.json → assets/games.js + data/widget.json
│   ├── make-post.mjs           # games.json → 群推送文案 / 卡片 JSON
│   └── daily.sh                # 本机 cron 用：抓取+构建+commit+push
├── widgets/
│   ├── scriptable/epic-free-games.js  # iOS Scriptable 小组件脚本
│   └── kwgt/README.md                 # 安卓 KWGT 小组件搭建指南 + 公式清单
├── .github/workflows/update.yml # 每天定时抓取 + commit
├── .nojekyll                   # GitHub Pages 用，跳过 Jekyll
└── package.json
```

## 本地跑

需要 Node 18+（用到内置 `fetch`）。

```bash
cd epic-free-games
npm run update     # 抓数据 + 生成内联数据
npm run dev        # 再起一个本地服务器：http://127.0.0.1:8899
```

不想装 npm 也行，直接：

```bash
node scripts/fetch-games.mjs
node scripts/build.mjs
python3 -m http.server 8899
```

> 直接双击 `index.html` 用 `file://` 打开也能看——因为数据是内联在
> `assets/games.js` 里的，不依赖 fetch。

### 常用命令

| 命令 | 作用 |
| --- | --- |
| `node scripts/fetch-games.mjs` | 只抓数据，写 `data/games.json` |
| `node scripts/build.mjs` | 把 json 内联进 `assets/games.js`，并生成 `data/widget.json` |
| `node scripts/build.mjs --check` | 检查 json 是否合法、内联与 widget.json 是否过期（CI 用） |
| `node scripts/make-post.mjs` | 打印群推送文案 |
| `node scripts/make-post.mjs --json` | 输出卡片 JSON，给机器人用 |
| `node scripts/fetch-games.mjs --include-f2p` | 把原价 0 的永久免费网游也算进来（默认排除） |
| `./scripts/daily.sh` | 抓取+构建+有变化就 commit & push（本机 cron 用） |

## 抓取逻辑说明

几个 API 上容易踩的点，脚本里已经处理了：

- **免费判定**：`promotions.promotionalOffers[0].promotionalOffers[0].discountSetting.discountPercentage === 0`
  才是「当前免费」。注意这是**两层**数组，只看一层会漏。
- **下周预告**：`promotions.upcomingPromotionalOffers`，同样两层，折扣为 0 才是「下周免费」。
  里面也会混着普通打折（比如 -55%），那些会被过滤掉。
- **商店链接**：`productSlug` 现在基本都是 `null`，真实 slug 在
  `offerMappings[].pageSlug` / `catalogNs.mappings[].pageSlug` 里。脚本按这个优先级取，
  最后拼成 `https://store.epicgames.com/zh-CN/p/<slug>`。
- **封面**：优先 `OfferImageWide`（16:9，适合大卡片），其次 `OfferImageTall` / `Thumbnail`。
- **价格**：`price.totalPrice.originalPrice` 单位是分，同时保留 API 给的
  `fmtPrice.originalPrice`（形如 `¥47.00`）做展示。
- **原价为 0**：这类通常是永久免费网游（如某些 F2P），不是限时领取，默认排除。
- **空数据保护**：如果这次一个免费游戏都没解析出来，脚本会**保留旧文件不覆盖**并返回
  非 0 退出码，避免定时任务把线上页面刷成空白。

`data/games.json` 结构：

```json
{
  "updatedAt": "2026-11-29T15:50:06.266Z",
  "updatedAtLocal": "2026-11-29 23:50",
  "timezone": "Asia/Shanghai",
  "current": [ { "title": "...", "originalPriceText": "¥47.00", "cover": "...", "storeUrl": "...", "startDate": "...", "endDate": "..." } ],
  "upcoming": [ { "...": "同 current，时间字段为预告的起止" } ]
}
```

## 部署

### 方案 A：GitHub Pages

```bash
cd epic-free-games
git init && git add . && git commit -m "init"
git branch -M main
git remote add origin git@github.com:<你>/epic-free-games.git
git push -u origin main
```

然后仓库 **Settings → Pages**：

- Source 选 **Deploy from a branch**
- Branch 选 `main`，目录选 **`/ (root)`**
- 保存，等一分钟，地址是 `https://<你>.github.io/epic-free-games/`

根目录的 `.nojekyll` 已经放好了，避免 GitHub 的 Jekyll 处理干扰静态资源。

> 如果用**自定义域名**或者部署在用户主页仓库（`<你>.github.io`）根目录，页面路径会变，
> 但站内全是相对路径，不需要改代码。

### 方案 B：Cloudflare Pages

1. Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**
2. 选这个仓库
3. 构建配置：
   - Framework preset: **None**
   - Build command: 留空（或填 `node scripts/build.mjs`，如果你想让 CF 每次构建时刷新）
   - Build output directory: **`/`**
4. Deploy。之后每次 push 自动发布，也会给一个 `*.pages.dev` 域名。

也可以纯手动拖拽：把整个目录（含 `data/`、`assets/`）直接拖进 Cloudflare Pages 的
Direct Upload，一样能跑。

## 定时更新

### 用 GitHub Actions（推荐，仓库里已配好）

`.github/workflows/update.yml` 每天 UTC 02:10（北京时间 10:10）跑一次：
抓数据 → 构建 → 有变化就 commit & push。Pages 会随之重新部署。

- 想改时间就改 `cron`（注意是 **UTC**）。北京时间减 8 小时。
- 想手动触发：仓库 **Actions → 更新免费游戏数据 → Run workflow**。
- 如果 push 被拒，检查 **Settings → Actions → General → Workflow permissions**
  是否选了 *Read and write permissions*。

### 用本机 cron

不想用 Actions，就在自己的机器/服务器上跑。仓库里带了 `scripts/daily.sh`，
它做了这些事：抓数据 → 构建 → 有变化才 commit → 推送到远端（没配远端就跳过）。

```bash
chmod +x scripts/daily.sh
./scripts/daily.sh          # 先手动跑一遍确认没问题
```

然后 `crontab -e`，加两行（每天北京时间 10:10 和 22:10；Epic 偶尔会临时加送）：

```cron
10 10,22 * * * /绝对路径/epic-free-games/scripts/daily.sh >> /tmp/epic-free-games.log 2>&1
```

几个坑：

- **用绝对路径**。cron 的工作目录是 `$HOME`，PATH 也很短；脚本里已经对
  `node` 做了兜底查找，但目录路径得自己写对。
- **macOS 要授权**。cron 首次访问桌面/文档目录会被系统拦，建议把项目放在
  家目录下并给 `cron` 完全磁盘访问权限（系统设置 → 隐私与安全性）。
- **推送凭证**。cron 里没有你的 shell 环境，用 SSH key 推送最省事；
  用 HTTPS 的话先把 token 存进 `~/.netrc` 或 `git config credential.helper store`。
- 只想本地更新、不推远端：`./scripts/daily.sh --no-push`。
- 日志在 `/tmp/epic-free-games.log`，出问题先看这个。

## 群推送文案

```bash
# 纯文本，直接粘到 QQ 群
node scripts/make-post.mjs --site https://你的站点地址

# 卡片 JSON，给机器人拼图文消息
node scripts/make-post.mjs --json --site https://你的站点地址 --out card.json
```

纯文本长这样：

```
🎮 Epic 本周免费游戏

《Bread and Fred》 原价 ¥47.00
⏰ 12月4日 00:00 截止（还剩 4 天）
👉 https://store.epicgames.com/zh-CN/p/bread-and-fred-1db362

——— 下周预告 ———
· 《Strange Antiquities》（原价 ¥56.00） 12月4日 开始

领了永久入库，别忘了点一下。
全部汇总：https://你的站点地址/
```

`--json` 输出结构：

```json
{
  "type": "epic-free-games",
  "title": "Epic 本周免费游戏",
  "siteUrl": "https://.../",
  "summary": "本周可领 1 款：Bread and Fred",
  "text": "（同纯文本）",
  "current": [{ "title": "...", "originalPrice": "¥47.00", "cover": "...", "storeUrl": "...", "endDate": "...", "endDay": "12月4日", "remain": "还剩 4 天" }],
  "upcoming": [{ "title": "...", "originalPrice": "¥56.00", "cover": "...", "storeUrl": "...", "startDay": "12月4日" }]
}
```

接机器人时大概是这样（以常见的 OneBot / go-cqhttp HTTP 接口为例，示意）：

```bash
# 纯文本发群
TEXT=$(node scripts/make-post.mjs --site https://你的站点地址)
curl -s -X POST 'http://127.0.0.1:5700/send_group_msg' \
  -H 'Content-Type: application/json' \
  -d "$(jq -n --arg g 123456789 --arg t "$TEXT" '{group_id:($g|tonumber), message:[{type:"text",data:{text:$t}}]}')"
```

卡片里的 `cover` / `storeUrl` 可以直接喂给图文消息（`type:"image"` 或 `news` 模板）。

## 手机小组件

站点另外产出一份小组件专用数据 `data/widget.json`（约 700 B，构建时跟
`assets/games.js` 一起生成，`npm run update` 会一并更新）：

```
https://tim760255458.github.io/epic-free-games/data/widget.json
```

字段只有画界面要用的那些：`updatedAt` / `updatedAtLocal` / `siteUrl`、
`current[]`（`title`、`cover`、`storeUrl`、`originalPriceText`、`endDateText`、
`endDate`、`remainDays`、`remainText`）、`upcoming[]`（`title`、`cover`、`startDateText`）。
超过 2 KB 会自动裁掉多余的下周条目。GitHub Pages 默认带
`access-control-allow-origin: *`，跨域直接拉没问题。

### iOS（Scriptable）

脚本在 [`widgets/scriptable/epic-free-games.js`](widgets/scriptable/epic-free-games.js)，
纯 Scriptable API，无第三方依赖。

装法：App Store 装 Scriptable → 新建脚本把文件内容粘进去保存 → 桌面长按加
Scriptable 小组件（小 / 中 / 大都行）→ 长按组件「编辑小组件」，Script 选这个脚本。

- **小尺寸**：本周第一个游戏的封面缩略图 + 标题 + 剩余天数
- **中尺寸**：封面 + 标题 + 原价 + 截止时间
- **大尺寸**：本周全部游戏 + 一行下周预告
- 配色跟网页一致（`#0b0b10` 底、`#7c5cff` 紫、`#6ee7a8` 绿），点组件打开商店页，点空白处进站点。
- 网络失败不白屏：读本地缓存，并标一行「数据获取失败 · 显示 <上次更新时间>」。
- **限制**：刷新频率完全由 iOS 系统调度（通常 15~60 分钟一次），脚本里写
  `refreshAfterDate` 只是建议值，写更短也不会更快。要立刻刷新就打开 Scriptable 跑一次脚本。

### 安卓（KWGT）

`widgets/kwgt/README.md` 里是公式清单 + 逐步操作。KWGT 的 `.kwgt` 预设是打包格式，
没法手写生成，所以给的是「照抄公式自己搭」的路子，十分钟能搭完。

- 拉数据：`$wg(".../data/widget.json", json, .current[0].title)$`，
  更稳的是用 Flows 每小时 WebGet 一次落到全局变量，公式读 `gv(epicjson)`。
- 封面图（位图公式）：`$wg(gv(epicjson), json, .current[0].cover)$`
- 剩余天数：`$wg(gv(epicjson), json, .current[0].remainDays)$`
- 点击跳转：图层 Touch → Open link，URL 填 `.current[0].storeUrl` 那条公式。
- **限制**：安卓小组件不知道自己在不在屏幕上，KWGT 默认不会秒级刷新（设置里能改
  Fast，但更耗电）；`wg()` 的远程内容由 Kustom 自己缓存，多久失效不可调，所以推荐
  用 Flows + cron 控制抓取节奏；装了省电管家类应用要把 KWGT 和启动器加白名单，
  否则组件会卡住不动。细节都写在 `widgets/kwgt/README.md` 的「已知限制」里。

## 小细节

- 所有时间在前端按 **北京时间（UTC+8）** 格式化，不依赖访客本地时区。
- 倒计时每秒刷新；剩余不足 24 小时变橙色；过期显示「等待下周更新」。
- 页面挂很久时，会在最近的截止时间过后自动 reload 一次。
- 图挂了会自动降级到备选图（wide → tall → thumb），全挂就隐藏图片，不留破图。
- 尊重 `prefers-reduced-motion`，关掉动画。
- **分享按钮**：每张卡片都有，点一下把「标题 / 原价 / 中文简介 / 截止时间 / 商店链接 / 站点链接」复制到剪贴板，直接粘到群里。窄屏（<400px）自动收成图标，避免和「去领取」挤。复制失败时退化成系统分享面板。
- **分享里的站点链接**：正式部署后用 `index.html` 里 `<link rel="canonical">` 的地址；本地或局域网调试（localhost / 192.168.x.x / 10.x）自动改用当前地址，方便你在手机上测。
- **简介中文化**：Epic 接口只给英文简介，抓取时会调 MyMemory 免费接口翻译并缓存到 `data/translation-cache.json`。翻译失败就保留英文，不影响站点生成；缓存命中不发请求，省配额。

## 免责声明

数据来自 Epic 官方公开接口，仅做信息汇总。最终以
[Epic 游戏商城](https://store.epicgames.com/zh-CN/free-games) 页面为准。
