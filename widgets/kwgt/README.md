# 安卓桌面小组件（KWGT）搭建指南

KWGT 的预设文件 `.kwgt` 是打包过的二进制/压缩格式，手写不现实，所以这里给的是
**公式清单 + 逐步操作**：你照着在自己的 KWGT 编辑器里搭一遍，十分钟能完事，
搭好后可以直接导出成 `.kwgt` 存着或分享。

数据源跟网页、iOS 小组件是同一份：

```
https://tim760255458.github.io/epic-free-games/data/widget.json
```

内容长这样（约 700 字节，字段都做过精简）：

```json
{
  "updatedAt": "2026-11-29T16:14:50.895Z",
  "updatedAtLocal": "2026-11-30 00:14",
  "siteUrl": "https://tim760255458.github.io/epic-free-games/",
  "current": [
    {
      "title": "Bread and Fred",
      "cover": "https://cdn1.epicgames.com/.../bread-and-fred-pr4o2.jpg",
      "storeUrl": "https://store.epicgames.com/zh-CN/p/bread-and-fred-1db362",
      "originalPriceText": "¥47.00",
      "endDateText": "12月4日 00:00",
      "endDate": "2026-12-03T16:00:00.000Z",
      "remainDays": 2,
      "remainText": "还剩 2 天"
    }
  ],
  "upcoming": [
    { "title": "Strange Antiquities", "cover": "https://...", "startDateText": "12月4日 00:00" }
  ]
}
```

`current` 数组长度不固定（通常 1~3 个），`upcoming` 一般 1 个。
下面的公式都按下标取第 0 个，多游戏的话把 `[0]` 改成 `[1]`、`[2]` 复制一份图层即可。

---

## 一、怎么把 JSON 拉下来

KWGT 里 `wg()` 函数就是「web get」，签名是：

```
wg(url, filter, params...)
```

`json` 这个 filter 用 **JSONPath** 取字段，官方示例 `$wg(jsonip.com, json, .ip)$`。
所以最省事的写法是直接把 URL 塞进 `wg()`：

```
$wg("https://tim760255458.github.io/epic-free-games/data/widget.json", json, .current[0].title)$
```

> ⚠️ 首次用 `wg()` 拉数据时，Kustom 需要联网权限（装应用时已给）。
> 表达式第一次求值会真的去下载，之后走 Kustom 自己的缓存，不是每次重绘都发请求。

### 更稳的做法：用 Flows 先落地成文件（推荐）

在复杂预设里，每次重绘都让 `wg()` 解析一遍远程 JSON 会比较慢，也更容易因为
一次网络抖动把整块内容变空。官方推荐的做法是「Flow 下载 → 存成全局 → 公式读本地文件」：

1. 在预设根容器 → **Globals** 里新建一个 Text 全局变量，命名 `epicjson`，值先留空。
2. 到 **Flows** 标签新建一个 Flow，名字随意。
3. 加触发器：
   - `On load`（预设加载时跑一次）
   - `Cron`，表达式 `0 */1 * * *`（每小时整点跑一次，想更勤就 `0 */30 * * * *` 之类）
4. 加动作 **WebGet**，URI 填上面那个 `widget.json` 地址。
5. 再加一个动作 **Set Global**，把上一步的结果（本地 JSON 文件路径）写进 `epicjson`。
6. 保存 Flow。

之后所有公式里的 URL 参数都换成 `gv(epicjson)`，例如：

```
$wg(gv(epicjson), json, .current[0].title)$
```

好处：数据落在本地文件里，断网也还能显示上一次抓到的内容；
下载频率由你的 cron 控制，不再跟重绘频率绑在一起。

> 如果 `gv(epicjson)` 是空的（Flow 还没跑过），公式会返回空字符串 —— 所以
> 记得先手动触发一次 Flow，或者把触发器加上 `On load`。

---

## 二、公式清单（可直接抄）

下面每条都写在对应图层的「文字 / 位图 / 触摸」属性里，`$...$` 是 KWGT 的公式包裹符。

### 1. 标题

```
$wg(gv(epicjson), json, .current[0].title)$
```

### 2. 原价

```
$wg(gv(epicjson), json, .current[0].originalPriceText)$
```

只想在有钱的时候才显示（`if()` 的第一段为空或 0 就算假，所以原价为空时会走 else 返回空）：

```
$if(wg(gv(epicjson), json, .current[0].originalPriceText), "原价 " + wg(gv(epicjson), json, .current[0].originalPriceText), "")$
```

### 3. 封面图（位图公式）

封面图层 → **Bitmap** 属性右边的小图标切到公式，填：

```
$wg(gv(epicjson), json, .current[0].cover)$
```

它返回的是一个图片 URL，KWGT 会自己下载并缓存。图片加载有延迟，建议把
图层的「填充模式」设成 **Crop / 居中裁剪**，圆角在「Shape / Corner」里给 8~12。

### 4. 剩余天数

JSON 里已经算好了 `remainDays`（整数，已结束为 0），直接取最准：

```
$wg(gv(epicjson), json, .current[0].remainDays)$
```

拼成一句话：

```
"还剩 " + wg(gv(epicjson), json, .current[0].remainDays) + " 天"
```

想要「今天截止」这种边界文案（注意 `remainDays` 为 0 时 `if()` 会判成假，所以这里要显式比较）：

```
$if(wg(gv(epicjson), json, .current[0].remainDays) > 0, "还剩 " + wg(gv(epicjson), json, .current[0].remainDays) + " 天", "今天截止")$
```

也可以直接用现成的文案字段：

```
$wg(gv(epicjson), json, .current[0].remainText)$
```

> 说明：`remainDays` 是构建时按 UTC 算的，页面每天更新一次，所以它跟页面上的
> 「还剩 X 天」永远一致；如果你想让组件自己按秒算（不依赖每日构建），可以用
> `$tf(dp(wg(gv(epicjson), json, .current[0].endDate), auto), d)$`，
> `dp(..., auto)` 把 ISO 时间串解析成日期，`tf(..., d)` 取天数。这条我没在
> 真机上逐版本验证过格式字母，建议先用公式编辑器试一下再上桌面。

### 5. 截止时间

```
$wg(gv(epicjson), json, .current[0].endDateText)$
```

拼一句：

```
"截止 " + wg(gv(epicjson), json, .current[0].endDateText)$
```

### 6. 下周预告（一行）

```
"下周 " + wg(gv(epicjson), json, .upcoming[0].startDateText) + " " + wg(gv(epicjson), json, .upcoming[0].title)$
```

### 7. 数据更新时间（角落小字）

```
"更新 " + wg(gv(epicjson), json, .updatedAtLocal)$
```

### 8. 点击打开商店页 / 站点

图层 → **Touch** 标签 → 添加动作：

- 类型选 **Open link**（有的版本叫「打开链接 / URL」），URL 填公式：

  ```
  $wg(gv(epicjson), json, .current[0].storeUrl)$
  ```

- 想点整块进站点，就填 `$wg(gv(epicjson), json, .siteUrl)$`。

如果你的版本没有 Open link 这一项，两个替代方案：
1. 用 Flow：Touch 动作选 **Trigger flow**，Flow 里放一个打开链接的动作；
2. 或者干脆让整个组件点开浏览器主页 —— 但这样就不精准了，不推荐。

---

## 三、配色（跟网页一致）

| 用途 | 色值 |
| --- | --- |
| 背景 | `#0b0b10`（卡片可以 `#12121b`） |
| 主色（紫，标题/强调） | `#7c5cff` |
| 免费绿（价格/天数） | `#6ee7a8` |
| 正文白 | `#f2f3f7` |
| 次要文字 | `#a9adbd` |
| 弱化文字 | `#6f7488` |

字体建议用系统默认（思源黑 / 苹方都行），标题 13~15sp 加粗，说明文字 9~10sp。

---

## 四、逐步操作（从零搭一个 4×2 的组件）

1. **装 KWGT**：Play 商店搜「KWGT Kustom Widget Maker」装上，装完先打开一次，
   允许通知和存储权限，否则组件不会自动刷新。
2. **建预设**：桌面长按空白 → 小组件 → 找到 KWGT → 拖一个 4×2 到桌面 →
   点它 → 进入编辑器 → 右上角 `+` → 新建预设，命名「Epic 免费游戏」。
3. **建全局**：在根容器 → Globals → `+` → 类型 Text，命名 `epicjson`。
4. **建 Flow**（照第一节第 2~6 步做）：WebGet + Set Global，触发器 `On load` + 每小时 cron。
5. **搭背景**：`+` → Shape → 矩形，铺满，填充 `#0b0b10`，圆角 20，加一点点内边距。
6. **搭封面**：`+` → Image，放在左边 56×68 的位置，Bitmap 切公式填第 3 条的公式，
   填充模式 Crop，圆角 10。
7. **搭文字**：`+` → Text，复制三份：
   - 标题（13sp，粗，`#f2f3f7`）→ 第 1 条公式
   - 价格行（10sp，`#6ee7a8`）→ 第 2 条公式
   - 截止 / 天数（9sp，`#a9adbd`）→ 第 4、5 条公式
8. **搭触摸**：选中封面或整块 Shape → Touch → 添加 Open link，填第 8 条公式。
9. **存盘**：右上角保存 → 回到桌面看效果。想留档就 `Export preset` 导出 `.kwgt`。

多游戏的话，把第 6~8 步的图层复制一份，所有 `[0]` 换成 `[1]`，往下平移即可。
（`current` 通常只有 1~3 个，多出来的那份在没有第 2 个游戏时会显示空字符串，
可以把 `$if(wg(gv(epicjson), json, .current[1].title), "visible", "gone")$`
挂到图层的 Visibility 上把它藏起来 —— `if()` 第一段为空就算假，正好用。）

---

## 五、已知限制（如实说明）

- **刷新频率**：安卓小组件本身不知道自己在不在屏幕上，KWGT 出于省电考虑默认不会
  每秒刷新。默认「Update mode」大约 1 分钟级别；想更快可以在 KWGT 设置 →
  Advanced options → Update mode 改 **Fast**，但会明显更耗电。官方 FAQ 也写了这点。
- **`wg()` 的缓存**：`wg(url, ...)` 拉远程内容后由 Kustom 自己缓存，不会每次重绘都
  发请求；具体多久失效没有公开的可调参数，这也是推荐用 Flows + cron 自己控制节奏的原因。
- **网络权限**：Kustom 需要能联网；如果你装了 Greenify / 厂商「智能省电」之类的，
  要把 KWGT 和启动器加进白名单，否则组件会「卡住不动」。这是社区里最常见的问题。
- **图片下载**：位图公式给的是 URL，图片下载和缓存都由 Kustom 做，第一次会有一两秒空白；
  断网时会显示上次缓存或空白，不像 iOS 那边能自己兜底画占位块。
- **JSONPath 下标**：`wg(..., json, .current[0].title)` 用的是标准 JSONPath 下标语法。
  个别旧版本对 `.` 开头的路径或数组下标处理不一致 —— 如果公式编辑器里返回空，
  先去掉开头的点试 `.current[0].title` / `current[0].title` 两种写法，
  再不行就换成 `$.current[0].title`。编辑器里能直接看到求值结果，试两下就知道。
