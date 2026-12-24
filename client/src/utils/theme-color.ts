const DEFAULT_THEME_COLOR = "#fc466b";
export const DEFAULT_THEME_PRESET = "sakura_paper";
const DEFAULT_CALM_PRESET_ID = DEFAULT_THEME_PRESET;
const DEFAULT_CALM_PRIMARY_COLOR = "#a94b63";
const DEFAULT_CALM_SECONDARY_COLOR = "#e7a1b0";
const DEFAULT_SECONDARY_COLOR = "#ff85a1";
export const DEFAULT_THEME_OPACITY = 100;

export type TitleFont = "sans" | "serif" | "kai" | "mono";
export type TitleEffect = "clean" | "soft_glow" | "editorial_rule" | "tactile_ink" | "neon_prism";
export type ThemeFontFamily = TitleFont;

export interface ThemePreset {
  id: string;
  name: string;
  color: string;
  secondary?: string;
  previewBg: string;
  accent: string;
  description: string;
}

export interface MultiColorPalette {
  id: string;
  name: string;
  primary: string;
  primaryDark: string;
  secondary: string;
  accent: string;
  tintLight: string;
  surfaceLight: string;
  elevatedLight: string;
  inkLight: string;
  inkMutedLight: string;
  hairlineLight: string;
  tintDark: string;
  surfaceDark: string;
  elevatedDark: string;
  inkDark: string;
  inkMutedDark: string;
  hairlineDark: string;
  description: string;
}

export interface WallpaperPreset {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  previewStyle: {
    background?: string;
    backgroundColor?: string;
    backgroundImage?: string;
    backgroundSize?: string;
  };
}

export const TITLE_FONT_STACKS: Record<TitleFont, string> = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Roboto, Cantarell, sans-serif',
  serif: '"Noto Serif SC", "Source Han Serif CN", "Source Han Serif CN VF", "Songti SC", "STSong", serif',
  kai: '"LXGW WenKai", "LXGW WenKai Lite", "Kaiti SC", "STKaiti", "BiauKai", serif',
  mono: 'ui-monospace, SFMono-Regular, "Fira Code", Menlo, Monaco, Consolas, monospace',
};

export const TITLE_FONT_OPTIONS: Array<{ id: TitleFont; label: string; description: string }> = [
  { id: "serif", label: "思源宋体", description: "人文画廊刊物衬线" },
  { id: "kai", label: "霞鹜文楷", description: "温润手账楷书气息" },
  { id: "sans", label: "现代黑体", description: "利落几何无衬线" },
  { id: "mono", label: "极客等宽", description: "清晰索引编目等宽" },
];

export const TITLE_EFFECT_OPTIONS: Array<{ id: TitleEffect; label: string; description: string }> = [
  { id: "clean", label: "纯墨极简", description: "克制纯净，无多余装饰" },
  { id: "soft_glow", label: "柔和微光", description: "主题色轻盈光晕" },
  { id: "editorial_rule", label: "刊号细线", description: "舒展字距与主题底线" },
  { id: "tactile_ink", label: "复古压印", description: "纸面凹凸触觉立体墨感" },
  { id: "neon_prism", label: "霓虹棱镜", description: "双色主题流光渐变" },
];

/** 5 款清新轻量 CSS 背景纹理预设 */
export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: "none",
    name: "纯色留白",
    subtitle: "干净通透纯色画布",
    url: "none",
    previewStyle: { background: "#f8fafc" },
  },
  {
    id: "sakura-glow",
    name: "春日樱雾",
    subtitle: "粉白轻透微光",
    url: "radial-gradient(ellipse 75% 50% at 20% 0%, rgba(252, 70, 107, 0.12), transparent 68%), radial-gradient(ellipse 65% 45% at 85% 10%, rgba(255, 182, 193, 0.16), transparent 65%)",
    previewStyle: { background: "linear-gradient(135deg, #ffe4ec 0%, #fff5f7 60%, #ffffff 100%)" },
  },
  {
    id: "starry-nebula",
    name: "星空微澜",
    subtitle: "靛蓝紫霞轻雾",
    url: "radial-gradient(ellipse 75% 48% at 25% 0%, rgba(99, 102, 241, 0.13), transparent 68%), radial-gradient(circle 500px at 85% 15%, rgba(139, 92, 246, 0.11), transparent 62%)",
    previewStyle: { background: "linear-gradient(135deg, #e0e7ff 0%, #f3e8ff 60%, #ffffff 100%)" },
  },
  {
    id: "washi-dots",
    name: "手账点阵",
    subtitle: "极细纸面网格点",
    url: "radial-gradient(rgba(100, 116, 139, 0.2) 1px, transparent 1px)",
    previewStyle: {
      backgroundColor: "#f8fafc",
      backgroundImage: "radial-gradient(rgba(100, 116, 139, 0.34) 1px, transparent 1px)",
      backgroundSize: "8px 8px",
    },
  },
  {
    id: "morning-mist",
    name: "晴空薄荷",
    subtitle: "天蓝青岚呼吸感",
    url: "radial-gradient(ellipse 75% 50% at 18% 0%, rgba(14, 165, 233, 0.12), transparent 68%), radial-gradient(circle 500px at 85% 18%, rgba(20, 184, 166, 0.12), transparent 62%)",
    previewStyle: { background: "linear-gradient(135deg, #e0f2fe 0%, #ccfbf1 60%, #ffffff 100%)" },
  },
];

/** 多层语义协调主题色盘（Canvas / Surface / Elevated / Ink / Ink Muted / Hairline / Accent） */
export const MULTI_COLOR_PALETTES: MultiColorPalette[] = [
  {
    id: "sakura_paper",
    name: "樱雪纸墨",
    primary: "#A94B63",
    primaryDark: "#E48FA3",
    secondary: "#E7A1B0",
    accent: "#F4DCE2",
    tintLight: "#FDFBFC",
    surfaceLight: "#FFFFFF",
    elevatedLight: "#FFFFFF",
    inkLight: "#2D2628",
    inkMutedLight: "#6B5F63",
    hairlineLight: "#E8D5DB",
    tintDark: "#141215",
    surfaceDark: "#1C191D",
    elevatedDark: "#242026",
    inkDark: "#F4EFF1",
    inkMutedDark: "#A1989C",
    hairlineDark: "#352C31",
    description: "莫兰迪樱雪暖纸，低饱和温润画廊默认调性",
  },
  {
    id: "warm_wheat",
    name: "暖麦护眼",
    primary: "#B87A4B",
    primaryDark: "#DDA16E",
    secondary: "#D6A374",
    accent: "#F3E4D2",
    tintLight: "#FAF6EE",
    surfaceLight: "#FFFCF7",
    elevatedLight: "#FFFFFF",
    inkLight: "#2E2720",
    inkMutedLight: "#7B6E60",
    hairlineLight: "#E6DAC8",
    tintDark: "#151310",
    surfaceDark: "#1E1A16",
    elevatedDark: "#28231D",
    inkDark: "#F3EDE4",
    inkMutedDark: "#A89E92",
    hairlineDark: "#383028",
    description: "温润麦穗纸底与棕墨文字，长文阅读护眼舒适",
  },
  {
    id: "sakura",
    name: "经典蔷薇",
    primary: "#fc466b",
    primaryDark: "#fb6f8d",
    secondary: "#ff85a1",
    accent: "#ffd0da",
    tintLight: "#ffffff",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#262023",
    inkMutedLight: "#71686c",
    hairlineLight: "#ede4e7",
    tintDark: "#14151a",
    surfaceDark: "#1d1f27",
    elevatedDark: "#262933",
    inkDark: "#f5f1f3",
    inkMutedDark: "#a49ba0",
    hairlineDark: "#323542",
    description: "经典蔷薇樱粉，明快灵动",
  },
  {
    id: "aoi_sora",
    name: "和风青空",
    primary: "#0ea5e9",
    primaryDark: "#38bdf8",
    secondary: "#38bdf8",
    accent: "#bae6fd",
    tintLight: "#f8fbfd",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#1e293b",
    inkMutedLight: "#64748b",
    hairlineLight: "#dce8f2",
    tintDark: "#11161f",
    surfaceDark: "#1a212d",
    elevatedDark: "#222b3a",
    inkDark: "#eff6ff",
    inkMutedDark: "#94a3b8",
    hairlineDark: "#2c3749",
    description: "澄澈晴空天蓝，清透辽阔",
  },
  {
    id: "midnight_deep",
    name: "午夜深邃",
    primary: "#6366f1",
    primaryDark: "#818cf8",
    secondary: "#818cf8",
    accent: "#c7d2fe",
    tintLight: "#fafaff",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#1e1e2e",
    inkMutedLight: "#666882",
    hairlineLight: "#e2e3f3",
    tintDark: "#131420",
    surfaceDark: "#1c1e2e",
    elevatedDark: "#25283c",
    inkDark: "#f1f2fb",
    inkMutedDark: "#9ca0bd",
    hairlineDark: "#2f334d",
    description: "星夜靛蓝紫，沉静有质感",
  },
  {
    id: "violet_twilight",
    name: "暮光紫霞",
    primary: "#8b5cf6",
    primaryDark: "#a78bfa",
    secondary: "#c084fc",
    accent: "#ddd6fe",
    tintLight: "#fcfaff",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#251f33",
    inkMutedLight: "#6f6785",
    hairlineLight: "#e8e0f5",
    tintDark: "#161321",
    surfaceDark: "#201c2f",
    elevatedDark: "#2a253d",
    inkDark: "#f5f2fc",
    inkMutedDark: "#a89ec0",
    hairlineDark: "#36304e",
    description: "晚霞梦幻紫韵，轻盈浪漫",
  },
  {
    id: "mint_soda",
    name: "薄荷苏打",
    primary: "#0F766E",
    primaryDark: "#2dd4bf",
    secondary: "#2dd4bf",
    accent: "#99f6e4",
    tintLight: "#f7fcfb",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#1b2b29",
    inkMutedLight: "#5f7572",
    hairlineLight: "#d8ece9",
    tintDark: "#10191a",
    surfaceDark: "#182527",
    elevatedDark: "#213235",
    inkDark: "#edf7f6",
    inkMutedDark: "#94aeab",
    hairlineDark: "#293d40",
    description: "清凉薄荷气泡，清爽透气",
  },
  {
    id: "forest_mist",
    name: "森屿绿野",
    primary: "#047857",
    primaryDark: "#34d399",
    secondary: "#34d399",
    accent: "#a7f3d0",
    tintLight: "#f8fcfa",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#1c2b24",
    inkMutedLight: "#5d7368",
    hairlineLight: "#d9ece2",
    tintDark: "#101915",
    surfaceDark: "#18251f",
    elevatedDark: "#203129",
    inkDark: "#eef7f2",
    inkMutedDark: "#95afa2",
    hairlineDark: "#293e34",
    description: "生机翡翠嫩绿，自然治愈",
  },
  {
    id: "golden_sunset",
    name: "落日熔金",
    primary: "#B45309",
    primaryDark: "#fbbf24",
    secondary: "#fbbf24",
    accent: "#fde68a",
    tintLight: "#fffcf7",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#2c2418",
    inkMutedLight: "#766957",
    hairlineLight: "#efe2cd",
    tintDark: "#181611",
    surfaceDark: "#242019",
    elevatedDark: "#2f2a21",
    inkDark: "#faf4ea",
    inkMutedDark: "#b0a493",
    hairlineDark: "#3e372b",
    description: "暖阳晚霞流金，明朗治愈",
  },
  {
    id: "paper_ink",
    name: "极简纸墨",
    primary: "#27272a",
    primaryDark: "#6366f1",
    secondary: "#71717a",
    accent: "#e4e4e7",
    tintLight: "#fafafa",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#18181b",
    inkMutedLight: "#71717a",
    hairlineLight: "#e4e4e7",
    tintDark: "#141518",
    surfaceDark: "#1e2026",
    elevatedDark: "#272a32",
    inkDark: "#f4f4f5",
    inkMutedDark: "#a1a1aa",
    hairlineDark: "#2e313b",
    description: "纯粹纸墨黑白，经典耐看",
  },
  {
    id: "cyber_cold",
    name: "赛博冷萃",
    primary: "#00c4ff",
    primaryDark: "#38d9ff",
    secondary: "#38bdf8",
    accent: "#70e1ff",
    tintLight: "#f5fcff",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#132a36",
    inkMutedLight: "#4d6673",
    hairlineLight: "#d4edf7",
    tintDark: "#0d161d",
    surfaceDark: "#15222c",
    elevatedDark: "#1d2e3b",
    inkDark: "#eaf7ff",
    inkMutedDark: "#90afc2",
    hairlineDark: "#263b4b",
    description: "冰蓝电光冷萃，通透未来科技质感",
  },
  {
    id: "rose_cream",
    name: "玫瑰奶霜",
    primary: "#f43f5e",
    primaryDark: "#fb7185",
    secondary: "#fb7185",
    accent: "#fecdd3",
    tintLight: "#fff9fa",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#2f1b20",
    inkMutedLight: "#755860",
    hairlineLight: "#f5dbe0",
    tintDark: "#191215",
    surfaceDark: "#241a1f",
    elevatedDark: "#2f2229",
    inkDark: "#fdf2f4",
    inkMutedDark: "#b3969e",
    hairlineDark: "#3f2e36",
    description: "丝滑甜润的玫瑰奶霜，柔和典雅",
  },
  {
    id: "ocean_abyss",
    name: "蔚蓝深海",
    primary: "#2563eb",
    primaryDark: "#60a5fa",
    secondary: "#60a5fa",
    accent: "#93c5fd",
    tintLight: "#f6f9ff",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#172542",
    inkMutedLight: "#526485",
    hairlineLight: "#d8e4f7",
    tintDark: "#0f1524",
    surfaceDark: "#172036",
    elevatedDark: "#1f2b47",
    inkDark: "#eff4ff",
    inkMutedDark: "#94a7cc",
    hairlineDark: "#293859",
    description: "澄澈蔚蓝深海，明亮而沉静",
  },
  {
    id: "lilac_dream",
    name: "迷雾丁香",
    primary: "#c026d3",
    primaryDark: "#e879f9",
    secondary: "#e879f9",
    accent: "#f0abfc",
    tintLight: "#fdf8ff",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#2d1833",
    inkMutedLight: "#705578",
    hairlineLight: "#efd9f5",
    tintDark: "#18111d",
    surfaceDark: "#23192b",
    elevatedDark: "#2e2138",
    inkDark: "#faefff",
    inkMutedDark: "#b096ba",
    hairlineDark: "#3e2d4c",
    description: "微风吹拂的丁香花海，轻盈曼妙",
  },
  {
    id: "caramel_amber",
    name: "暖橘蜜糖",
    primary: "#f97316",
    primaryDark: "#fb923c",
    secondary: "#fb923c",
    accent: "#fed7aa",
    tintLight: "#fffaf5",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#302013",
    inkMutedLight: "#755e4d",
    hairlineLight: "#f3e1cf",
    tintDark: "#1a140f",
    surfaceDark: "#261d16",
    elevatedDark: "#33271d",
    inkDark: "#fff4eb",
    inkMutedDark: "#b59e8d",
    hairlineDark: "#453629",
    description: "明亮暖橘蜜糖，活力温暖手账感",
  },
  {
    id: "moss_rain",
    name: "初霁嫩芽",
    primary: "#84cc16",
    primaryDark: "#a3e635",
    secondary: "#a3e635",
    accent: "#bef264",
    tintLight: "#fafdf5",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#212e14",
    inkMutedLight: "#596949",
    hairlineLight: "#e0edd0",
    tintDark: "#12180e",
    surfaceDark: "#1b2415",
    elevatedDark: "#24301c",
    inkDark: "#f3fae9",
    inkMutedDark: "#9db08b",
    hairlineDark: "#314226",
    description: "雨后初霁的嫩绿新芽，朝气盎然",
  },
  {
    id: "obsidian_slate",
    name: "清雾石板",
    primary: "#475569",
    primaryDark: "#94a3b8",
    secondary: "#94a3b8",
    accent: "#cbd5e1",
    tintLight: "#f8fafc",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#1e293b",
    inkMutedLight: "#526075",
    hairlineLight: "#dce3ec",
    tintDark: "#11151c",
    surfaceDark: "#1a202b",
    elevatedDark: "#232b3a",
    inkDark: "#f1f5f9",
    inkMutedDark: "#9aa6b8",
    hairlineDark: "#2e384a",
    description: "理性克制石板灰调，清爽干练",
  },
  {
    id: "peach_coral",
    name: "珊瑚蜜桃",
    primary: "#fb7185",
    primaryDark: "#fda4af",
    secondary: "#fda4af",
    accent: "#fecdd3",
    tintLight: "#fff9fa",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#301c20",
    inkMutedLight: "#755a60",
    hairlineLight: "#f5dde1",
    tintDark: "#1a1315",
    surfaceDark: "#261c1f",
    elevatedDark: "#322529",
    inkDark: "#fff2f4",
    inkMutedDark: "#b5989e",
    hairlineDark: "#443238",
    description: "清甜初熟珊瑚蜜桃，活泼灵动",
  },
  {
    id: "aurora_teal",
    name: "极光青翠",
    primary: "#06b6d4",
    primaryDark: "#22d3ee",
    secondary: "#22d3ee",
    accent: "#a5f3fc",
    tintLight: "#f5fdff",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#142b30",
    inkMutedLight: "#4d686e",
    hairlineLight: "#d4eef2",
    tintDark: "#0d171a",
    surfaceDark: "#152328",
    elevatedDark: "#1d3037",
    inkDark: "#ebfcff",
    inkMutedDark: "#8fb0b8",
    hairlineDark: "#263f47",
    description: "北极星空下的晶莹青蓝极光",
  },
  {
    id: "crimson_flame",
    name: "朱砂绯红",
    primary: "#ef4444",
    primaryDark: "#f87171",
    secondary: "#f87171",
    accent: "#fca5a5",
    tintLight: "#fff8f8",
    surfaceLight: "#ffffff",
    elevatedLight: "#ffffff",
    inkLight: "#301919",
    inkMutedLight: "#755757",
    hairlineLight: "#f5dcdc",
    tintDark: "#1a1212",
    surfaceDark: "#261a1a",
    elevatedDark: "#332222",
    inkDark: "#fff1f1",
    inkMutedDark: "#b59696",
    hairlineDark: "#452f2f",
    description: "鲜明朱砂正红，热烈醒目",
  },
];

/** 20 套完整高颜值主题预设（以樱雪纸墨为温润默认，完整保留经典调色板） */
export const THEME_PRESETS: ThemePreset[] = [
  { id: "sakura_paper", name: "樱雪纸墨", color: "#A94B63", secondary: "#E7A1B0", previewBg: "#FDFBFC", accent: "#F4DCE2", description: "莫兰迪樱雪暖纸与温润墨棕，静谧画廊默认皮肤" },
  { id: "warm_wheat", name: "暖麦护眼", color: "#B87A4B", secondary: "#D6A374", previewBg: "#FAF6EE", accent: "#F3E4D2", description: "温和麦穗纸底与棕墨排印，久读不刺眼" },
  { id: "sakura", name: "经典蔷薇", color: "#fc466b", secondary: "#ff85a1", previewBg: "#fff1f3", accent: "#ffd0da", description: "经典蔷薇绯红，生机与浪漫交织" },
  { id: "paper_ink", name: "极简纸墨", color: "#27272a", secondary: "#71717a", previewBg: "#f4f4f5", accent: "#e4e4e7", description: "极简纯粹纸墨，水墨书卷雅致风范" },
  { id: "cyber_cold", name: "赛博冷萃", color: "#00c4ff", secondary: "#38bdf8", previewBg: "#e0f7ff", accent: "#70e1ff", description: "冰蓝电光冷萃，通透未来科技质感" },
  { id: "aoi_sora", name: "和风青空", color: "#0ea5e9", secondary: "#38bdf8", previewBg: "#e0f2fe", accent: "#7dd3fc", description: "海风拂过澄澈天际，辽阔明亮" },
  { id: "midnight_deep", name: "午夜深邃", color: "#6366f1", secondary: "#818cf8", previewBg: "#eef2ff", accent: "#a5b4fc", description: "静谧午夜深蓝星空，专注而内敛" },
  { id: "violet_twilight", name: "暮光紫霞", color: "#8b5cf6", secondary: "#a78bfa", previewBg: "#f5f3ff", accent: "#c4b5fd", description: "落霞与晚霭交融的梦幻紫韵" },
  { id: "forest_mist", name: "森屿绿野", color: "#047857", secondary: "#34d399", previewBg: "#ecfdf5", accent: "#6ee7b7", description: "清新翡翠森林，自然鲜活气息" },
  { id: "golden_sunset", name: "落日熔金", color: "#B45309", secondary: "#fbbf24", previewBg: "#fffbeb", accent: "#fde68a", description: "暖阳晚霞熔金，温馨治愈的暮色" },
  { id: "rose_cream", name: "玫瑰奶霜", color: "#f43f5e", secondary: "#fb7185", previewBg: "#fff1f2", accent: "#fecdd3", description: "丝滑甜润的玫瑰奶霜，柔和典雅" },
  { id: "mint_soda", name: "薄荷苏打", color: "#0F766E", secondary: "#2dd4bf", previewBg: "#f0fdfa", accent: "#99f6e4", description: "清凉通透薄荷气泡，沁人心脾" },
  { id: "ocean_abyss", name: "蔚蓝深海", color: "#2563eb", secondary: "#60a5fa", previewBg: "#eff6ff", accent: "#93c5fd", description: "澄澈蔚蓝深海，明亮而沉静" },
  { id: "lilac_dream", name: "迷雾丁香", color: "#c026d3", secondary: "#e879f9", previewBg: "#fdf4ff", accent: "#f0abfc", description: "微风吹拂的丁香花海，轻盈曼妙" },
  { id: "caramel_amber", name: "暖橘蜜糖", color: "#f97316", secondary: "#fb923c", previewBg: "#fff7ed", accent: "#fed7aa", description: "明亮暖橘蜜糖，活力温暖手账感" },
  { id: "moss_rain", name: "初霁嫩芽", color: "#84cc16", secondary: "#a3e635", previewBg: "#f7fee7", accent: "#bef264", description: "雨后初霁的嫩绿新芽，朝气盎然" },
  { id: "obsidian_slate", name: "清雾石板", color: "#475569", secondary: "#94a3b8", previewBg: "#f1f5f9", accent: "#cbd5e1", description: "理性克制石板灰调，清爽干练" },
  { id: "peach_coral", name: "珊瑚蜜桃", color: "#fb7185", secondary: "#fda4af", previewBg: "#fff1f2", accent: "#fecdd3", description: "清甜初熟珊瑚蜜桃，活泼灵动" },
  { id: "aurora_teal", name: "极光青翠", color: "#06b6d4", secondary: "#22d3ee", previewBg: "#ecfeff", accent: "#a5f3fc", description: "北极星空下的晶莹青蓝极光" },
  { id: "crimson_flame", name: "朱砂绯红", color: "#ef4444", secondary: "#f87171", previewBg: "#fef2f2", accent: "#fca5a5", description: "鲜明朱砂正红，热烈醒目" },
];

/** 16 色经典圆珠自由调色盘 */
export const ACCENT_COLOR_PRESETS = [
  "#0ea5e9", // 天蓝 Sky
  "#2563eb", // 宝蓝 Blue
  "#4f46e5", // 靛蓝 Indigo
  "#6366f1", // 星空紫蓝
  "#8b5cf6", // 紫罗兰 Violet
  "#c026d3", // 丁香紫 Fuchsia
  "#fc466b", // 樱花绯 Rose
  "#f43f5e", // 玫瑰红
  "#fb7185", // 珊瑚蜜桃
  "#f97316", // 暖橘 Orange
  "#f59e0b", // 熔金 Amber
  "#84cc16", // 嫩绿 Lime
  "#10b981", // 翡翠绿 Emerald
  "#14b8a6", // 薄荷青 Teal
  "#06b6d4", // 湖蓝 Cyan
  "#475569", // 石板灰 Slate
];

export const OPACITY_SHORTCUTS = [100, 90, 80];

function normalizeHex(value: string | undefined | null, fallback = DEFAULT_THEME_COLOR) {
  if (!value) return fallback;
  const trimmed = value.trim();

  const short = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (short) {
    const expanded = short[1]
      .split("")
      .map((char) => char + char)
      .join("");
    return `#${expanded}`.toLowerCase();
  }

  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  return fallback;
}

function hexToRgb(hex: string) {
  const normalized = normalizeHex(hex).slice(1);
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function mix(value: number, target: number, ratio: number) {
  return Math.round(value + (target - value) * ratio);
}

function shade(hex: string, ratio: number) {
  const { r, g, b } = hexToRgb(hex);
  const target = ratio < 0 ? 0 : 255;
  const amount = Math.abs(ratio);

  return {
    r: mix(r, target, amount),
    g: mix(g, target, amount),
    b: mix(b, target, amount),
  };
}

function toCssRgb({ r, g, b }: { r: number; g: number; b: number }) {
  return `${r} ${g} ${b}`;
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = getRelativeLuminance(hex1);
  const l2 = getRelativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function normalizeThemeColor(value: string | undefined | null) {
  return normalizeHex(value, "#fc466b");
}

export function normalizeThemeOpacity(value: unknown): number {
  if (typeof value === "number" && !Number.isNaN(value)) {
    return Math.min(100, Math.max(30, Math.round(value)));
  }
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isNaN(parsed)) {
      return Math.min(100, Math.max(30, parsed));
    }
  }
  return DEFAULT_THEME_OPACITY;
}

let currentThemeColorHex = DEFAULT_CALM_PRIMARY_COLOR;
let currentSecondaryColorHex = DEFAULT_CALM_SECONDARY_COLOR;
let currentPaletteId: string | undefined = DEFAULT_CALM_PRESET_ID;
let currentWallpaperUrl: string | undefined | null = "none";
let currentWallpaperOpacity: number | undefined = 35;

function findPaletteById(id: string): MultiColorPalette | undefined {
  return MULTI_COLOR_PALETTES.find((p) => p.id === id);
}

/** 根据预设 ID 或主色自动匹配对应的色盘（兼容历史预设 ID 平滑迁移） */
export function findPaletteByIdOrColor(presetId?: string | null, colorHex?: string | null): MultiColorPalette | undefined {
  if (presetId) {
    const byId = findPaletteById(presetId);
    if (byId) return byId;
    if (presetId === "default") return findPaletteById("sakura_paper");
    if (presetId === "rose_mist" || presetId === "cherry_peach") return findPaletteById("sakura");
    if (presetId === "sea_mist" || presetId === "sea_salt") return findPaletteById("aoi_sora");
    if (presetId === "wisteria_dusk" || presetId === "twilight_nebula") return findPaletteById("violet_twilight");
    if (presetId === "moss_tea" || presetId === "forest_sun") return findPaletteById("forest_mist");
    if (presetId === "amber_latte" || presetId === "sunset_caramel") return findPaletteById("golden_sunset");
    if (presetId === "kyoto_ink") return findPaletteById("paper_ink");
  }
  if (colorHex) {
    const norm = normalizeHex(colorHex);
    const byColor = MULTI_COLOR_PALETTES.find(
      (p) => p.primary.toLowerCase() === norm || p.primaryDark.toLowerCase() === norm
    );
    if (byColor) return byColor;
  }
  return undefined;
}

let suppressNextColorSchemeSync = false;

function isGradientWallpaperUrl(url: string | undefined | null): boolean {
  const cleanUrl = (url || "").trim();
  if (!cleanUrl || cleanUrl === "none" || cleanUrl === "empty") return false;
  const isCssImageFn = /^(radial-gradient|linear-gradient|conic-gradient|repeating-linear-gradient|repeating-radial-gradient|url)\(/i.test(cleanUrl);
  const isDotPattern = /1px,\s*transparent\s*1px/i.test(cleanUrl);
  return isCssImageFn && !isDotPattern;
}

/** 同步当前色彩模式下的语义 CSS 变量，避免主题切换时出现跨帧闪烁或冗余重绘 */
export function syncThemeTokensForColorMode(suppressNextListener = false): void {
  applyThemeColor(currentThemeColorHex, currentSecondaryColorHex, currentPaletteId);
  if (isGradientWallpaperUrl(currentWallpaperUrl)) {
    applyThemeWallpaper(currentWallpaperUrl, currentWallpaperOpacity);
  }
  if (suppressNextListener) {
    suppressNextColorSchemeSync = true;
  }
}

export function clearColorSchemeSyncSuppression(): void {
  suppressNextColorSchemeSync = false;
}

if (typeof window !== "undefined") {
  window.addEventListener("colorSchemeChange", () => {
    if (suppressNextColorSchemeSync) {
      suppressNextColorSchemeSync = false;
      return;
    }
    syncThemeTokensForColorMode();
  });
}

function setRootVarIfChanged(root: HTMLElement, name: string, value: string) {
  if (root.style.getPropertyValue(name) !== value) {
    root.style.setProperty(name, value);
  }
}

export type MacThemeId = "light" | "dusk" | "dark";

export interface MacThemeDefinition {
  id: MacThemeId;
  name: string;
  badge: string;
  description: string;
  swatches: [string, string, string, string];
  tokens: {
    canvas: string;
    surface: string;
    elevated: string;
    sidebar: string;
    ink: string;
    inkMuted: string;
    hairline: string;
    accent: string;
    accentSecondary: string;
    codeBg: string;
    codeInk: string;
  };
}

export interface CustomBasePalette {
  canvas?: string;
  surface?: string;
  sidebar?: string;
  ink?: string;
  accent?: string;
  codeBg?: string;
  codeInk?: string;
}

export type CustomPalettesByScheme = Partial<Record<MacThemeId, CustomBasePalette>>;

/** 三套 macOS 风格配套核心主题（白天通透玻璃 / 黄昏暖羊皮护眼 / 暗黑分层深灰） */
export const MAC_THEMES: MacThemeDefinition[] = [
  {
    id: "light",
    name: "素昼",
    badge: "通透浅色",
    description: "清透白玻璃与访达蓝点缀，明净轻盈",
    swatches: ["#F5F6F8", "#FFFFFF", "#0066D6", "#1D1D1F"],
    tokens: {
      canvas: "#F5F6F8",
      surface: "#FFFFFF",
      elevated: "#FFFFFF",
      sidebar: "#EEF0F4",
      ink: "#1D1D1F",
      inkMuted: "#5E5E63",
      hairline: "#E2E5EA",
      accent: "#0066D6",
      accentSecondary: "#5AC8FA",
      codeBg: "#F1F5F9",
      codeInk: "#1E293B",
    },
  },
  {
    id: "dusk",
    name: "暮色",
    badge: "暖纸护眼",
    description: "温润羊皮纸底色，柔化夜间阅读对比",
    swatches: ["#EFE6D6", "#FAF4E8", "#9A4E12", "#44689E"],
    tokens: {
      canvas: "#EFE6D6",
      surface: "#FAF4E8",
      elevated: "#FFFDF8",
      sidebar: "#E7DCC9",
      ink: "#3A3025",
      inkMuted: "#625343",
      hairline: "#D8C9B2",
      accent: "#9A4E12",
      accentSecondary: "#D98A4E",
      codeBg: "#E8DEC9",
      codeInk: "#2D261F",
    },
  },
  {
    id: "dark",
    name: "夜阑",
    badge: "柔和深灰",
    description: "轻盈月雾灰蓝调，层次通透不压抑",
    swatches: ["#222631", "#2B303D", "#5CACFF", "#F0F2F7"],
    tokens: {
      canvas: "#222631",
      surface: "#2B303D",
      elevated: "#343A49",
      sidebar: "#262B37",
      ink: "#F0F2F7",
      inkMuted: "#B3BAC9",
      hairline: "#3E4556",
      accent: "#5CACFF",
      accentSecondary: "#79D8FF",
      codeBg: "#252A36",
      codeInk: "#E4EAF5",
    },
  },
];

export function getMacThemeDefinition(mode: MacThemeId): MacThemeDefinition {
  return MAC_THEMES.find((t) => t.id === mode) || MAC_THEMES[0];
}

export function evaluatePaletteContrast(
  baseMode: MacThemeId,
  custom?: CustomBasePalette
): {
  bodyRatio: number;
  bodySafe: boolean;
  codeRatio: number;
  codeSafe: boolean;
  accentRatio: number;
  accentSafe: boolean;
} {
  const base = getMacThemeDefinition(baseMode).tokens;
  const surface = normalizeHex(custom?.surface, base.surface);
  const ink = normalizeHex(custom?.ink, base.ink);
  const codeBg = normalizeHex(custom?.codeBg, base.codeBg);
  const codeInk = normalizeHex(custom?.codeInk, base.codeInk);
  const accent = normalizeHex(custom?.accent, base.accent);
  const bodyRatio = Number(getContrastRatio(ink, surface).toFixed(2));
  const codeRatio = Number(getContrastRatio(codeInk, codeBg).toFixed(2));
  const accentRatio = Number(getContrastRatio(accent, surface).toFixed(2));
  return {
    bodyRatio,
    bodySafe: bodyRatio >= 4.5,
    codeRatio,
    codeSafe: codeRatio >= 4.5,
    accentRatio,
    accentSafe: accentRatio >= 4.5,
  };
}

let currentCustomPalettes: CustomPalettesByScheme = {};
let currentCustomPalettesEnabled = false;

export function parseCustomPalettes(raw: unknown): CustomPalettesByScheme {
  if (!raw) return {};
  if (typeof raw === "object") return raw as CustomPalettesByScheme;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as CustomPalettesByScheme) : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function applyCustomPalettes(palettes: CustomPalettesByScheme | string | undefined, enabled: boolean) {
  currentCustomPalettes = parseCustomPalettes(palettes);
  currentCustomPalettesEnabled = Boolean(enabled);
  applyThemeColor(currentThemeColorHex, currentSecondaryColorHex, currentPaletteId);
}

export function applyThemeColor(
  value: string | undefined | null,
  secondaryValue?: string | null,
  presetId?: string | null
) {
  const isMacPreset = presetId === "mac_light" || presetId === "mac_dusk" || presetId === "mac_dark" || presetId === "mac_default";
  const effectivePresetId = presetId || (!value ? DEFAULT_CALM_PRESET_ID : undefined);
  const color = normalizeHex(value, effectivePresetId === DEFAULT_CALM_PRESET_ID ? DEFAULT_CALM_PRIMARY_COLOR : DEFAULT_THEME_COLOR);
  const matchedPalette = findPaletteByIdOrColor(effectivePresetId, color);
  const matchedPreset = THEME_PRESETS.find((p) => p.id === effectivePresetId || p.color.toLowerCase() === color);
  const secondary = secondaryValue
    ? normalizeHex(secondaryValue, DEFAULT_SECONDARY_COLOR)
    : matchedPreset?.secondary || matchedPalette?.secondary || toHexFromShade(color, 0.28);

  currentThemeColorHex = color;
  currentSecondaryColorHex = secondary;
  currentPaletteId = effectivePresetId || matchedPalette?.id;

  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const attrMode = root.getAttribute("data-color-mode");
  const colorMode: MacThemeId =
    attrMode === "dark"
      ? "dark"
      : attrMode === "dusk"
      ? "dusk"
      : "light";
  const isDark = colorMode === "dark";
  const isDusk = colorMode === "dusk";

  const macBase = getMacThemeDefinition(colorMode).tokens;

  // 三模式（light / dusk / dark）统一锚定表面、墨色、侧栏、边框与代码块底盘，切换预设绝不劣化对比度
  let canvasHex: string = macBase.canvas;
  let surfaceHex: string = macBase.surface;
  let elevatedHex: string = macBase.elevated;
  let sidebarHex: string = macBase.sidebar;
  let inkHex: string = macBase.ink;
  let inkMutedHex: string = macBase.inkMuted;
  let hairlineHex: string = macBase.hairline;
  let codeBgHex: string = macBase.codeBg;
  let codeInkHex: string = macBase.codeInk;
  let effectiveHex: string = color;
  let effectiveSecondary: string = secondary;

  if (isDusk) {
    // 黄昏护眼模式：暖羊皮纸语义底盘固定，仅在非自定义强调色时回退至护眼琥珀主色
    if (isMacPreset || !value || effectivePresetId === "sakura_paper" || effectivePresetId === "mac_dusk") {
      effectiveHex = macBase.accent;
      effectiveSecondary = macBase.accentSecondary;
    }
  } else if (isMacPreset) {
    effectiveHex = macBase.accent;
    effectiveSecondary = macBase.accentSecondary;
  } else {
    // 非 mac_* 预设仅叠加强调色（浅色模式保留轻柔画布底色，夜阑暗黑统一锚定柔和深灰底盘）
    canvasHex = isDark
      ? macBase.canvas
      : matchedPalette?.tintLight || macBase.canvas;

    if (isDark) {
      if (matchedPalette && (getRelativeLuminance(color) < 0.04 || color.toLowerCase() === matchedPalette.primary.toLowerCase())) {
        effectiveHex = matchedPalette.primaryDark;
      } else if (getRelativeLuminance(color) < 0.04) {
        effectiveHex = "#6366f1";
      } else if (getContrastRatio(color, surfaceHex) < 4.5) {
        effectiveHex = toHexFromShade(color, 0.36);
      }
    }
  }

  // 自定义配色组合覆盖（含当前基底方案）
  if (currentCustomPalettesEnabled) {
    const ov = currentCustomPalettes[colorMode];
    if (ov) {
      if (ov.canvas) canvasHex = normalizeHex(ov.canvas, canvasHex);
      if (ov.surface) {
        surfaceHex = normalizeHex(ov.surface, surfaceHex);
        elevatedHex = surfaceHex;
      }
      if (ov.sidebar) sidebarHex = normalizeHex(ov.sidebar, sidebarHex);
      if (ov.ink) inkHex = normalizeHex(ov.ink, inkHex);
      if (ov.accent) {
        effectiveHex = normalizeHex(ov.accent, effectiveHex);
        effectiveSecondary = toHexFromShade(effectiveHex, isDark ? 0.22 : 0.28);
      }
      if (ov.codeBg) codeBgHex = normalizeHex(ov.codeBg, codeBgHex);
      if (ov.codeInk) codeInkHex = normalizeHex(ov.codeInk, codeInkHex);
    }
  }

  const effectiveRgb = hexToRgb(effectiveHex);
  const secRgb = hexToRgb(effectiveSecondary);
  const inkRgbStr = toCssRgb(hexToRgb(inkHex));
  const inkMutedRgbStr = toCssRgb(hexToRgb(inkMutedHex));

  setRootVarIfChanged(root, "--theme-rgb", toCssRgb(effectiveRgb));
  setRootVarIfChanged(root, "--theme-hover-rgb", toCssRgb(shade(effectiveHex, isDark ? 0.14 : -0.14)));
  setRootVarIfChanged(root, "--theme-active-rgb", toCssRgb(shade(effectiveHex, isDark ? 0.22 : -0.24)));
  setRootVarIfChanged(root, "--theme-secondary-rgb", toCssRgb(secRgb));

  // 全套语义表面、侧栏、墨色与代码块令牌同步驱动
  setRootVarIfChanged(root, "--rin-canvas-rgb", toCssRgb(hexToRgb(canvasHex)));
  setRootVarIfChanged(root, "--rin-surface-rgb", toCssRgb(hexToRgb(surfaceHex)));
  setRootVarIfChanged(root, "--rin-elevated-rgb", toCssRgb(hexToRgb(elevatedHex)));
  setRootVarIfChanged(root, "--rin-sidebar-rgb", toCssRgb(hexToRgb(sidebarHex)));
  setRootVarIfChanged(root, "--rin-ink-rgb", inkRgbStr);
  setRootVarIfChanged(root, "--rin-ink-muted-rgb", inkMutedRgbStr);
  setRootVarIfChanged(root, "--rin-hairline-rgb", toCssRgb(hexToRgb(hairlineHex)));
  setRootVarIfChanged(root, "--rin-code-bg-rgb", toCssRgb(hexToRgb(codeBgHex)));
  setRootVarIfChanged(root, "--rin-code-ink-rgb", toCssRgb(hexToRgb(codeInkHex)));
  // 向后兼容别名：保持 --rin-text-rgb 与 --rin-ink-rgb 同步
  setRootVarIfChanged(root, "--rin-text-rgb", inkRgbStr);
  setRootVarIfChanged(root, "--rin-text-muted-rgb", inkMutedRgbStr);
}

function toHexFromShade(hex: string, ratio: number): string {
  const { r, g, b } = shade(hex, ratio);
  const h = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function applyThemePalette(palette: MultiColorPalette) {
  applyThemeColor(palette.primary, palette.secondary, palette.id);
}

export function applyThemeOpacity(value: unknown) {
  const opacity = normalizeThemeOpacity(value);
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  const alpha = opacity / 100;
  root.style.setProperty("--rin-surface-alpha", alpha.toString());
  root.style.setProperty("--rin-glass-opacity", `${opacity}%`);
  const blurPx = opacity >= 98 ? 0 : Math.min(12, Math.round((1 - alpha) * 18 + 3));
  root.style.setProperty("--rin-glass-blur", `${blurPx}px`);
  root.style.setProperty("--rin-glass-border-alpha", opacity >= 98 ? "0.08" : `${(0.08 + (1 - alpha) * 0.12).toFixed(2)}`);
}

const HUMANISTIC_FONT_SHEETS: Partial<Record<TitleFont, { id: string; href: string }>> = {
  serif: {
    id: "rin-font-noto-serif-sc",
    href: "https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@600;700&display=swap",
  },
  kai: {
    id: "rin-font-lxgw-wenkai",
    href: "https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/style.css",
  },
};

export function ensureHumanisticFontLoaded(font: string | undefined | null) {
  if (typeof document === "undefined" || !document.head) return;
  const normalized = font === "serif" || font === "kai" ? font : null;
  if (!normalized) return;

  const meta = HUMANISTIC_FONT_SHEETS[normalized];
  if (!meta) return;

  if (document.getElementById(meta.id)) return;
  const existingHrefMatch = document.querySelector(`link[rel="stylesheet"][href="${meta.href}"]`);
  if (existingHrefMatch) return;

  const link = document.createElement("link");
  link.id = meta.id;
  link.rel = "stylesheet";
  link.href = meta.href;
  link.media = "print";
  link.onload = () => {
    link.media = "all";
  };
  document.head.appendChild(link);
}

export function normalizeTitleFont(font: string | undefined | null): TitleFont {
  if (font === "sans" || font === "serif" || font === "kai" || font === "mono") {
    return font;
  }
  return "serif";
}

export function normalizeTitleEffect(effect: string | undefined | null): TitleEffect {
  switch (effect) {
    case "clean":
    case "soft_glow":
    case "editorial_rule":
    case "tactile_ink":
    case "neon_prism":
      return effect;
    case "classic_clean":
      return "clean";
    case "glass_glow":
    case "starlight_cosmic":
      return "soft_glow";
    case "aurora_flow":
    case "golden_sunset":
    case "candy_dream":
      return "editorial_rule";
    case "ink_calligraphy":
    case "emboss_3d":
    case "gothic_metal":
      return "tactile_ink";
    case "cyber_neon":
    case "vaporwave_80s":
    case "pixel_arcade":
      return "neon_prism";
    default:
      return "clean";
  }
}

export function applyThemeFontFamily(family: string | undefined | null) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolved: ThemeFontFamily =
    family === "serif" || family === "kai" || family === "mono" ? family : "sans";

  ensureHumanisticFontLoaded(resolved);
  root.style.setProperty("--rin-font-family", TITLE_FONT_STACKS[resolved]);
  root.setAttribute("data-body-font", resolved);
}

export function applyThemeTitleFont(font: string | undefined | null): TitleFont {
  const resolved = normalizeTitleFont(font);
  if (typeof document === "undefined") return resolved;

  const root = document.documentElement;
  ensureHumanisticFontLoaded(resolved);
  root.style.setProperty("--rin-title-font-family", TITLE_FONT_STACKS[resolved]);
  root.setAttribute("data-title-font", resolved);
  return resolved;
}

export function applyThemeTitleEffect(effect: string | undefined | null): TitleEffect {
  const resolved = normalizeTitleEffect(effect);
  if (typeof document === "undefined") return resolved;

  const root = document.documentElement;
  root.setAttribute("data-title-effect", resolved);
  root.style.setProperty("--rin-title-effect", resolved);
  return resolved;
}

export function applyThemeFontSize(value: unknown) {
  if (typeof document === "undefined") return;
  const parsed = Number.parseInt(String(value ?? 16), 10);
  const size = Math.min(22, Math.max(13, Number.isNaN(parsed) ? 16 : parsed));
  document.documentElement.style.setProperty("--rin-font-size", `${size}px`);
}

export function applyThemeWallpaper(url: string | undefined | null, opacity?: number) {
  currentWallpaperUrl = url;
  if (opacity !== undefined) {
    currentWallpaperOpacity = opacity;
  }
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const cleanUrl = (url || "").trim();
  const isDark = root.getAttribute("data-color-mode") === "dark";

  if (!cleanUrl || cleanUrl === "none" || cleanUrl === "empty") {
    setRootVarIfChanged(root, "--rin-wallpaper-url", "none");
    setRootVarIfChanged(root, "--rin-wallpaper-opacity", "0");
    setRootVarIfChanged(root, "--rin-wallpaper-size", "cover");
    setRootVarIfChanged(root, "--rin-wallpaper-repeat", "no-repeat");
    if (!document.body.classList.contains("no-wallpaper")) {
      document.body.classList.add("no-wallpaper");
    }
    if (document.body.classList.contains("has-wallpaper")) {
      document.body.classList.remove("has-wallpaper");
    }
    return;
  }

  if (document.body.classList.contains("no-wallpaper")) {
    document.body.classList.remove("no-wallpaper");
  }
  if (!document.body.classList.contains("has-wallpaper")) {
    document.body.classList.add("has-wallpaper");
  }

  const isCssImageFn = /^(radial-gradient|linear-gradient|conic-gradient|repeating-linear-gradient|repeating-radial-gradient|url)\(/i.test(cleanUrl);
  const isDotPattern = /1px,\s*transparent\s*1px/i.test(cleanUrl);

  setRootVarIfChanged(root, "--rin-wallpaper-url", isCssImageFn ? cleanUrl : `url('${cleanUrl}')`);
  setRootVarIfChanged(root, "--rin-wallpaper-size", isDotPattern ? "22px 22px" : "cover");
  setRootVarIfChanged(root, "--rin-wallpaper-repeat", isDotPattern ? "repeat" : "no-repeat");

  if (opacity !== undefined) {
    // 深色画布自动进一步柔化渐变光晕上限（14%），避免把暗夜底色染成浑浊褐红色
    const gradientCap = isDark ? 14 : 28;
    const capped = isCssImageFn && !isDotPattern ? Math.min(gradientCap, Math.max(0, opacity)) : Math.min(100, Math.max(0, opacity));
    const alpha = capped / 100;
    setRootVarIfChanged(root, "--rin-wallpaper-opacity", alpha.toFixed(2));
  }
}

export function applyThemeCustomCursor(enabled: boolean) {
  if (typeof document === "undefined") return;
  if (enabled) {
    document.body.classList.add("custom-cursor-enabled");
  } else {
    document.body.classList.remove("custom-cursor-enabled");
  }
}

export function applyGalleryTiltDegree(degree: number) {
  if (typeof document === "undefined") return;
  const clamped = Math.min(10, Math.max(0, degree));
  document.documentElement.style.setProperty("--rin-tilt-degree", `${clamped}deg`);
}

/** 分区皮肤与导航强调色配置（参考 Nodesek 分区皮肤 / 分区微调） */
export interface PartitionSkinConfig {
  sidebarBgUrl?: string;
  sidebarOpacity?: number;
  sidebarBlur?: number;
  mainBgUrl?: string;
  mainOpacity?: number;
  mainBlur?: number;
  sidebarAccent?: string;
  activeAccent?: string;
}

function formatPartitionBgImage(rawUrl: string | undefined): string {
  const clean = (rawUrl || "").trim();
  if (!clean || clean === "none" || clean === "empty") return "none";
  if (/^(radial-gradient|linear-gradient|conic-gradient|repeating-linear-gradient|repeating-radial-gradient|url)\(/i.test(clean)) {
    return clean;
  }
  const safe = clean.replace(/['"\r\n\\]/g, "");
  return safe ? `url('${safe}')` : "none";
}

function clampPartitionOpacity(value: unknown, fallback: number): string {
  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  if (Number.isNaN(parsed)) return (fallback / 100).toFixed(2);
  const clamped = Math.min(100, Math.max(0, parsed));
  return (clamped / 100).toFixed(2);
}

function clampPartitionBlur(value: unknown): string {
  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  if (Number.isNaN(parsed)) return "0px";
  const clamped = Math.min(32, Math.max(0, Math.round(parsed)));
  return `${clamped}px`;
}

export function parsePartitionSkin(raw: unknown): PartitionSkinConfig {
  if (!raw) return {};
  if (typeof raw === "object") return raw as PartitionSkinConfig;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as PartitionSkinConfig) : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function applyPartitionSkin(raw: unknown): PartitionSkinConfig {
  const config = parsePartitionSkin(raw);
  if (typeof document === "undefined") return config;
  const root = document.documentElement;

  const sidebarImg = formatPartitionBgImage(config.sidebarBgUrl);
  const mainImg = formatPartitionBgImage(config.mainBgUrl);

  setRootVarIfChanged(root, "--rin-sidebar-bg-img", sidebarImg);
  setRootVarIfChanged(
    root,
    "--rin-sidebar-bg-opacity",
    sidebarImg === "none" ? "0" : clampPartitionOpacity(config.sidebarOpacity, 35)
  );
  setRootVarIfChanged(root, "--rin-sidebar-bg-blur", clampPartitionBlur(config.sidebarBlur));

  setRootVarIfChanged(root, "--rin-main-bg-img", mainImg);
  setRootVarIfChanged(
    root,
    "--rin-main-bg-opacity",
    mainImg === "none" ? "0" : clampPartitionOpacity(config.mainOpacity, 35)
  );
  setRootVarIfChanged(root, "--rin-main-bg-blur", clampPartitionBlur(config.mainBlur));

  const accentCandidate = config.activeAccent || config.sidebarAccent;
  const validHex =
    typeof accentCandidate === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accentCandidate.trim())
      ? normalizeHex(accentCandidate)
      : null;

  if (validHex) {
    setRootVarIfChanged(root, "--rin-nav-accent-rgb", toCssRgb(hexToRgb(validHex)));
  } else {
    root.style.removeProperty("--rin-nav-accent-rgb");
  }

  return config;
}

export type NavigationZoneId = "browse" | "social" | "media" | "meta";

export interface NavigationZoneColorPair {
  fg: string;
  activeBg: string;
}

export type NavigationZoneColors = Record<NavigationZoneId, NavigationZoneColorPair>;

export interface NavigationColorPreset {
  id: "default_eco" | "morandi_soft" | "macos_prism" | "minimal_mono" | "cyber_neon";
  name: string;
  badge?: string;
  description: string;
  swatches: [string, string, string, string];
  tokens: NavigationZoneColors;
}

const NAVIGATION_ZONE_IDS: NavigationZoneId[] = ["browse", "social", "media", "meta"];

export const NAVIGATION_ZONE_META: Array<{
  id: NavigationZoneId;
  label: string;
  fgLabel: string;
  bgLabel: string;
}> = [
  { id: "browse", label: "核心漫游", fgLabel: "星廊与手记 · 图标色", bgLabel: "星廊与手记 · 激活底色" },
  { id: "social", label: "友邻动态", fgLabel: "片刻与星邻 · 图标色", bgLabel: "片刻与星邻 · 激活底色" },
  { id: "media", label: "图音索引", fgLabel: "影集与音廊 · 图标色", bgLabel: "影集与音廊 · 激活底色" },
  { id: "meta", label: "个人档案", fgLabel: "关于与自述 · 图标色", bgLabel: "关于与自述 · 激活底色" },
];

export const NAVIGATION_COLOR_PRESETS: NavigationColorPreset[] = [
  {
    id: "default_eco",
    name: "默认生态",
    description: "访达蓝、樱花粉、清雅靛与暖棕琥珀经典搭配",
    swatches: ["#007AFF", "#E11D48", "#4F46E5", "#9A4E12"],
    tokens: {
      browse: { fg: "#007AFF", activeBg: "#0066D6" },
      social: { fg: "#E11D48", activeBg: "#BE123C" },
      media: { fg: "#4F46E5", activeBg: "#4338CA" },
      meta: { fg: "#9A4E12", activeBg: "#7C3F0F" },
    },
  },
  {
    id: "morandi_soft",
    name: "莫兰迪柔光",
    description: "雾霾蓝、干枯玫瑰与鼠尾草灰，柔和护眼",
    swatches: ["#5C7B99", "#A86475", "#5F8373", "#8B7765"],
    tokens: {
      browse: { fg: "#5C7B99", activeBg: "#47627D" },
      social: { fg: "#A86475", activeBg: "#8C4E5D" },
      media: { fg: "#5F8373", activeBg: "#4B6B5D" },
      meta: { fg: "#8B7765", activeBg: "#705E4E" },
    },
  },
  {
    id: "macos_prism",
    name: "macOS 虹彩",
    badge: "当前",
    description: "系统湛蓝、珊瑚橙、翡翠绿与紫罗兰高辨识组合",
    swatches: ["#007AFF", "#F97316", "#10B981", "#8B5CF6"],
    tokens: {
      browse: { fg: "#007AFF", activeBg: "#0066D6" },
      social: { fg: "#F97316", activeBg: "#EA580C" },
      media: { fg: "#10B981", activeBg: "#059669" },
      meta: { fg: "#8B5CF6", activeBg: "#7C3AED" },
    },
  },
  {
    id: "minimal_mono",
    name: "极简同色系",
    description: "博客侧栏统一访达蓝主色调，极净低干扰聚焦阅读",
    swatches: ["#0066D6", "#2563EB", "#4B5563", "#6B7280"],
    tokens: {
      browse: { fg: "#0066D6", activeBg: "#0052AD" },
      social: { fg: "#2563EB", activeBg: "#1D4ED8" },
      media: { fg: "#4B5563", activeBg: "#374151" },
      meta: { fg: "#6B7280", activeBg: "#4B5563" },
    },
  },
  {
    id: "cyber_neon",
    name: "赛博霓虹",
    description: "霓虹青、电光粉、极光紫与琥珀金（暗黑首选）",
    swatches: ["#06B6D4", "#EC4899", "#A855F7", "#F59E0B"],
    tokens: {
      browse: { fg: "#06B6D4", activeBg: "#0891B2" },
      social: { fg: "#EC4899", activeBg: "#DB2777" },
      media: { fg: "#A855F7", activeBg: "#9333EA" },
      meta: { fg: "#F59E0B", activeBg: "#D97706" },
    },
  },
];

export function getNavigationColorPreset(id?: string | null): NavigationColorPreset {
  return (
    NAVIGATION_COLOR_PRESETS.find((preset) => preset.id === id) ||
    NAVIGATION_COLOR_PRESETS.find((preset) => preset.id === "macos_prism") ||
    NAVIGATION_COLOR_PRESETS[0]
  );
}

function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

export function parseNavigationZoneColors(raw: unknown): Partial<NavigationZoneColors> {
  if (!raw) return {};
  let source: unknown = raw;
  if (typeof raw === "string") {
    try {
      source = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return {};
  }

  const record = source as Record<string, unknown>;
  const result: Partial<NavigationZoneColors> = {};

  for (const zone of NAVIGATION_ZONE_IDS) {
    const pair = record[zone];
    if (!pair || typeof pair !== "object" || Array.isArray(pair)) continue;
    const pairObj = pair as Record<string, unknown>;
    const fg = isValidHexColor(pairObj.fg) ? normalizeHex(pairObj.fg).toUpperCase() : "";
    const activeBg = isValidHexColor(pairObj.activeBg) ? normalizeHex(pairObj.activeBg).toUpperCase() : "";
    if (fg || activeBg) {
      result[zone] = { fg, activeBg };
    }
  }

  return result;
}

export function applyNavigationZoneColors(config: {
  enabled: boolean;
  presetId?: string | null;
  customTokens?: Partial<NavigationZoneColors> | null;
}): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  if (!config.enabled) {
    for (const zone of NAVIGATION_ZONE_IDS) {
      root.style.removeProperty(`--rin-nav-zone-${zone}-fg`);
      root.style.removeProperty(`--rin-nav-zone-${zone}-bg`);
    }
    return;
  }

  const preset = getNavigationColorPreset(config.presetId);
  const parsedCustom = parseNavigationZoneColors(config.customTokens);

  for (const zone of NAVIGATION_ZONE_IDS) {
    const basePair = preset.tokens[zone];
    const customPair = parsedCustom[zone];
    const fg = normalizeHex(customPair?.fg || basePair.fg, basePair.fg).toUpperCase();
    const bg = normalizeHex(customPair?.activeBg || basePair.activeBg, basePair.activeBg).toUpperCase();
    setRootVarIfChanged(root, `--rin-nav-zone-${zone}-fg`, fg);
    setRootVarIfChanged(root, `--rin-nav-zone-${zone}-bg`, bg);
  }
}
