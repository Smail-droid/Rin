import { Hono } from "hono";
import type { AppContext } from "../core/hono-types";
import { putStorageObjectAtKey } from "../utils/storage";
import { extractAudioCover } from "../utils/audio-cover";

const MUSIC_META_KEY = "music/metadata.json";

interface TrackMeta {
  name?: string;
  artist?: string;
  album?: string;
  pic?: string;
  quality?: string;
  hash?: string;
}

async function loadMusicMetadata(env: any): Promise<Record<string, TrackMeta>> {
  if (!env.R2_BUCKET) return {};
  try {
    const obj = await env.R2_BUCKET.get(MUSIC_META_KEY);
    if (!obj) return {};
    return await obj.json();
  } catch {
    return {};
  }
}

async function saveMusicMetadata(env: any, meta: Record<string, TrackMeta>) {
  if (!env.R2_BUCKET) return;
  try {
    await env.R2_BUCKET.put(MUSIC_META_KEY, JSON.stringify(meta), {
      httpMetadata: { contentType: "application/json" },
    });
  } catch (e) {
    console.error("Failed to save music metadata index:", e);
  }
}

// 智能去除首尾下划线、破折号与多余空格
function cleanAudioMetaString(str: string): string {
  if (!str) return "";
  return str
    .replace(/_-_/g, " - ")
    .replace(/^[\s_\-]+|[\s_\-]+$/g, "")
    .trim();
}

// 智能从文件名中提取歌手与歌名
function parseAudioFileName(rawName: string): { artist: string; title: string } {
  const noExt = rawName.replace(/\.[a-zA-Z0-9]+$/, "").trim();
  let core = noExt;
  const tsMatch = noExt.match(/^\d{10,14}_(?:[a-zA-Z0-9]+_)?(.+)$/);
  if (tsMatch) core = tsMatch[1];

  let artist = "";
  let title = core;

  // 优先按常见分割符分离歌手与歌曲名
  if (core.includes("_-_")) {
    const parts = core.split("_-_");
    artist = parts[0];
    title = parts.slice(1).join(" - ");
  } else if (core.includes(" - ")) {
    const parts = core.split(" - ");
    artist = parts[0];
    title = parts.slice(1).join(" - ");
  } else if (core.includes("-")) {
    const parts = core.split("-");
    artist = parts[0];
    title = parts.slice(1).join("-");
  }

  artist = cleanAudioMetaString(artist);
  title = cleanAudioMetaString(title);

  return { artist, title: title || cleanAudioMetaString(core) };
}

function detectAudioQuality(key: string, size: number, contentType: string = ""): string {
  const ext = key.split(".").pop()?.toLowerCase() || "";
  if (ext === "flac" || contentType.includes("flac")) return "FLAC";
  if (ext === "wav" || contentType.includes("wav")) return "WAV";
  if (size > 26 * 1024 * 1024) return "Hi-Res";
  if (size > 8 * 1024 * 1024) return "320K";
  return "MP3";
}

// 紧凑零依赖繁简转换映射表 (覆盖华语/粤语高频歌名、歌手与专辑繁体字)
const TRAD_TO_SIMP_PAIRS =
  "倫伦傑杰陳陈張张學学劉刘華华鄧邓麗丽羅罗盧卢廣广韋韦禮礼蘇苏沒没對对" +
  "蕭萧騰腾軒轩亞亚楊杨緯纬孫孙謝谢鋒锋榮荣嶽岳懸悬趙赵傳传齊齐駒驹齡龄貫贯葉叶譚谭詠咏艷艳聖圣" +
  "愛爱戀恋夢梦風风雲云聽听說说語语樂乐歡欢離离時时間间過过開开關关門门書书畫画歲岁經经變变體体" +
  "點点燈灯紅红藍蓝黃黄綠绿線线問问題题萬万與与為为爲为無无來来後后裡里裏里見见長长東东車车馬马" +
  "鳥鸟魚鱼龍龙鳳凤飛飞國国親亲誰谁這这還还麼么樣样會会發发髮发覺觉讓让認认證证實实際际聲声響响" +
  "妳你牠它吳吴臺台檯台隻只於于乾干藉借鬆松衝冲鬱郁餘余準准捲卷麵面複复復复徵征歷历曆历捨舍範范" +
  "鍾钟鐘钟廠厂迴回遊游劃划劇剧創创勝胜勞劳務务動动勵励勸劝區区醫医協协單单賣卖衛卫卻却厭厌厲厉" +
  "參参雙双敘叙號号嘆叹嗎吗嚇吓啟启吶呐員员喚唤喪丧喲哟嗆呛嚴严囂嚣囉啰團团園园圍围圖图圓圆場场" +
  "塊块執执堅坚報报壓压壞坏夠够奪夺奮奋鬥斗奧奥獎奖裝装偽伪妝妆媽妈嬌娇嬰婴寧宁審审寫写寬宽寵宠" +
  "寶宝導导尋寻將将專专輯辑層层屬属島岛嶺岭巔巅幣币帥帅師师帳帐帶带幫帮幹干幾几庫库應应廳厅異异" +
  "棄弃彈弹強强歸归當当錄录從从徹彻憶忆憂忧懷怀態态憐怜總总恆恒恥耻悅悦慣惯慶庆憑凭願愿懶懒戰战" +
  "戲戏戶户掃扫揚扬換换揮挥損损搖摇滾滚擁拥擇择擊击擋挡擠挤擺摆擾扰擴扩攝摄數数敵敌斂敛斷断曠旷" +
  "暫暂暢畅極极樹树橋桥機机橫横縱纵櫻樱歐欧殘残殼壳軀躯毀毁滅灭氣气決决淚泪淺浅擱搁滿满潔洁潛潜" +
  "澤泽濃浓濤涛濫滥濱滨灣湾燒烧熱热煙烟燭烛蠟蜡爺爷牽牵猶犹獨独獵猎獻献現现瘋疯療疗盤盘鍵键盡尽" +
  "監监眾众睜睁確确種种稱称穩稳窮穷競竞筆笔簡简節节簽签約约純纯紙纸級级紛纷細细終终組组結结絕绝" +
  "給给絡络統统絲丝維维納纳網网緊紧編编緣缘織织繞绕繪绘繼继續续義义習习聯联聰聪肅肃脈脉腦脑腳脚" +
  "脫脱掙挣臉脸臨临興兴舉举舊旧藥药處处虛虚虧亏補补製制規规視视覽览觀观觸触計计訊讯記记許许設设" +
  "訪访評评詞词試试詩诗話话該该詳详粵粤誤误請请諸诸諾诺讀读讚赞貝贝負负財财貧贫貨货責责貴贵買买" +
  "費费貼贴資资賞赏賢贤質质賴赖賽赛贏赢趕赶躍跃軌轨軍军軟软輕轻載载輝辉輩辈輪轮轉转辭辞農农邊边" +
  "達达爾尔違违遙遥遠远適适選选遺遗進进運运鄰邻鄭郑釋释針针釣钓銀银錯错鋼钢錦锦錢钱鎮镇鏡镜鐵铁" +
  "閃闪閉闭閒闲閣阁閱阅陽阳陰阴陣阵綺绮貞贞陸陆隨随隱隐難难電电靈灵韓韩韻韵頁页頂顶順顺須须預预" +
  "領领頭头顏颜類类顧顾顯显飄飘飲饮飯饭飾饰館馆驅驱驚惊驗验鬧闹鯨鲸魯鲁鮮鲜鳴鸣鴨鸭鴻鸿鶴鹤麥麦" +
  "黨党龐庞龜龟楓枫蘭兰塵尘棧栈偉伟跡迹蹟迹殤殇傷伤曉晓燦灿爛烂調调謠谣貓猫鷹鹰獅狮豬猪蟲虫蟻蚁" +
  "蠶蚕螢萤藝艺術术業业課课論论雜杂錶表傘伞褲裤襪袜劍剑槍枪砲炮鎧铠隊队縣县鄉乡莊庄廟庙牆墙櫃柜" +
  "階阶顆颗疊叠冊册價价則则據据檔档碼码惱恼煩烦悶闷誠诚講讲談谈識识測测掛挂唸念練练鈴铃個个們们" +
  "雖虽譜谱紀纪蕩荡癡痴兩两億亿兒儿狀状瑩莹蓮莲蘆芦葦苇晝昼霧雾剎刹灘滩";

const TRAD_TO_SIMP_MAP: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (let i = 0; i + 1 < TRAD_TO_SIMP_PAIRS.length; i += 2) {
    const trad = TRAD_TO_SIMP_PAIRS[i];
    const simp = TRAD_TO_SIMP_PAIRS[i + 1];
    if (trad !== simp) {
      map.set(trad, simp);
    }
  }
  return map;
})();

const NON_CHINESE_CJK_RE = /[\u3040-\u30ff\uac00-\ud7af\u1100-\u11ff]/;

export function toSimplifiedMusicText(text: string): string {
  if (!text) return "";
  if (NON_CHINESE_CJK_RE.test(text)) return text;
  let out = "";
  let changed = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const mapped = TRAD_TO_SIMP_MAP.get(ch);
    if (mapped) {
      out += mapped;
      changed = true;
    } else {
      out += ch;
    }
  }
  return changed ? out : text;
}

export function normalizeCjkForSearch(text: string): string {
  if (!text) return "";
  return toSimplifiedMusicText(text)
    .toLowerCase()
    .replace(/[\u3000\s]+/g, " ")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")")
    .replace(/[【]/g, "[")
    .replace(/[】]/g, "]")
    .trim();
}

function normalizeBitrateKbps(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return undefined;
    return raw > 10000 ? Math.round(raw / 1000) : Math.round(raw);
  }
  if (typeof raw === "string") {
    const match = raw.trim().match(/(\d+(?:\.\d+)?)/);
    if (!match) return undefined;
    const num = Number(match[1]);
    if (!Number.isFinite(num) || num <= 0) return undefined;
    return num > 10000 ? Math.round(num / 1000) : Math.round(num);
  }
  return undefined;
}

export function deriveSongQuality(input: {
  url?: string;
  br?: unknown;
  maxbr?: unknown;
  bitrate?: unknown;
  size?: unknown;
  quality?: unknown;
  flac?: unknown;
  requestedBr?: number;
}): string | undefined {
  const url = typeof input.url === "string" ? input.url.trim() : "";
  if (/\.flac(?:\?|$)/i.test(url)) return "FLAC";
  if (/\.wav(?:\?|$)/i.test(url)) return "WAV";

  if (input.flac === true || input.flac === 1 || input.flac === "1" || input.flac === "true") {
    return "FLAC";
  }

  const rawQuality = typeof input.quality === "string" ? input.quality.trim() : "";
  if (rawQuality) {
    const qLower = rawQuality.toLowerCase();
    if (qLower.includes("flac") || qLower === "sq" || qLower.includes("lossless") || qLower.includes("无损")) {
      return "FLAC";
    }
    if (qLower === "wav") return "WAV";
    if (qLower === "hi-res" || qLower === "hires") return "Hi-Res";
    if (qLower === "hq" || qLower === "320" || qLower === "320k" || qLower === "320kbps") return "320k";
    const qBr = normalizeBitrateKbps(rawQuality);
    if (qBr) {
      if (qBr >= 700) return "FLAC";
      if (qBr >= 256) return "320k";
      if (qBr >= 192) return "192k";
      return `${qBr}k`;
    }
  }

  const br = normalizeBitrateKbps(input.br ?? input.maxbr ?? input.bitrate);
  if (br !== undefined) {
    if (br >= 700) return "FLAC";
    if (br >= 256) return "320k";
    if (br >= 192) return "192k";
    return `${br}k`;
  }

  const sizeNum = typeof input.size === "number" ? input.size : Number(input.size);
  if (Number.isFinite(sizeNum) && sizeNum > 500 * 1024) {
    if (sizeNum >= 20 * 1024 * 1024) return "FLAC";
    if (sizeNum >= 7 * 1024 * 1024) return "320k";
    if (sizeNum >= 4 * 1024 * 1024) return "192k";
    return "128k";
  }

  if (typeof input.requestedBr === "number" && input.requestedBr > 0 && input.requestedBr < 700) {
    if (input.requestedBr >= 256) return "320k";
    if (input.requestedBr >= 192) return "192k";
    return `${Math.round(input.requestedBr)}k`;
  }

  return undefined;
}

const SOURCE_PRIORITY_SCORE: Record<string, number> = {
  netease: 30,
  tencent: 26,
  joox: 22,
  kuwo: 14,
  apple: 14,
  spotify: 14,
  bilibili: -30,
};

const SEVERE_NOISY_RULES: Array<{ test: RegExp }> = [
  { test: /翻唱/ },
  { test: /(?:^|[^a-z0-9])cover(?=$|[^a-z0-9]|版)/i },
  { test: /(?:^|[^a-z0-9])dj(?=$|[^a-z0-9]|版)/i },
  { test: /(?:^|[^a-z0-9])remix(?=$|[^a-z0-9]|版)/i },
  { test: /伴奏/ },
  { test: /纯音乐/ },
  { test: /加快|加速版|倍速/ },
  { test: /降调/ },
  { test: /变速/ },
  { test: /片段/ },
  { test: /试听/ },
  { test: /合唱版/ },
  { test: /改编/ },
  { test: /串烧/ },
  { test: /铃声/ },
  { test: /消音/ },
  { test: /(?:^|[^a-z0-9])ktv(?=$|[^a-z0-9]|版)/i },
];

const LIVE_NOISY_RULES: Array<{ test: RegExp }> = [
  { test: /(?:^|[^a-z0-9])live(?=$|[^a-z0-9]|版)/i },
  { test: /现场/ },
];

export function scoreServerMusicSearchResult(item: any, kw: string): number {
  const q = normalizeCjkForSearch(kw);
  const name = normalizeCjkForSearch(String(item?.name || ""));
  const artistRaw = Array.isArray(item?.artist) ? item.artist.join(" / ") : String(item?.artist || "");
  const artist = normalizeCjkForSearch(artistRaw);
  const album = normalizeCjkForSearch(String(item?.album || ""));

  let relevanceScore = 10;
  if (q) {
    const qTokens = q.split(/[\s\-—–/]+/).filter(Boolean);
    if (name === q) {
      relevanceScore = 140;
    } else if (artist === q) {
      relevanceScore = 120;
    } else if (qTokens.length >= 2) {
      const combined = `${name} ${artist}`;
      const allMatched = qTokens.every((tok) => combined.includes(tok));
      const exactPairMatch =
        qTokens.some((tok) => name === tok) && qTokens.some((tok) => artist === tok);
      if (exactPairMatch) {
        relevanceScore = 145;
      } else if (allMatched) {
        relevanceScore = 115;
      } else if (name.startsWith(q)) {
        relevanceScore = 95;
      } else if (artist.startsWith(q)) {
        relevanceScore = 88;
      } else if (name.includes(q)) {
        relevanceScore = 75;
      } else if (artist.includes(q)) {
        relevanceScore = 65;
      } else {
        const matchedCount = qTokens.filter((tok) => combined.includes(tok)).length;
        if (matchedCount > 0) {
          relevanceScore = Math.round(25 + (matchedCount / qTokens.length) * 30);
        }
      }
    } else if (name.startsWith(q)) {
      relevanceScore = 95;
    } else if (artist.startsWith(q)) {
      relevanceScore = 88;
    } else if (name.includes(q)) {
      relevanceScore = 75;
    } else if (artist.includes(q)) {
      relevanceScore = 65;
    } else if (album.includes(q)) {
      relevanceScore = 30;
    }
  }

  const candidateMetaText = `${name} ${artist} ${album}`;
  let severeMatches = 0;
  for (const rule of SEVERE_NOISY_RULES) {
    if (rule.test.test(candidateMetaText) && !rule.test.test(q)) {
      severeMatches++;
    }
  }

  let liveMatches = 0;
  for (const rule of LIVE_NOISY_RULES) {
    if (rule.test.test(candidateMetaText) && !rule.test.test(q)) {
      liveMatches++;
    }
  }

  let originalityAdjustment = 0;
  if (severeMatches > 0) {
    originalityAdjustment -= 120 + (severeMatches - 1) * 20;
  }
  if (liveMatches > 0) {
    originalityAdjustment -= 70;
  }
  if (severeMatches === 0 && liveMatches === 0) {
    originalityAdjustment += /[()\[\]]/.test(name) ? 8 : 20;
  }

  const srcKey = String(item?.source || "").toLowerCase();
  const sourceScore = SOURCE_PRIORITY_SCORE[srcKey] ?? 0;
  const qualityUpper = String(item?.quality || "").toUpperCase();
  const qualityScore =
    qualityUpper === "FLAC" || qualityUpper === "WAV" || qualityUpper === "HI-RES"
      ? 3
      : qualityUpper === "320K" || qualityUpper === "HQ"
      ? 2
      : qualityUpper === "192K"
      ? 1
      : 0;

  return relevanceScore + originalityAdjustment + sourceScore + qualityScore;
}

function normalizeServerSearchItem(item: any, source: string) {
  const name = toSimplifiedMusicText(String(item?.name || "未知曲目"));
  const artist = Array.isArray(item?.artist)
    ? item.artist.map((a: unknown) => toSimplifiedMusicText(String(a || ""))).filter(Boolean)
    : toSimplifiedMusicText(String(item?.artist || "群星"));
  const album = item?.album ? toSimplifiedMusicText(String(item.album)) : item?.album;
  const br = normalizeBitrateKbps(item?.br ?? item?.maxbr ?? item?.bitrate);
  const quality = deriveSongQuality({
    br: item?.br,
    maxbr: item?.maxbr,
    bitrate: item?.bitrate,
    size: item?.size,
    quality: item?.quality,
    flac: item?.flac,
  });

  return {
    ...item,
    name,
    artist,
    ...(album !== undefined ? { album } : {}),
    source: item?.source || source,
    ...(br !== undefined ? { br } : {}),
    ...(quality ? { quality } : {}),
  };
}

export function dedupeAndRankMusicSearchResults(items: any[], keyword: string): any[] {
  const deduped = new Map<string, { item: any; score: number }>();

  for (const item of items) {
    const artistStr = Array.isArray(item?.artist) ? item.artist.join("/") : String(item?.artist || "");
    const normName = normalizeCjkForSearch(String(item?.name || ""));
    const normArtist = normalizeCjkForSearch(artistStr)
      .replace(/\s*[/／、,&]+\s*/g, "/")
      .replace(/\s+/g, " ")
      .trim();
    const key = `${normName}::${normArtist}`;
    const score = scoreServerMusicSearchResult(item, keyword);
    const existing = deduped.get(key);
    if (!existing || score > existing.score) {
      deduped.set(key, { item, score });
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

// 自动将外部网络封面图片拉取并转存至 R2 对象存储，彻底消灭防盗链 403 与图片撕裂
async function persistCoverImageToR2(
  env: any,
  picUrl: string,
  keyPrefix: string,
  origin: string
): Promise<string> {
  if (!picUrl || !picUrl.startsWith("http") || !env.R2_BUCKET) return picUrl;
  if (picUrl.includes("/api/blob/")) return picUrl;

  try {
    const resp = await fetch(picUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
      },
    });
    if (!resp.ok) return picUrl;

    const buffer = await resp.arrayBuffer();
    const contentType = resp.headers.get("content-type") || "image/jpeg";
    const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
    const safeBase = keyPrefix.replace(/^music\//, "").replace(/[^\w\u4e00-\u9fa5\-]/g, "_").slice(0, 36);
    const coverKey = `music/covers/${safeBase}_${crypto.randomUUID().slice(0, 6)}.${ext}`;

    await env.R2_BUCKET.put(coverKey, buffer, {
      httpMetadata: { contentType },
    });

    return `${origin}/api/blob/${encodeURIComponent(coverKey)}`;
  } catch (e) {
    console.warn("Failed to persist cover to R2:", e);
    return picUrl;
  }
}

export function MusicService(): Hono {
  const app = new Hono();

  // 1. 代理搜索 GD Studio 音乐 (支持全网聚合)
  app.get("/search", async (c: AppContext) => {
    const q = c.req.query("keyword") || c.req.query("name") || "";
    const source = c.req.query("source") || "all";
    const page = c.req.query("pages") || c.req.query("page") || "1";
    const count = c.req.query("count") || "15";

    if (!q) {
      return c.json({ error: "Missing keyword" }, 400);
    }

    const headers = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    };

    // 全网聚合搜索：优先官方音乐平台并发检索，繁简归一去重并原唱置顶
    if (source === "all") {
      const activeSources = ["netease", "tencent", "joox", "bilibili"];
      const fetchPromises = activeSources.map(async (src) => {
        const gdUrl = new URL("https://music-api.gdstudio.xyz/api.php");
        gdUrl.searchParams.set("types", "search");
        gdUrl.searchParams.set("source", src);
        gdUrl.searchParams.set("name", q);
        gdUrl.searchParams.set("pages", page);
        gdUrl.searchParams.set("count", src === "bilibili" ? "4" : "10");
        const resp = await fetch(gdUrl.toString(), { headers });
        if (!resp.ok) return [];
        const json = await resp.json();
        return Array.isArray(json)
          ? json.map((item: any) => normalizeServerSearchItem(item, src))
          : [];
      });

      try {
        const settled = await Promise.allSettled(fetchPromises);
        const rawItems: any[] = [];

        for (const res of settled) {
          if (res.status === "fulfilled" && Array.isArray(res.value)) {
            rawItems.push(...res.value);
          }
        }
        return c.json(dedupeAndRankMusicSearchResults(rawItems, q));
      } catch (e: any) {
        return c.json({ error: e.message || "Failed to search music" }, 500);
      }
    }

    const gdUrl = new URL("https://music-api.gdstudio.xyz/api.php");
    gdUrl.searchParams.set("types", "search");
    gdUrl.searchParams.set("source", source);
    gdUrl.searchParams.set("name", q);
    gdUrl.searchParams.set("pages", page);
    gdUrl.searchParams.set("count", count);

    try {
      const resp = await fetch(gdUrl.toString(), { headers });
      if (!resp.ok) {
        return c.json({ error: "GD API response error", status: resp.status }, 502);
      }
      const data = await resp.json();
      if (Array.isArray(data)) {
        return c.json(data.map((item: any) => normalizeServerSearchItem(item, source)));
      }
      return c.json(data);
    } catch (e: any) {
      return c.json({ error: e.message || "Failed to search music" }, 500);
    }
  });

  // 2. 代理获取歌曲直链、歌词与专辑图（默认优先 999 无损，自动降级 320 -> 128 并解析音质）
  app.get("/song", async (c: AppContext) => {
    const id = c.req.query("id");
    const source = c.req.query("source") || "netease";
    const requestedBrRaw = c.req.query("br") || "999";

    if (!id) return c.json({ error: "Missing id" }, 400);

    const parsedRequestedBr = normalizeBitrateKbps(requestedBrRaw) ?? 999;
    const tryBitrates = Array.from(
      new Set(
        parsedRequestedBr >= 700
          ? [parsedRequestedBr, 320, 128]
          : parsedRequestedBr >= 300
          ? [parsedRequestedBr, 128]
          : [parsedRequestedBr],
      ),
    );

    try {
      let lastData: any = null;
      for (const candidateBr of tryBitrates) {
        const gdUrl = new URL("https://music-api.gdstudio.xyz/api.php");
        gdUrl.searchParams.set("types", "url");
        gdUrl.searchParams.set("source", source);
        gdUrl.searchParams.set("id", id);
        gdUrl.searchParams.set("br", String(candidateBr));

        const resp = await fetch(gdUrl.toString(), {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          },
        });
        if (!resp.ok) continue;
        const data = (await resp.json()) as Record<string, any>;
        lastData = data;
        if (data?.url) {
          const quality = deriveSongQuality({
            url: data.url,
            br: data.br ?? data.bitrate,
            size: data.size,
            quality: data.quality,
            requestedBr: candidateBr,
          });
          return c.json({
            ...data,
            ...(quality ? { quality } : {}),
          });
        }
      }

      return c.json(lastData || { url: "" });
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  });

  app.get("/lyric", async (c: AppContext) => {
    const id = c.req.query("id");
    const source = c.req.query("source") || "netease";
    if (!id) return c.json({ error: "Missing id" }, 400);

    const gdUrl = new URL("https://music-api.gdstudio.xyz/api.php");
    gdUrl.searchParams.set("types", "lyric");
    gdUrl.searchParams.set("source", source);
    gdUrl.searchParams.set("id", id);

    try {
      const resp = await fetch(gdUrl.toString());
      const data = await resp.json();
      return c.json(data);
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  });

  app.get("/pic", async (c: AppContext) => {
    const id = c.req.query("id");
    const source = c.req.query("source") || "netease";
    const size = c.req.query("size") || "300";
    if (!id) return c.json({ error: "Missing id" }, 400);

    const gdUrl = new URL("https://music-api.gdstudio.xyz/api.php");
    gdUrl.searchParams.set("types", "pic");
    gdUrl.searchParams.set("source", source);
    gdUrl.searchParams.set("id", id);
    gdUrl.searchParams.set("size", size);

    try {
      const resp = await fetch(gdUrl.toString());
      const data = await resp.json();
      return c.json(data);
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  });

  // 3. 音频流免防盗链边缘代理 (去除 Referer，支持 Range 断点续播)
  app.get("/stream", async (c: AppContext) => {
    const targetUrl = c.req.query("url");
    if (!targetUrl || !targetUrl.startsWith("http")) {
      return c.text("Invalid stream url", 400);
    }

    try {
      const range = c.req.header("range");
      const headers: Record<string, string> = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      };
      if (range) {
        headers["Range"] = range;
      }

      const audioResp = await fetch(targetUrl, { headers });

      const responseHeaders = new Headers();
      responseHeaders.set("Content-Type", audioResp.headers.get("content-type") || "audio/mpeg");
      if (audioResp.headers.get("content-length")) {
        responseHeaders.set("Content-Length", audioResp.headers.get("content-length")!);
      }
      if (audioResp.headers.get("content-range")) {
        responseHeaders.set("Content-Range", audioResp.headers.get("content-range")!);
      }
      responseHeaders.set("Accept-Ranges", "bytes");
      responseHeaders.set("Access-Control-Allow-Origin", "*");
      responseHeaders.set("Cache-Control", "public, max-age=86400");

      return new Response(audioResp.body, {
        status: audioResp.status,
        headers: responseHeaders,
      });
    } catch (e: any) {
      return c.text(`Stream failed: ${e.message}`, 502);
    }
  });

  // 4. 将音频永久转存至 Cloudflare R2 对象存储桶 (彻底消灭动态链接过期与防盗链 403)
  app.post("/persist-r2", async (c: AppContext) => {
    const admin = c.get("admin");
    const env = c.get("env");

    if (!admin) {
      return c.text("Forbidden", 403);
    }

    if (!env.R2_BUCKET && !env.S3_BUCKET) {
      return c.json({ error: "R2 bucket is not configured" }, 400);
    }

    let body: any;
    try {
      body = await c.req.json();
    } catch {
      return c.text("Invalid JSON", 400);
    }

    const { url, trackId, name, pic, artist } = body || {};
    if (!url || typeof url !== "string") {
      return c.json({ error: "Missing audio url" }, 400);
    }

    try {
      const audioResp = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
      });

      if (!audioResp.ok) {
        return c.json({ error: `Upstream error: ${audioResp.status}` }, 502);
      }

      const audioBuffer = await audioResp.arrayBuffer();
      const contentType = audioResp.headers.get("content-type") || "audio/mpeg";

      const safeName = (name || "track")
        .replace(/[^\w\u4e00-\u9fa5\-]/g, "_")
        .slice(0, 50);
      const safeId = String(trackId || Date.now()).replace(/[^\w\-]/g, "");
      const ext = contentType.includes("flac") ? "flac" : contentType.includes("wav") ? "wav" : "mp3";
      const storageKey = `music/${safeName}_${safeId}.${ext}`;

      const origin = new URL(c.req.url).origin;
      if (env.R2_BUCKET) {
        await env.R2_BUCKET.put(storageKey, audioBuffer, {
          httpMetadata: { contentType },
          customMetadata: {
            name: name || "",
            artist: artist || "",
            pic: pic || "",
          },
        });
      } else {
        await putStorageObjectAtKey(env, storageKey, audioBuffer, contentType, origin);
      }

      // 同步轻量索引
      const metaMap = await loadMusicMetadata(env);
      metaMap[storageKey] = {
        name: name || "",
        artist: artist || "",
        pic: pic || "",
        quality: detectAudioQuality(storageKey, audioBuffer.byteLength, contentType),
      };
      await saveMusicMetadata(env, metaMap);

      return c.json({
        success: true,
        key: storageKey,
        permanentUrl: `${origin}/api/blob/${encodeURIComponent(storageKey)}`,
        pic: pic || "",
      });
    } catch (e: any) {
      return c.json({ error: e.message || "Failed to persist to R2" }, 500);
    }
  });

  // 5. 从 R2 对象存储桶删除已转存的音频文件
  app.delete("/persist-r2", async (c: AppContext) => {
    const admin = c.get("admin");
    const env = c.get("env");

    if (!admin) {
      return c.text("Forbidden", 403);
    }

    if (!env.R2_BUCKET) {
      return c.json({ error: "R2 bucket is not configured" }, 400);
    }

    const key = c.req.query("key");
    if (!key) {
      return c.json({ error: "Missing key" }, 400);
    }

    try {
      await env.R2_BUCKET.delete(key);
      const metaMap = await loadMusicMetadata(env);
      if (metaMap[key]) {
        delete metaMap[key];
        await saveMusicMetadata(env, metaMap);
      }
      return c.json({ success: true, key });
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  });

  // 6. 检索 R2 对象存储桶中所有已存储的音乐文件 (Navidrome 曲库视图支持)
  app.get("/r2-files", async (c: AppContext) => {
    const admin = c.get("admin");
    const env = c.get("env");

    if (!admin) {
      return c.text("Forbidden", 403);
    }

    if (!env.R2_BUCKET) {
      return c.json({ files: [] });
    }

    try {
      const [listing, metaMap] = await Promise.all([
        env.R2_BUCKET.list({ prefix: "music/", limit: 500 }),
        loadMusicMetadata(env),
      ]);

      const AUDIO_EXTS = new Set([
        "mp3", "flac", "wav", "m4a", "ogg", "aac", "opus", "wma", "webm", "ape", "alac", "aiff"
      ]);

      const origin = new URL(c.req.url).origin;
      const files = listing.objects
        .filter((obj) => {
          if (obj.key === MUSIC_META_KEY) return false;
          // 严格排除 covers 目录以及任何非音频格式文件，杜绝 0MB 黑胶唱片
          if (obj.key.startsWith("music/covers/") || obj.key.includes("/covers/")) return false;
          const ext = obj.key.split(".").pop()?.toLowerCase() || "";
          return AUDIO_EXTS.has(ext);
        })
        .map((obj) => {
          const fileName = obj.key.replace(/^music\//, "");
          const m = metaMap[obj.key] || {};
          const parsed = parseAudioFileName(fileName);

          let displayName = m.name || obj.customMetadata?.name || parsed.title;
          let artist = m.artist || obj.customMetadata?.artist || parsed.artist;

          // 核心清洗：剥离存量和增量中所有的前后下划线与连字符，彻底还原清晰曲名
          displayName = cleanAudioMetaString(displayName) || parsed.title;
          artist = cleanAudioMetaString(artist);
          if (!artist || artist === "本地上传") {
            artist = parsed.artist || "随心漫游";
          }

          const pic = m.pic || obj.customMetadata?.pic || "";
          const quality = m.quality || detectAudioQuality(obj.key, obj.size, obj.httpMetadata?.contentType);
          const url = `${origin}/api/blob/${encodeURIComponent(obj.key)}`;
          const hash = m.hash || obj.customMetadata?.hash || "";
          const etag = (obj as any).httpEtag || (obj as any).etag || "";

          return {
            key: obj.key,
            fileName,
            displayName,
            artist,
            pic,
            quality,
            size: obj.size,
            uploaded: obj.uploaded,
            url,
            hash,
            etag,
          };
        });

      return c.json({ files });
    } catch (e: any) {
      return c.json({ files: [], error: e.message });
    }
  });

  // 7. 直接向 R2 对象存储桶上传音频文件
  app.post("/upload-r2", async (c: AppContext) => {
    const admin = c.get("admin");
    const env = c.get("env");

    if (!admin) {
      return c.text("Forbidden", 403);
    }

    if (!env.R2_BUCKET) {
      return c.json({ error: "R2 bucket is not configured" }, 400);
    }

    try {
      const body = await c.req.parseBody();
      const file = body["file"] as File;
      if (!file) {
        return c.json({ error: "Missing file" }, 400);
      }

      const buffer = await file.arrayBuffer();
      // 计算文件的 SHA-256 内容哈希，用于精准查重与秒传比对
      const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
      const hashHex = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      // 提取纯净的歌名与歌手信息，绝不携带下划线
      const parsed = parseAudioFileName(file.name);
      const cleanName = file.name.replace(/[^\w\u4e00-\u9fa5\.\-]/g, "_");
      const storageKey = `music/${Date.now()}_${cleanName}`;
      const origin = new URL(c.req.url).origin;

      // 优先从音频原始二进制中提取内嵌高清封面
      let extractedPicUrl = "";
      try {
        const coverObj = extractAudioCover(buffer);
        if (coverObj) {
          const ext = coverObj.mime.includes("png") ? "png" : "jpg";
          const safePrefix = parsed.title.replace(/[^\w\u4e00-\u9fa5\-]/g, "_").slice(0, 30);
          const coverKey = `music/covers/${safePrefix}_${crypto.randomUUID().slice(0, 6)}.${ext}`;
          await env.R2_BUCKET.put(coverKey, coverObj.data, {
            httpMetadata: { contentType: coverObj.mime },
          });
          extractedPicUrl = `${origin}/api/blob/${encodeURIComponent(coverKey)}`;
        }
      } catch (err) {
        console.warn("Extract embedded cover error:", err);
      }

      await env.R2_BUCKET.put(storageKey, buffer, {
        httpMetadata: { contentType: file.type || "audio/mpeg" },
        customMetadata: {
          name: parsed.title,
          artist: parsed.artist || "随心漫游",
          hash: hashHex,
          pic: extractedPicUrl,
        },
      });

      // 同步轻量索引
      const metaMap = await loadMusicMetadata(env);
      metaMap[storageKey] = {
        name: parsed.title,
        artist: parsed.artist || "随心漫游",
        quality: detectAudioQuality(storageKey, buffer.byteLength, file.type),
        hash: hashHex,
        pic: extractedPicUrl,
      };
      await saveMusicMetadata(env, metaMap);

      return c.json({
        success: true,
        key: storageKey,
        url: `${origin}/api/blob/${encodeURIComponent(storageKey)}`,
        name: parsed.title,
        pic: extractedPicUrl,
        hash: hashHex,
        size: buffer.byteLength,
      });
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  });

  // 8. 重命名 R2 中存储的音频元数据 (秒级更新轻量索引，零超时)
  app.post("/rename-r2", async (c: AppContext) => {
    const admin = c.get("admin");
    const env = c.get("env");

    if (!admin) {
      return c.text("Forbidden", 403);
    }

    if (!env.R2_BUCKET) {
      return c.json({ error: "R2 bucket is not configured" }, 400);
    }

    try {
      const { key, newName } = await c.req.json();
      if (!key || !newName) {
        return c.json({ error: "Missing key or newName" }, 400);
      }

      const metaMap = await loadMusicMetadata(env);
      metaMap[key] = {
        ...(metaMap[key] || {}),
        name: newName.trim(),
      };
      await saveMusicMetadata(env, metaMap);

      return c.json({ success: true, newName });
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  });

  // 9. 更新/置换 R2 音频封面元数据 (秒级更新轻量索引，彻底告别 40MB 重传超时，永不丢失)
  app.post("/update-cover-r2", async (c: AppContext) => {
    const admin = c.get("admin");
    const env = c.get("env");

    if (!admin) {
      return c.text("Forbidden", 403);
    }

    if (!env.R2_BUCKET) {
      return c.json({ error: "R2 bucket is not configured" }, 400);
    }

    try {
      const { key, pic } = await c.req.json();
      if (!key) {
        return c.json({ error: "Missing key" }, 400);
      }

      let finalPic = (pic || "").trim();
      const origin = new URL(c.req.url).origin;

      // 如果是外部网络图片（网易云、QQ音乐等），自动由 Worker 后端拉取转存至 R2，彻底消灭防盗链 403 与图片撕裂
      if (finalPic.startsWith("http://") || finalPic.startsWith("https://")) {
        if (!finalPic.includes("/api/blob/")) {
          finalPic = await persistCoverImageToR2(env, finalPic, key, origin);
        }
      }

      const metaMap = await loadMusicMetadata(env);
      metaMap[key] = {
        ...(metaMap[key] || {}),
        pic: finalPic,
      };
      await saveMusicMetadata(env, metaMap);

      return c.json({ success: true, key, pic: finalPic });
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  });

  // 10. 音频元数据封面深度嗅探与补全（优先从文件头提取内嵌封面，无内嵌才通知前端联网检索）
  app.post("/auto-cover", async (c: AppContext) => {
    const admin = c.get("admin");
    const env = c.get("env");

    if (!admin) return c.text("Forbidden", 403);
    if (!env.R2_BUCKET) return c.json({ error: "R2 bucket is not configured" }, 400);

    try {
      const { key } = await c.req.json();
      if (!key) return c.json({ error: "Missing key" }, 400);

      // 读取音频文件前 2MB 数据提取 ID3 / FLAC PICTURE 标签
      const obj = await env.R2_BUCKET.get(key, {
        range: { offset: 0, length: 2 * 1024 * 1024 },
      });
      if (!obj) return c.json({ found: false, error: "File not found" });

      const headBuffer = await obj.arrayBuffer();
      const coverObj = extractAudioCover(headBuffer);

      if (coverObj) {
        const origin = new URL(c.req.url).origin;
        const ext = coverObj.mime.includes("png") ? "png" : "jpg";
        const safeBase = key.replace(/^music\//, "").replace(/[^\w\u4e00-\u9fa5\-]/g, "_").slice(0, 32);
        const coverKey = `music/covers/${safeBase}_${crypto.randomUUID().slice(0, 6)}.${ext}`;

        await env.R2_BUCKET.put(coverKey, coverObj.data, {
          httpMetadata: { contentType: coverObj.mime },
        });

        const picUrl = `${origin}/api/blob/${encodeURIComponent(coverKey)}`;

        // 更新索引
        const metaMap = await loadMusicMetadata(env);
        metaMap[key] = {
          ...(metaMap[key] || {}),
          pic: picUrl,
        };
        await saveMusicMetadata(env, metaMap);

        return c.json({ found: true, source: "embedded", pic: picUrl });
      }

      return c.json({ found: false, reason: "no_embedded_cover" });
    } catch (e: any) {
      return c.json({ found: false, error: e.message });
    }
  });

  return app;
}
