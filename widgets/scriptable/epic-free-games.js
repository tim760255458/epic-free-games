// ============================================================================
//  Epic 每周免费游戏 · iOS 桌面小组件（Scriptable）
//
//  安装步骤（三分钟）：
//   1. App Store 搜「Scriptable」装上（免费）。
//   2. 打开 Scriptable，点右上角「+」新建脚本，把本文件全部内容粘进去，
//      顶上名字改成「Epic 免费游戏」，点左上角 Done 保存。
//   3. 回到桌面长按空白处 → 左上角「+」→ 搜 Scriptable → 选尺寸
//      （小 / 中 / 大都支持）→ 添加小组件。
//   4. 长按刚加的小组件 →「编辑小组件」→ Script 选「Epic 免费游戏」，
//      When Interacting 选「Run Script」→ 完成。
//
//  说明：
//   - 数据来自站点根目录的 data/widget.json（约 1KB），跟网页同一份数据源。
//   - 刷新频率由 iOS 系统调度，通常 15~60 分钟一次，脚本里写更短也不会更快。
//   - 换自己的部署地址只改下面 DATA_URL / SITE_URL 两行。
// ============================================================================

const DATA_URL = "https://tim760255458.github.io/epic-free-games/data/widget.json"
const SITE_URL = "https://tim760255458.github.io/epic-free-games/"

// 配色跟网页 assets/style.css 对齐
const C_BG = "#0b0b10"
const C_BG_SOFT = "#12121b"
const C_ACCENT = "#7c5cff"
const C_FREE = "#6ee7a8"
const C_FG = "#f2f3f7"
const C_FG_2 = "#a9adbd"
const C_FG_3 = "#6f7488"
const C_ERR = "#ff8a8a"

const CACHE_FILE = "epic-free-games-widget.json"
const REFRESH_MINUTES = 30

// ---------------------------------------------------------------- 数据

function cachePath() {
  const fm = FileManager.local()
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE)
}

function readCache() {
  const fm = FileManager.local()
  const p = cachePath()
  if (!fm.fileExists(p)) return null
  try {
    const data = JSON.parse(fm.readString(p))
    return data && Array.isArray(data.current) ? data : null
  } catch (e) {
    return null
  }
}

function writeCache(data) {
  try {
    FileManager.local().writeString(cachePath(), JSON.stringify(data))
  } catch (e) {
    // 缓存写不进去不影响显示
  }
}

async function fetchData() {
  const req = new Request(DATA_URL)
  req.timeoutInterval = 12
  req.headers = { "Cache-Control": "no-cache" }
  const data = await req.loadJSON()
  if (!data || !Array.isArray(data.current)) throw new Error("数据格式不对")
  return data
}

// ---------------------------------------------------------------- 小工具

function daysLeft(g) {
  if (typeof g.remainDays === "number") return g.remainDays
  if (g.endDate) {
    const ms = Date.parse(g.endDate) - Date.now()
    if (!Number.isNaN(ms)) return Math.max(0, Math.floor(ms / 86400000))
  }
  return null
}

function remainLabel(g) {
  const d = daysLeft(g)
  if (d === null) return g.remainText || ""
  if (d <= 0) return "今天截止"
  return "还剩 " + d + " 天"
}

function text(stack, str, opts) {
  const o = opts || {}
  const t = stack.addText(String(str == null ? "" : str))
  t.font = o.font || Font.systemFont(o.size || 12)
  t.textColor = new Color(o.color || C_FG)
  if (o.lineLimit !== undefined) t.lineLimit = o.lineLimit
  if (o.scale) t.minimumScaleFactor = o.scale
  return t
}

async function loadImage(url) {
  if (!url) return null
  try {
    const req = new Request(url)
    req.timeoutInterval = 12
    return await req.loadImage()
  } catch (e) {
    return null
  }
}

// 封面占位块：图没拉到时用紫黑渐变顶着，别留白
function addCover(stack, image, w, h) {
  if (image) {
    const el = stack.addImage(image)
    el.imageSize = new Size(w, h)
    el.cornerRadius = 8
    el.applyFillingContentMode()
    return el
  }
  const ph = stack.addStack()
  ph.size = new Size(w, h)
  ph.cornerRadius = 8
  const g = new LinearGradient()
  g.colors = [new Color(C_ACCENT), new Color(C_BG_SOFT)]
  g.locations = [0, 1]
  ph.backgroundGradient = g
  return ph
}

function badge(stack, label) {
  const b = stack.addStack()
  b.layoutHorizontally()
  b.setPadding(2, 6, 2, 6)
  b.backgroundColor = new Color(C_FREE, 0.16)
  b.cornerRadius = 6
  text(b, label, { size: 9, color: C_FREE, font: Font.semiboldSystemFont(9) })
  return b
}

function rootWidget() {
  const w = new ListWidget()
  w.backgroundColor = new Color(C_BG)
  w.setPadding(12, 13, 12, 13)
  w.url = SITE_URL
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000)
  return w
}

function fallbackWidget(msg, sub) {
  const w = rootWidget()
  w.addSpacer()
  text(w, "EPIC 免费游戏", { size: 10, color: C_ACCENT, font: Font.heavySystemFont(10) })
  w.addSpacer(5)
  text(w, msg, { size: 13, color: C_FG, font: Font.semiboldSystemFont(13), lineLimit: 3 })
  if (sub) {
    w.addSpacer(3)
    text(w, sub, { size: 9, color: C_FG_3, lineLimit: 2 })
  }
  w.addSpacer()
  return w
}

// ---------------------------------------------------------------- 三种尺寸

// 小：本周第一个游戏的封面 + 标题 + 剩余天数（封面顶到边，下半截放文字）
function smallWidget(data, images) {
  const games = data.current || []
  if (!games.length) return fallbackWidget("本周暂无免费游戏", "下周预告见站点")

  const g = games[0]
  const w = rootWidget()
  w.setPadding(0, 0, 0, 0)
  w.url = g.storeUrl || SITE_URL

  addCover(w, images[0], 158, 104)
  w.addSpacer(6)

  const info = w.addStack()
  info.layoutVertically()
  info.setPadding(0, 12, 0, 12)

  text(info, g.title, {
    size: 12, color: C_FG, font: Font.boldSystemFont(12), lineLimit: 2, scale: 0.7,
  })
  info.addSpacer(4)

  const row = info.addStack()
  row.layoutHorizontally()
  row.centerAlignContent()
  badge(row, remainLabel(g))
  return w
}

// 中：封面 + 标题 + 原价 + 截止时间
function mediumWidget(data, images) {
  const games = data.current || []
  if (!games.length) return fallbackWidget("本周暂无免费游戏", "下周预告见站点")

  const g = games[0]
  const w = rootWidget()
  w.url = g.storeUrl || SITE_URL

  const head = w.addStack()
  head.layoutHorizontally()
  head.centerAlignContent()
  text(head, "EPIC 本周免费", { size: 10, color: C_ACCENT, font: Font.heavySystemFont(10) })
  head.addSpacer()
  if (data.updatedAtLocal) {
    text(head, "更新 " + data.updatedAtLocal.slice(5), { size: 8, color: C_FG_3 })
  }
  w.addSpacer(6)

  const body = w.addStack()
  body.layoutHorizontally()
  body.centerAlignContent()

  addCover(body, images[0], 78, 96)
  body.addSpacer(10)

  const info = body.addStack()
  info.layoutVertically()
  info.addSpacer()

  text(info, g.title, {
    size: 15, color: C_FG, font: Font.boldSystemFont(15), lineLimit: 2, scale: 0.7,
  })
  info.addSpacer(5)

  const price = info.addStack()
  price.layoutHorizontally()
  price.centerAlignContent()
  if (g.originalPriceText) {
    text(price, "原价 " + g.originalPriceText, { size: 10, color: C_FG_3 })
    price.addSpacer(5)
  }
  text(price, "免费", { size: 12, color: C_FREE, font: Font.heavySystemFont(12) })

  info.addSpacer(5)
  if (g.endDateText) {
    text(info, "截止 " + g.endDateText, { size: 10, color: C_FG_2, lineLimit: 1 })
  }
  info.addSpacer(2)
  text(info, remainLabel(g), { size: 10, color: C_FREE, font: Font.semiboldSystemFont(10) })
  info.addSpacer()

  return w
}

// 大：本周全部 + 一行下周预告
function largeWidget(data, images) {
  const games = data.current || []
  const w = rootWidget()

  const head = w.addStack()
  head.layoutHorizontally()
  head.centerAlignContent()
  text(head, "EPIC 本周免费", { size: 12, color: C_ACCENT, font: Font.heavySystemFont(12) })
  head.addSpacer()
  if (data.updatedAtLocal) {
    text(head, "更新 " + data.updatedAtLocal, { size: 9, color: C_FG_3 })
  }
  w.addSpacer(8)

  if (!games.length) {
    text(w, "本周暂无免费游戏", { size: 13, color: C_FG_2 })
  }

  for (let i = 0; i < games.length; i++) {
    const g = games[i]
    const row = w.addStack()
    row.layoutHorizontally()
    row.centerAlignContent()
    row.url = g.storeUrl || SITE_URL

    addCover(row, images[i], 54, 64)
    row.addSpacer(10)

    const info = row.addStack()
    info.layoutVertically()
    text(info, g.title, {
      size: 13, color: C_FG, font: Font.boldSystemFont(13), lineLimit: 2, scale: 0.7,
    })
    info.addSpacer(3)

    const meta = info.addStack()
    meta.layoutHorizontally()
    meta.centerAlignContent()
    if (g.originalPriceText) {
      text(meta, g.originalPriceText, { size: 9, color: C_FG_3 })
      meta.addSpacer(6)
    }
    text(meta, "免费", { size: 9, color: C_FREE, font: Font.semiboldSystemFont(9) })
    if (g.endDateText) {
      meta.addSpacer(6)
      text(meta, "截止 " + g.endDateText, { size: 9, color: C_FG_2, lineLimit: 1 })
    }
    info.addSpacer(2)
    text(info, remainLabel(g), { size: 9, color: C_FREE })

    if (i < games.length - 1) w.addSpacer(10)
  }

  const up = data.upcoming || []
  w.addSpacer()

  const line = w.addStack()
  line.layoutHorizontally()
  line.centerAlignContent()
  line.backgroundColor = new Color(C_BG_SOFT)
  line.cornerRadius = 8
  line.setPadding(6, 8, 6, 8)
  if (up.length) {
    const names = up.slice(0, 2).map((u) => u.title).join("、")
    const when = up[0].startDateText ? up[0].startDateText + " " : ""
    text(line, "下周 " + when + names, { size: 10, color: C_FG_2, lineLimit: 1, scale: 0.8 })
  } else {
    text(line, "下周预告待公布", { size: 10, color: C_FG_3 })
  }

  return w
}

// ---------------------------------------------------------------- 入口

async function build(family) {
  let data = null
  let stale = false

  try {
    data = await fetchData()
    writeCache(data)
  } catch (e) {
    data = readCache() // 网络挂了就用上次缓存
    stale = true
  }

  if (!data) {
    return fallbackWidget("数据获取失败", "检查网络后下拉刷新，或直接打开站点")
  }

  const covers = (data.current || []).slice(0, 3).map((g) => g.cover)
  const images = await Promise.all(covers.map((u) => loadImage(u)))

  let w
  if (family === "small") w = smallWidget(data, images)
  else if (family === "large") w = largeWidget(data, images)
  else w = mediumWidget(data, images)

  if (stale) {
    w.addSpacer(4)
    text(w, "数据获取失败 · 显示 " + (data.updatedAtLocal || "上次缓存"), {
      size: 8, color: C_ERR, lineLimit: 1,
    })
  }

  return w
}

const family = config.widgetFamily || "medium"
const widget = await build(family)

if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  if (family === "small") await widget.presentSmall()
  else if (family === "large") await widget.presentLarge()
  else await widget.presentMedium()
}

Script.complete()
