// Simplified characters in names that should be Traditional Chinese: finding
// them, and converting OpenStreetMap's own tags (#609), whose
// `name:zh-Hant` is sometimes Simplified.

// Each simplified character with its Traditional form. Only characters that
// are wrong in any Traditional name (Japanese forms such as 国, 会, 学 are
// shared, and wrong here too); ones Taiwan also writes (台, 岩, 筑 as in 筑波)
// are left out. Common in place names, not every simplified character: a
// clean result isn't proof.
const PAIRS =
  "国國 会會 学學 区區 书書 馆館 园園 门門 东東 车車 马馬 鸟鳥 鱼魚 龙龍 庙廟 场場 " +
  "团團 图圖 广廣 厅廳 长長 乐樂 兴興 华華 师師 归歸 汉漢 汤湯 汇匯 泽澤 济濟 浅淺 " +
  "湾灣 滨濱 滩灘 灯燈 灵靈 点點 热熱 爱愛 现現 环環 画畫 礼禮 离離 种種 积積 称稱 " +
  "稳穩 穷窮 窑窯 竞競 简簡 粮糧 纪紀 纯純 纳納 纸紙 线線 练練 组組 细細 织織 终終 " +
  "经經 绍紹 结結 绕繞 绘繪 给給 络絡 绝絕 统統 继繼 续續 绿綠 编編 罗羅 职職 联聯 " +
  "聪聰 肃肅 胜勝 脑腦 脚腳 艺藝 节節 苏蘇 药藥 莲蓮 获獲 营營 萧蕭 蓝藍 虑慮 虽雖 " +
  "蚕蠶 补補 装裝 观觀 规規 视視 览覽 觉覺 认認 讨討 让讓 训訓 议議 记記 讲講 许許 " +
  "论論 设設 访訪 证證 评評 识識 诉訴 词詞 试試 诗詩 诚誠 话話 语語 说說 请請 诸諸 " +
  "诺諾 读讀 课課 谁誰 调調 谈談 谢謝 贝貝 负負 贡貢 财財 责責 败敗 货貨 质質 贩販 " +
  "购購 贯貫 贵貴 贸貿 费費 贺賀 资資 赏賞 赛賽 赞贊 赵趙 趋趨 跃躍 踪蹤 轨軌 转轉 " +
  "轮輪 软軟 轻輕 载載 较較 辆輛 辉輝 输輸 边邊 达達 过過 运運 还還 这這 进進 远遠 " +
  "违違 连連 迟遲 适適 选選 递遞 逻邏 遗遺 邓鄧 邮郵 邻鄰 郑鄭 酱醬 释釋 针針 钟鐘 " +
  "钢鋼 钱錢 铁鐵 铃鈴 银銀 铜銅 铺鋪 链鏈 销銷 锁鎖 锅鍋 锋鋒 锦錦 键鍵 镇鎮 镜鏡 " +
  "闪閃 闭閉 问問 闲閑 间間 闻聞 闽閩 阁閣 阅閱 队隊 阳陽 阴陰 阵陣 阶階 际際 陆陸 " +
  "陈陳 险險 随隨 隐隱 难難 雾霧 静靜 韩韓 页頁 顶頂 项項 顺順 须須 顾顧 顿頓 预預 " +
  "领領 颐頤 频頻 题題 颜顏 额額 风風 飞飛 饭飯 饮飲 饰飾 饼餅 驻駐 驿驛 骑騎 鸡雞 " +
  "鸣鳴 鸿鴻 鹤鶴 鹰鷹 麦麥 齐齊 齿齒 卧臥 兰蘭 岛島";

const TRADITIONAL_OF: ReadonlyMap<string, string> = new Map(
  PAIRS.split(" ").map((pair) => [pair[0], pair[1]]),
);

/** The simplified characters in `text`, each once. */
export const simplifiedIn = (text: string): string[] => [
  ...new Set([...text].filter((c) => TRADITIONAL_OF.has(c))),
];

/** `text` with the simplified characters simplifiedIn finds converted. */
export const toTraditional = (text: string): string =>
  [...text].map((c) => TRADITIONAL_OF.get(c) ?? c).join("");
