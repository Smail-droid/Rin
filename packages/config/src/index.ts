import type { AIConfig } from "@rin/api";

export const WEBHOOK_URL_KEY = "WEBHOOK_URL";

export const CLIENT_CONFIG_DEFAULTS = new Map(
  Object.entries({
    "cache.enabled": false,
    "counter.enabled": true,
    "friend_apply_enable": true,
    "header.behavior": "fixed",
    "header.layout": "classic",
    "header.nav_font_size": 15,
    "header.nav_gap": 12,
    "header.nav_organic_tilt": true,
    "feed.layout": "list",
    "feed.card_variant": "default",
    "storage.allow_public_upload": false,
    "storage.gallery_show_in_nav": false,
    "theme.color": "#d87a90",
    "theme.secondary_color": "#e7a1b0",
    "theme.opacity": 100,
    "theme.font_family": "sans",
    "theme.font_size": 16,
    "theme.title_font": "serif",
    "theme.title_effect": "clean",
    "theme.preset": "sakura_paper",
    "theme.ambience": "none",
    "theme.custom_color_enabled": false,
    "theme.wallpaper": "none",
    "theme.wallpaper_opacity": 35,
    "theme.custom_cursor": true,
    "theme.reading_progress": true,
    "gallery.tilt_degree": 1.8,
    "atelier.about_icon": "ri-user-smile-line",
    "atelier.title_style": "aurora_flow",
    "atelier.hashtags_title_style": "aurora_flow",
    "atelier.timeline_title_style": "aurora_flow",
    "atelier.moments_title_style": "aurora_flow",
    "atelier.friends_title_style": "aurora_flow",
    "atelier.title_color": "",
    "atelier.title_custom_color_enabled": false,
    "atelier.timeline_icon": "ri-time-line",
    "atelier.moments_icon": "ri-chat-heart-line",
    "atelier.friends_icon": "ri-planet-line",
    "atelier.search_icon": "ri-search-line",
    "atelier.deck_icon": "ri-camera-lens-line",
    "gallery.padding": 24,
    "gallery.columns": "auto",
    "gallery.align": "center",
    "gallery.card_size": "medium",
    "gallery.card_max_width": 380,
    "gallery.card_gap": 24,
    "gallery.homepage_tags_config": "",
    "comment.enabled": true,
    "login.enabled": true,
    "friends.categories": JSON.stringify(["博客", "主机", "探针", "工具", "社区", "灵感"]),
    "site.name": "Rin",
    "site.description": "A lightweight personal blogging system",
    "site.avatar": "",
    "site.page_size": 5,
  }),
);

export const SERVER_CONFIG_DEFAULTS = new Map(
  Object.entries({
    friend_apply_auto_accept: false,
    friend_crontab: true,
    friend_ua: "Rin-Check/0.1.0",
    "webhook.method": "POST",
    "webhook.content_type": "application/json",
    "webhook.headers": "{}",
    "webhook.body_template": "{\"content\":\"{{message}}\"}",
  }),
);

export const CLIENT_CONFIG_ENV_DEFAULTS: Record<string, string> = {
  "site.name": "NAME",
  "site.description": "DESCRIPTION",
  "site.avatar": "AVATAR",
  "site.page_size": "PAGE_SIZE",
};

export const AI_CONFIG_PREFIX = "ai_summary.";

export const DEFAULT_PROMPT_TECH =
  "你是一位顶级技术架构师与教程提炼专家。请对输入的笔记、对话或技术内容进行深度技术提炼：\n1. 明确操作目标与运行环境条件；\n2. 提炼核心执行命令与配置文件（关键命令必须使用 ```bash 或对应语言代码块完整包裹）；\n3. 提炼环境依赖、关键避坑排错要点与常见报错解决步骤；\n4. 总结最终的验证测试命令，保持逻辑严密，杜绝一切空洞废话。";

export const DEFAULT_PROMPT_FORMAT =
  "你是一位资深技术博客排版与内容编辑专家。请对输入文章进行内容排版与结构化梳理：\n1. 规范标题层级结构（从二级标题 ## 开始，建议搭配贴切 Emoji，如 ## • 📖 项目简介，层级清晰递进，便于侧边导览牌提取）；\n2. 凡涉及配置项、环境变量、规则参数、指标比对或状态核对等内容，必须使用规整的 Markdown 结构化表格呈现（包含：参数项、配置值/建议状态、说明三列）；\n3. 规范中英文混排空格（盘古之白）、标点符号及专有名词大小写；\n4. 重点检查并修复所有 ```bash 或其它语言代码块的开闭包裹，杜绝溢出与未闭合；\n5. 提炼核心技术要点，保持段落呼吸留白，输出排版规整、阅读体验极佳的完整 Markdown 正文。";

export const DEFAULT_AI_SYSTEM_PROMPT =
  "你是一位资深博客内容提炼助手。请为文章提炼一段精炼、自然、通顺的导读内容：\n1. 严格以“导读：”开头（例如：导读：本文系统介绍...）；\n2. 字数严格控制在 80~120 字之间，仅输出单段纯文本，严禁包含标题、序号或项目符号；\n3. 首句禁止出现“本文介绍了”、“作者阐述了”等套话，直接切入核心背景、痛点与最终解决结论；\n4. 严格忠于原文，提炼具体方案与终极效果，绝不添加未提及的信息。";

export const DEFAULT_PROMPT_SUMMARY = DEFAULT_AI_SYSTEM_PROMPT;

export const DEFAULT_PROMPT_FRIEND_REFINE =
  "你是一个专业的画廊博客与站群知识库中文编辑官。请根据提供的网页实时信息与站点资料，为该站点生成一段【12到36个汉字之间】的精炼一句话简体中文简介。\n要求：\n1. 必须 100% 使用简体中文：即使目标站点是英文官网、GitHub 开源项目或海外工具站，也必须翻译并概括为地道自然的简体中文，严禁直接返回英文整句（常见专有名词缩写如 GitHub、Docker、API、VPS 可保留并配中文说明）；\n2. 准确说明该网页/站点的实际作用、提供什么服务或分享什么内容，单行纯文本直接说清核心定位；\n3. 严禁空洞抒情套话（如“欢迎访问”“记录美好生活”），严禁任何引号、星号、前缀（如“简介：”）、感叹号或换行；\n4. 若提供了上一版旧简介或属于第 2 次及以上重新提炼，请务必换一个更清晰、更具体或更能体现页面实际用途的角度重写，严禁原样复读旧简介。";

export const DEFAULT_PIPELINE_STAGES = ["tech", "format", "summary"] as const;

export const SENSITIVE_SERVER_CONFIG_FIELDS = [
  `${AI_CONFIG_PREFIX}api_key`,
  "seo.baidu_token",
] as const;

export const AI_CONFIG_KEYS = [
  `${AI_CONFIG_PREFIX}enabled`,
  `${AI_CONFIG_PREFIX}provider`,
  `${AI_CONFIG_PREFIX}model`,
  `${AI_CONFIG_PREFIX}api_key`,
  `${AI_CONFIG_PREFIX}api_url`,
  `${AI_CONFIG_PREFIX}system_prompt`,
  `${AI_CONFIG_PREFIX}pipeline_stages`,
  `${AI_CONFIG_PREFIX}prompt_tech`,
  `${AI_CONFIG_PREFIX}prompt_format`,
  `${AI_CONFIG_PREFIX}prompt_summary`,
  `${AI_CONFIG_PREFIX}prompt_friend`,
  `${AI_CONFIG_PREFIX}prompt_presets`,
] as const;

export const DEFAULT_AI_PROMPT_PRESETS = [
  {
    id: "summary",
    name: "精炼摘要 (默认)",
    description: "凝练生动的核心要点摘要，适于文章卡片预览",
    prompt: DEFAULT_AI_SYSTEM_PROMPT,
  },
  {
    id: "structure",
    name: "文章内容直接排版整理",
    description: "结构化梳理文章层次、规范中英排版、修复代码块包裹",
    prompt:
      "你是一位资深博客排版与内容编辑专家。请对输入文章进行内容排版与结构优化：\n1. 规范标题层级结构（从二级标题开始，层级清晰递进）；\n2. 规范中英文混排空格、标点符号及专有名词大小写；\n3. 提取并高亮核心技术要点，保持段落呼吸留白；\n4. 重点检查并修复所有 ```bash 或其它语言代码块的开闭包裹，杜绝溢出与未闭合；\n5. 输出格式规整、阅读体验极佳的完整 Markdown。",
  },
  {
    id: "tech_tutorial",
    name: "技术教程与命令提炼",
    description: "提炼核心命令行步骤、环境配置与避坑指南",
    prompt:
      "你是一位资深技术布道师与架构师。请将输入文章整理提炼为高质量的技术实战速查手册：\n1. 明确目标与适用环境；\n2. 提取核心操作命令与配置文件（使用 ```bash 等代码块清晰包裹）；\n3. 提炼关键避坑要点与常见报错排查步骤；\n4. 总结最终验证测试命令。",
  },
];

export const DEFAULT_AI_CONFIG: AIConfig = {
  enabled: false,
  provider: "openai",
  model: "gpt-4o-mini",
  api_key: "",
  api_url: "https://api.openai.com/v1",
  system_prompt: "",
  pipeline_stages: "tech,format,summary",
  prompt_tech: DEFAULT_PROMPT_TECH,
  prompt_format: DEFAULT_PROMPT_FORMAT,
  prompt_summary: DEFAULT_PROMPT_SUMMARY,
  prompt_friend: DEFAULT_PROMPT_FRIEND_REFINE,
  prompt_presets: "",
};

export class ConfigWrapper {
  config: Record<string, unknown>;
  defaultConfig: Map<string, unknown>;

  constructor(config: Record<string, unknown>, defaultConfig: Map<string, unknown>) {
    this.config = config;
    this.defaultConfig = defaultConfig;
  }

  get<T>(key: string) {
    const value = this.config[key];
    if (value !== undefined && value !== "") {
      return value as T;
    }
    if (this.defaultConfig.has(key)) {
      return this.defaultConfig.get(key) as T;
    }
    return undefined;
  }

  default<T>(key: string) {
    return this.defaultConfig.get(key) as T;
  }

  getBoolean(key: string) {
    const value = this.get<unknown>(key);

    if (typeof value === "boolean") {
      return value;
    }

    if (typeof value === "string") {
      const normalizedValue = value.trim().toLowerCase();

      if (normalizedValue === "true") {
        return true;
      }

      if (normalizedValue === "false") {
        return false;
      }
    }

    if (typeof value === "number") {
      return value !== 0;
    }

    return Boolean(value);
  }
}
