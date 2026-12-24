import type { MusicTrack } from "../components/music-player/types";
import { getAuthToken } from "../utils/auth";

export type ResolvedMusicTrack = MusicTrack & { quality?: string };

export interface GdSearchResultItem {
  id: string | number;
  name: string;
  artist: string[] | string;
  album?: string;
  pic_id?: string | number;
  lyric_id?: string | number;
  source: string;
  br?: number;
  quality?: string;
}

export interface SongUrlMeta {
  url: string;
  br?: number;
  size?: number;
  quality?: string;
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

/**
 * 将中文曲名/歌手/专辑中的繁体汉字转换为简体中文（保留日文假名与韩文曲目原貌）
 */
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

/**
 * 生成用于搜索匹配与跨源去重的标准化文本（转简体 + 小写 + 标点/空白归一化）
 */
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

export function normalizeBitrateKbps(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return undefined;
    return raw > 10000 ? Math.round(raw / 1000) : Math.round(raw);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const match = trimmed.match(/(\d+(?:\.\d+)?)/);
    if (!match) return undefined;
    const num = Number(match[1]);
    if (!Number.isFinite(num) || num <= 0) return undefined;
    return num > 10000 ? Math.round(num / 1000) : Math.round(num);
  }
  return undefined;
}

/**
 * 根据返回的 url / br / maxbr / bitrate / size / quality / flac 标识解析音质标签
 */
export function detectMusicQualityLabel(input: {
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

function getQualityRankBonus(quality?: string): number {
  if (!quality) return 0;
  const upper = quality.toUpperCase();
  if (upper === "FLAC" || upper === "WAV" || upper === "HI-RES") return 3;
  if (upper === "320K" || upper === "HQ") return 2;
  if (upper === "192K") return 1;
  return 0;
}

/**
 * 计算单条搜索结果的相关度与原唱优先级综合得分
 */
export function scoreMusicSearchResult(item: GdSearchResultItem, kw: string): number {
  const q = normalizeCjkForSearch(kw);
  const name = normalizeCjkForSearch(item.name || "");
  const artistRaw = Array.isArray(item.artist) ? item.artist.join(" / ") : String(item.artist || "");
  const artist = normalizeCjkForSearch(artistRaw);
  const album = normalizeCjkForSearch(item.album || "");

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

  // 非原唱/翻唱/DJ/加速/伴奏/Live 降权（除非用户主动检索这些关键词）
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
    const hasBrackets = /[()\[\]]/.test(name);
    originalityAdjustment += hasBrackets ? 8 : 20;
  }

  const srcKey = String(item.source || "").toLowerCase();
  const sourceScore = SOURCE_PRIORITY_SCORE[srcKey] ?? 0;
  const qualityScore = getQualityRankBonus(item.quality);

  return relevanceScore + originalityAdjustment + sourceScore + qualityScore;
}

/**
 * 搜索结果按原唱优先级、官源可信度、繁简归一化与相关度综合排序
 */
export function sortSearchResultsByRelevance(
  items: GdSearchResultItem[],
  kw: string,
): GdSearchResultItem[] {
  const q = normalizeCjkForSearch(kw);
  if (!q) return items;
  return [...items].sort((a, b) => scoreMusicSearchResult(b, q) - scoreMusicSearchResult(a, q));
}

function buildSearchDedupKey(item: GdSearchResultItem): string {
  const artistStr = Array.isArray(item.artist) ? item.artist.join("/") : String(item.artist || "");
  const normName = normalizeCjkForSearch(item.name || "");
  const normArtist = normalizeCjkForSearch(artistStr)
    .replace(/\s*[/／、,&]+\s*/g, "/")
    .replace(/\s+/g, " ")
    .trim();
  return `${normName}::${normArtist}`;
}

export const GD_MUSIC_SOURCES = [
  { id: "all", name: "全网聚合 (并发检索)", stable: true },
  { id: "netease", name: "网易云音乐", stable: true },
  { id: "tencent", name: "QQ 音乐", stable: true },
  { id: "joox", name: "JOOX 音乐", stable: true },
  { id: "bilibili", name: "哔哩哔哩音频", stable: true },
  { id: "kuwo", name: "酷我音乐", stable: false },
  { id: "apple", name: "Apple Music", stable: false },
  { id: "spotify", name: "Spotify", stable: false },
] as const;

export class GdMusicService {
  private baseEndpoint: string;

  constructor(endpoint = "https://music-api.gdstudio.xyz/api.php") {
    this.baseEndpoint = endpoint || "https://music-api.gdstudio.xyz/api.php";
  }

  setEndpoint(endpoint: string) {
    if (endpoint) {
      this.baseEndpoint = endpoint;
    }
  }

  /**
   * 搜索歌曲列表 (全网聚合模式下并发请求各活跃平台、繁简归一去重并原唱置顶)
   */
  async search(keyword: string, source = "all", page = 1, count = 20): Promise<GdSearchResultItem[]> {
    if (source === "all") {
      const activeSources = ["netease", "tencent", "joox", "bilibili"];
      const fetchList = activeSources.map((src) => {
        const perSourceCount =
          src === "bilibili" ? Math.min(4, Math.max(2, Math.ceil(count / 4))) : Math.ceil(count / 2);
        return this.searchSingleSource(keyword, src, page, perSourceCount);
      });
      const settled = await Promise.allSettled(fetchList);
      const deduped = new Map<string, { item: GdSearchResultItem; score: number }>();

      for (const res of settled) {
        if (res.status === "fulfilled" && Array.isArray(res.value)) {
          for (const item of res.value) {
            const key = buildSearchDedupKey(item);
            const score = scoreMusicSearchResult(item, keyword);
            const existing = deduped.get(key);
            if (!existing || score > existing.score) {
              deduped.set(key, { item, score });
            }
          }
        }
      }
      return Array.from(deduped.values())
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.item);
    }

    return this.searchSingleSource(keyword, source, page, count);
  }

  private async searchSingleSource(keyword: string, source: string, page: number, count: number): Promise<GdSearchResultItem[]> {
    const q = new URLSearchParams({
      types: "search",
      source,
      name: keyword,
      pages: String(page),
      count: String(count),
    });

    // 1. 优先走同源 Worker 边缘代理 (彻底消灭浏览器跨域 CORS 拦截与 net::ERR_FAILED 红色报错)
    try {
      const fallbackUrl = `/api/music/search?${q.toString()}`;
      const resp = await fetch(fallbackUrl);
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data)) {
          return this.normalizeResults(data, source);
        }
      }
    } catch (err) {
      console.warn(`[GdMusicService] Proxy search for source ${source} failed:`, err);
    }

    // 2. 独立调试兜底
    if (this.baseEndpoint && !this.baseEndpoint.startsWith("/")) {
      try {
        const resp = await fetch(`${this.baseEndpoint}?${q.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data)) {
            return this.normalizeResults(data, source);
          }
        }
      } catch (e) {
        console.warn(`[GdMusicService] Direct search for source ${source} failed:`, e);
      }
    }
    return [];
  }

  private normalizeResults(data: any[], source: string): GdSearchResultItem[] {
    return data.map((item) => {
      const rawName = toSimplifiedMusicText(String(item.name || "未知曲目"));
      const rawArtist = Array.isArray(item.artist)
        ? item.artist.map((a: unknown) => toSimplifiedMusicText(String(a || ""))).filter(Boolean).join(" / ") || "群星"
        : toSimplifiedMusicText(String(item.artist || "群星"));
      const rawAlbum = item.album ? toSimplifiedMusicText(String(item.album)) : "";
      const br = normalizeBitrateKbps(item.br ?? item.maxbr ?? item.bitrate);
      const quality = detectMusicQualityLabel({
        br: item.br,
        maxbr: item.maxbr,
        bitrate: item.bitrate,
        size: item.size,
        quality: item.quality,
        flac: item.flac,
      });

      return {
        id: item.id,
        name: rawName,
        artist: rawArtist,
        album: rawAlbum,
        pic_id: item.pic_id,
        lyric_id: item.lyric_id || item.id,
        source: item.source || source,
        ...(br !== undefined ? { br } : {}),
        ...(quality ? { quality } : {}),
      };
    });
  }

  private parseSongUrlPayload(raw: unknown, requestedBr: number): SongUrlMeta | null {
    if (!raw || typeof raw !== "object") return null;
    const data = raw as {
      url?: unknown;
      br?: unknown;
      bitrate?: unknown;
      size?: unknown;
      quality?: unknown;
    };
    const url = typeof data.url === "string" ? data.url.trim() : "";
    if (!url) return null;

    const parsedBr = normalizeBitrateKbps(data.br ?? data.bitrate);
    const size = typeof data.size === "number" && data.size > 0 ? data.size : undefined;
    const quality = detectMusicQualityLabel({
      url,
      br: data.br ?? data.bitrate,
      size: data.size,
      quality: data.quality,
      requestedBr,
    });
    return {
      url,
      ...(parsedBr !== undefined ? { br: parsedBr } : {}),
      ...(size !== undefined ? { size } : {}),
      ...(quality ? { quality } : {}),
    };
  }

  private async fetchSongUrlOnce(
    id: string | number,
    source: string,
    br: number,
  ): Promise<SongUrlMeta | null> {
    const q = new URLSearchParams({
      types: "url",
      source,
      id: String(id),
      br: String(br),
    });

    try {
      const fallbackUrl = `/api/music/song?${q.toString()}`;
      const resp = await fetch(fallbackUrl);
      if (resp.ok) {
        const parsed = this.parseSongUrlPayload(await resp.json(), br);
        if (parsed) return parsed;
      }
    } catch (err) {
      console.warn(`[GdMusicService] Proxy song URL failed (${source}/${id}):`, err);
    }

    if (this.baseEndpoint && !this.baseEndpoint.startsWith("/")) {
      try {
        const resp = await fetch(`${this.baseEndpoint}?${q.toString()}`);
        if (resp.ok) {
          const parsed = this.parseSongUrlPayload(await resp.json(), br);
          if (parsed) return parsed;
        }
      } catch (err) {
        console.warn(`[GdMusicService] Direct song URL failed (${source}/${id}):`, err);
      }
    }

    return null;
  }

  /**
   * 获取音频真实播放直链及音质元数据（默认无损 999 优先，自动降级 320 -> 128）
   */
  async getSongUrlWithMeta(
    id: string | number,
    source = "netease",
    br = 999,
  ): Promise<SongUrlMeta> {
    const candidates = br >= 700 ? [br, 320, 128] : br >= 300 ? [br, 128] : [br];
    const uniqueBitrates = Array.from(new Set(candidates));

    for (const candidateBr of uniqueBitrates) {
      const meta = await this.fetchSongUrlOnce(id, source, candidateBr);
      if (meta?.url) {
        return meta;
      }
    }

    return { url: "" };
  }

  /**
   * 获取音频真实播放直链 (带边缘 Worker 自动兜底)
   */
  async getSongUrl(id: string | number, source = "netease", br = 320): Promise<string> {
    const meta = await this.getSongUrlWithMeta(id, source, br);
    return meta.url;
  }

  /**
   * 获取专辑封面高清大图
   */
  async getSongPic(picId: string | number, source = "netease", size = 300): Promise<string> {
    if (!picId) return "";
    const q = new URLSearchParams({
      types: "pic",
      source,
      id: String(picId),
      size: String(size),
    });

    try {
      const resp = await fetch(`/api/music/pic?${q.toString()}`);
      if (resp.ok) {
        const data = (await resp.json()) as { url?: string };
        if (data?.url) return data.url;
      }
    } catch (err) {
      console.warn(`[GdMusicService] Proxy song pic failed (${source}/${picId}):`, err);
    }

    if (this.baseEndpoint && !this.baseEndpoint.startsWith("/")) {
      try {
        const resp = await fetch(`${this.baseEndpoint}?${q.toString()}`);
        if (resp.ok) {
          const data = (await resp.json()) as { url?: string };
          if (data?.url) return data.url;
        }
      } catch (err) {
        console.warn(`[GdMusicService] Direct song pic failed (${source}/${picId}):`, err);
      }
    }

    return "";
  }

  /**
   * 获取歌词 (LRC 格式)
   */
  async getSongLyric(lyricId: string | number, source = "netease"): Promise<string> {
    if (!lyricId) return "";
    const q = new URLSearchParams({
      types: "lyric",
      source,
      id: String(lyricId),
    });

    try {
      const resp = await fetch(`/api/music/lyric?${q.toString()}`);
      if (resp.ok) {
        const data = (await resp.json()) as { lyric?: string };
        if (data?.lyric) return data.lyric;
      }
    } catch (err) {
      console.warn(`[GdMusicService] Proxy song lyric failed (${source}/${lyricId}):`, err);
    }

    if (this.baseEndpoint && !this.baseEndpoint.startsWith("/")) {
      try {
        const resp = await fetch(`${this.baseEndpoint}?${q.toString()}`);
        if (resp.ok) {
          const data = (await resp.json()) as { lyric?: string };
          if (data?.lyric) return data.lyric;
        }
      } catch (err) {
        console.warn(`[GdMusicService] Direct song lyric failed (${source}/${lyricId}):`, err);
      }
    }

    return "";
  }

  /**
   * 将搜索结果单曲解析为可以直接在播放器中播放的完整 Track 对象（优先尝试无损 999 -> 320 -> 128）
   */
  async resolveTrack(item: GdSearchResultItem, br = 999): Promise<ResolvedMusicTrack | null> {
    const [urlRes, picRes, lyricRes] = await Promise.allSettled([
      this.getSongUrlWithMeta(item.id, item.source, br),
      item.pic_id ? this.getSongPic(item.pic_id, item.source, 300) : Promise.resolve(""),
      item.lyric_id ? this.getSongLyric(item.lyric_id, item.source) : Promise.resolve(""),
    ]);

    const urlMeta = urlRes.status === "fulfilled" ? urlRes.value : { url: "" };
    if (!urlMeta.url) return null;

    const pic = picRes.status === "fulfilled" ? picRes.value : "";
    const lyric = lyricRes.status === "fulfilled" ? lyricRes.value : "";
    const artistRaw = Array.isArray(item.artist) ? item.artist.join(" / ") : String(item.artist || "群星");
    const artist = toSimplifiedMusicText(artistRaw);
    const name = toSimplifiedMusicText(item.name);
    const album = item.album ? toSimplifiedMusicText(item.album) : item.album;
    const quality = urlMeta.quality || item.quality;

    return {
      id: `gd_${item.source}_${item.id}`,
      name,
      artist,
      album,
      url: urlMeta.url,
      pic,
      lyric,
      source: "gdstudio",
      sourceName: item.source.toUpperCase(),
      ...(quality ? { quality } : {}),
    };
  }

  /**
   * 解析单曲并支持跨音源自动降级检索（优先官方音乐库，剔除翻唱杂源）
   */
  async resolveTrackWithFallback(
    item: GdSearchResultItem,
    br = 999,
  ): Promise<{ track: ResolvedMusicTrack | null; fallbackSource?: string }> {
    const directTrack = await this.resolveTrack(item, br);
    if (directTrack && directTrack.url) {
      return { track: directTrack };
    }

    // 若当前音源解析失败/受限，按官方曲库优先顺序搜索其他活跃源 (netease, tencent, joox, bilibili)
    const fallbackSources = ["netease", "tencent", "joox", "bilibili"].filter((s) => s !== item.source);
    const artistStr = Array.isArray(item.artist) ? item.artist[0] : item.artist;
    const query = `${item.name} ${artistStr || ""}`.trim();
    const normalizedItemName = normalizeCjkForSearch(item.name);

    for (const src of fallbackSources) {
      try {
        const candidates = await this.searchSingleSource(query, src, 1, 5);
        if (candidates.length > 0) {
          const ranked = sortSearchResultsByRelevance(candidates, query);
          const matched =
            ranked.find((c) => normalizeCjkForSearch(c.name).includes(normalizedItemName)) || ranked[0];
          const fallbackTrack = await this.resolveTrack(matched, br);
          if (fallbackTrack && fallbackTrack.url) {
            return {
              track: {
                ...fallbackTrack,
                name: toSimplifiedMusicText(item.name),
                sourceName: `${src.toUpperCase()} (自动降级)`,
              },
              fallbackSource: src,
            };
          }
        }
      } catch (err) {
        console.warn(`[GdMusicService] Fallback resolution failed for source ${src}:`, err);
      }
    }

    return { track: null };
  }

  /**
   * 多源并发检索并核验可用性，自动去重与剔除失效/翻唱杂源
   */
  async deepScanAndVerify(
    keyword: string,
    source = "all",
    maxPages = 3,
    onProgress?: (totalFound: number, verified: number, excluded: number) => void
  ): Promise<{ validTracks: ResolvedMusicTrack[]; excludedCount: number }> {
    const dedupedCandidates = new Map<string, { item: GdSearchResultItem; score: number }>();

    // 1. 多页并发检索聚合
    const pagePromises = Array.from({ length: maxPages }, (_, i) => i + 1).map((page) =>
      this.search(keyword, source, page, 25)
    );
    const pageSettled = await Promise.allSettled(pagePromises);

    for (const res of pageSettled) {
      if (res.status === "fulfilled" && Array.isArray(res.value)) {
        for (const item of res.value) {
          const key = buildSearchDedupKey(item);
          const score = scoreMusicSearchResult(item, keyword);
          const existing = dedupedCandidates.get(key);
          if (!existing || score > existing.score) {
            dedupedCandidates.set(key, { item, score });
          }
        }
      }
    }

    const candidateItems = Array.from(dedupedCandidates.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);

    // 2. 并发探测并排除受限曲目 (分批并发，兼顾速度与防频控)
    const validTracks: ResolvedMusicTrack[] = [];
    let excludedCount = 0;
    const batchSize = 4;

    for (let i = 0; i < candidateItems.length; i += batchSize) {
      const batch = candidateItems.slice(i, i + batchSize);
      const probePromises = batch.map((item) => this.resolveTrackWithFallback(item, 999));
      const settled = await Promise.allSettled(probePromises);

      settled.forEach((pRes) => {
        if (pRes.status === "fulfilled" && pRes.value.track && pRes.value.track.url) {
          validTracks.push(pRes.value.track);
        } else {
          excludedCount++;
        }
      });

      if (onProgress) {
        onProgress(candidateItems.length, validTracks.length, excludedCount);
      }
    }

    return { validTracks, excludedCount };
  }
}

/**
 * 自动从 OpenList 挂载端点扫描音频文件并转换为播放列表格式
 */
export async function syncOpenListFiles(openlistMusicUrl: string): Promise<MusicTrack[]> {
  if (!openlistMusicUrl || !openlistMusicUrl.startsWith("http")) return [];
  try {
    const parsed = new URL(openlistMusicUrl);
    const origin = parsed.origin;
    let path = parsed.pathname.replace(/\/+$/, "");
    if (!path) path = "/";

    const res = await fetch(`${origin}/api/fs/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path,
        password: "",
        page: 1,
        per_page: 200,
        refresh: true,
      }),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { code?: number; data?: { content?: unknown[] } };
    if (json.code !== 200 || !json.data?.content || !Array.isArray(json.data.content)) return [];

    const audioExtensions = /\.(mp3|flac|wav|m4a|aac|ogg|opus)$/i;
    const audioFiles = json.data.content.filter((f: any) => !f.is_dir && audioExtensions.test(f.name));

    return audioFiles.map((file: any) => {
      const cleanName = file.name.replace(audioExtensions, "");
      const parts = cleanName.split("-").map((s: string) => s.trim());
      const artist = parts.length > 1 ? parts[0] : "音廊原声";
      const songName = parts.length > 1 ? parts.slice(1).join("-") : parts[0];
      const directUrl = `${origin}/d${path}/${encodeURIComponent(file.name)}`;

      return {
        id: `openlist_${file.name}_${file.size || Date.now()}`,
        name: songName,
        artist,
        album: "OpenList 音频库",
        url: directUrl,
        pic: file.thumb || "",
        source: "openlist",
        sourceName: "OpenList",
        group: "OpenList 曲库",
      };
    });
  } catch (e) {
    console.warn("OpenList sync error:", e);
    return [];
  }
}

export type PersistTrackResult =
  | { ok: true; url: string; pic?: string }
  | { ok: false; status: number; message: string };

/**
 * 将第三方临时音频直链高速转存至本站 Cloudflare R2 存储桶，获取永久 HTTPS 直链
 */
export async function persistTrackToR2(track: {
  url: string;
  trackId: string | number;
  name: string;
  pic?: string;
  artist?: string;
}): Promise<PersistTrackResult> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/persist-r2", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(track),
    });
    if (!resp.ok) {
      let message = `HTTP ${resp.status}`;
      try {
        const rawText = typeof resp.text === "function" ? await resp.text() : "";
        if (rawText) {
          try {
            const parsed = JSON.parse(rawText) as { error?: unknown; message?: unknown };
            const extracted =
              typeof parsed.error === "string" && parsed.error.trim()
                ? parsed.error.trim()
                : typeof parsed.message === "string" && parsed.message.trim()
                ? parsed.message.trim()
                : "";
            message = extracted || rawText.trim() || message;
          } catch (parseErr) {
            console.warn("[persistTrackToR2] Non-JSON error body:", parseErr);
            message = rawText.trim() || message;
          }
        } else if (typeof resp.json === "function") {
          const parsed = (await resp.json()) as { error?: unknown; message?: unknown };
          const extracted =
            typeof parsed?.error === "string" && parsed.error.trim()
              ? parsed.error.trim()
              : typeof parsed?.message === "string" && parsed.message.trim()
              ? parsed.message.trim()
              : "";
          if (extracted) message = extracted;
        }
      } catch (readErr) {
        console.warn("[persistTrackToR2] Failed to read error response:", readErr);
      }
      console.warn("Persist to R2 failed:", resp.status, message);
      return { ok: false, status: resp.status, message };
    }
    const json = (await resp.json()) as { permanentUrl?: string; pic?: string; error?: string; message?: string };
    if (!json?.permanentUrl) {
      const message =
        (typeof json?.error === "string" && json.error.trim()) ||
        (typeof json?.message === "string" && json.message.trim()) ||
        "服务端未返回永久音频地址";
      console.warn("Persist to R2 missing permanentUrl:", message);
      return { ok: false, status: resp.status, message };
    }
    return { ok: true, url: json.permanentUrl, pic: json.pic || track.pic || "" };
  } catch (err) {
    console.warn("Persist to R2 failed:", err);
    return {
      ok: false,
      status: 0,
      message: err instanceof Error && err.message ? err.message : "网络请求失败",
    };
  }
}

/**
 * 从 Cloudflare R2 存储桶中删除已转存的音频文件
 */
export async function deleteR2Track(key: string): Promise<boolean> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch(`/api/music/persist-r2?key=${encodeURIComponent(key)}`, {
      method: "DELETE",
      credentials: "include",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    return resp.ok;
  } catch (err) {
    console.warn("[music-api] Delete R2 track failed:", err);
    return false;
  }
}

/**
 * 支持上传进度反馈与 AbortSignal 暂停/取消的原生 XMLHttpRequest 上传
 */
export interface UploadR2AudioProgressOptions {
  onProgress?: (loaded: number, total: number, percent: number) => void;
  signal?: AbortSignal;
}

export function uploadR2AudioFileWithProgress(
  file: File,
  options?: UploadR2AudioProgressOptions
): Promise<{ success: boolean; key?: string; url?: string; name?: string; error?: string }> {
  return new Promise((resolve) => {
    const token = getAuthToken() || "";
    const xhr = new XMLHttpRequest();

    if (options?.signal) {
      if (options.signal.aborted) {
        resolve({ success: false, error: "aborted" });
        return;
      }
      options.signal.addEventListener("abort", () => {
        xhr.abort();
        resolve({ success: false, error: "aborted" });
      });
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && options?.onProgress) {
        const percent = Math.min(100, Math.round((e.loaded / e.total) * 100));
        options.onProgress(e.loaded, e.total, percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText);
          resolve(json);
        } catch (err) {
          console.warn("[music-api] Upload R2 success response JSON parse failed:", err);
          resolve({ success: true });
        }
      } else {
        let err = `HTTP ${xhr.status}`;
        try {
          const json = JSON.parse(xhr.responseText);
          if (json.error) err = json.error;
        } catch (parseErr) {
          console.warn("[music-api] Upload R2 error response JSON parse failed:", parseErr);
          if (xhr.responseText?.trim()) {
            err = xhr.responseText.trim();
          }
        }
        resolve({ success: false, error: err });
      }
    };

    xhr.onerror = () => {
      resolve({ success: false, error: "网络传输异常" });
    };

    xhr.onabort = () => {
      resolve({ success: false, error: "aborted" });
    };

    const form = new FormData();
    form.append("file", file);

    xhr.open("POST", "/api/music/upload-r2", true);
    xhr.withCredentials = true;
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }
    xhr.send(form);
  });
}

/**
 * 重命名 R2 存储桶中的音频显示名称
 */
export async function renameR2Track(key: string, newName: string): Promise<boolean> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/rename-r2", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ key, newName }),
    });
    return resp.ok;
  } catch (err) {
    console.warn("[music-api] Rename R2 track failed:", err);
    return false;
  }
}

/**
 * 更新 R2 存储桶中音频的封面图片直链
 */
export async function updateR2TrackCover(key: string, pic: string): Promise<boolean> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/update-cover-r2", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ key, pic }),
    });
    return resp.ok;
  } catch (err) {
    console.warn("[music-api] Update R2 track cover failed:", err);
    return false;
  }
}

/**
 * 优先从 R2 原始音频文件中嗅探嵌入元数据封面，若无才联网匹配
 */
export async function sniffR2AudioCover(key: string): Promise<{ found: boolean; pic?: string; source?: string }> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/auto-cover", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ key }),
    });
    if (!resp.ok) return { found: false };
    return await resp.json();
  } catch (err) {
    console.warn("[music-api] Sniff R2 audio cover failed:", err);
    return { found: false };
  }
}

export interface R2MusicFileItem {
  key: string;
  fileName: string;
  displayName: string;
  artist?: string;
  pic?: string;
  quality?: string;
  size: number;
  uploaded: string;
  url: string;
  hash?: string;
  etag?: string;
}

/**
 * 极速计算音频文件的特征指纹哈希 (前256KB + 大小 + 尾256KB)，毫秒级完成，杜绝卡顿
 */
export async function computeAudioFingerprint(file: File): Promise<string> {
  try {
    const headSize = 256 * 1024;
    let chunks: Blob[];
    if (file.size <= headSize * 2) {
      chunks = [file];
    } else {
      const head = file.slice(0, headSize);
      const tail = file.slice(file.size - headSize);
      chunks = [head, tail];
    }
    const buffers = await Promise.all(chunks.map((c) => c.arrayBuffer()));
    const totalLength = buffers.reduce((acc, b) => acc + b.byteLength, 0) + 8;
    const combined = new Uint8Array(totalLength);
    let offset = 0;
    for (const buf of buffers) {
      combined.set(new Uint8Array(buf), offset);
      offset += buf.byteLength;
    }
    const view = new DataView(combined.buffer);
    view.setFloat64(offset, file.size);

    const hashBuffer = await crypto.subtle.digest("SHA-256", combined);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch (err) {
    console.warn("[music-api] Compute audio fingerprint failed, using fallback:", err);
    return `${file.size}_${file.name}`;
  }
}

/**
 * 获取 Cloudflare R2 存储桶中已持久化存储的全部音乐列表 (Navidrome 曲库视图)
 */
export async function fetchR2MusicFiles(): Promise<R2MusicFileItem[]> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/r2-files", {
      credentials: "include",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!resp.ok) {
      console.warn("Fetch R2 files failed with status:", resp.status);
      return [];
    }
    const json = (await resp.json()) as { files?: R2MusicFileItem[] };
    return json.files || [];
  } catch (e) {
    console.warn("Fetch R2 files exception:", e);
    return [];
  }
}

export interface R2StorageStats {
  configured: boolean;
  imageCount: number;
  imageBytes: number;
  musicCount: number;
  musicBytes: number;
  totalBytes: number;
  freeBytesLimit: number;
  remainingBytes: number;
}

/**
 * 获取 Cloudflare R2 容量与资产统计 (图片 vs 音乐，已用与剩余)
 */
export async function fetchR2StorageStats(): Promise<R2StorageStats | null> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/storage/stats", {
      credentials: "include",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch (err) {
    console.warn("[music-api] Fetch R2 storage stats failed:", err);
    return null;
  }
}

export const gdMusicService = new GdMusicService();
