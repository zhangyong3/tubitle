import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { AnalysisText } from "./analysis-text";
import { copyAnalysisToClipboard } from "./shared/analysis-copy";
import { getUiLanguage, setUiLanguage } from "./shared/i18n";
import { LANGUAGES } from "./shared/languages";

const uiLanguage = getUiLanguage();
afterEach(() => {
  setUiLanguage(uiLanguage);
  vi.unstubAllGlobals();
});

const samples: Record<(typeof LANGUAGES)[number][0], string> = {
  zh: "豹子擅长在最不理想的地方找到藏身之处。",
  "zh-TW": "豹子擅長在最不理想的地方找到藏身之處。",
  en: "Leopards are good at finding shelter in unlikely places.",
  ja: "ヒョウは、隠れ場所がなさそうな所でもうまく身を隠す。",
  ko: "표범은 숨기 어려운 곳에서도 은신처를 잘 찾는다.",
  fr: "Les léopards trouvent facilement un abri dans les endroits les plus improbables.",
  de: "Leoparden finden selbst an den unwahrscheinlichsten Orten Deckung.",
  es: "Los leopardos encuentran refugio en los lugares más insospechados.",
  pt: "Os leopardos encontram abrigo nos lugares mais improváveis.",
  ru: "Леопарды находят укрытие даже в самых неподходящих местах.",
  it: "I leopardi trovano riparo nei luoghi più impensati.",
  ar: "تجد النمور مأوى حتى في أكثر الأماكن استبعادًا.",
  th: "เสือดาวหาที่ซ่อนได้แม้ในสถานที่ที่ไม่น่าจะมีที่กำบัง",
  vi: "Báo hoa mai tìm được chỗ ẩn nấp ở những nơi khó ngờ nhất.",
};

it.each(LANGUAGES.map(([language]) => language))("renders %s in four distinct sections with independently directed content", (language) => {
  setUiLanguage("en");
  const text = samples[language];
  const value = [
    `翻译：${text}`,
    "", "", "结构：", `${text} “The leopards”`, text,
    "", "词汇：", `- versatile (C1): ${text}`, `- cover (B2): ${text}`,
    "", "短语：", `- find cover: ${text}`,
  ].join("\n");
  const html = renderToStaticMarkup(<AnalysisText value={value} language={language} />);
  const dir = language === "ar" ? "rtl" : "ltr";
  expect(html.match(/<h2[^>]*>([^<]*)<\/h2>/g)).toEqual(["Translation", "Structure", "Vocabulary", "Phrases"].map(
    (title) => `<h2 class="analysis-section-title">${title}</h2>`
  ));
  expect(html).toContain(`<p dir="${dir}" lang="${language}">${text}</p>`);
  expect(html).toContain(`<ul class="analysis-entries" dir="${dir}" lang="${language}"><li>versatile (C1): ${text}</li><li>cover (B2): ${text}</li></ul>`);
  expect(html).toContain(`<li>find cover: ${text}</li>`);
  expect(html).not.toContain("<p></p>");
});

it("formats an older slash-joined analysis without splitting slashes inside definitions", () => {
  const html = renderToStaticMarkup(<AnalysisText value={
    "词汇：versatile：多才 / 适应性强。例: She is versatile. / adept：熟练。例: He is adept."
  } />);
  expect(html).toContain("<li dir=\"auto\">versatile：多才 / 适应性强。例: She is versatile.</li><li dir=\"auto\">adept：熟练。例: He is adept.</li>");
});

it("puts each Japanese vocabulary item and phrase on its own line even with inconsistent slash spacing", () => {
  const value = [
    "詞書。",
    "词汇：versatile（C1）：多才な。例：She is a versatile actor./ adept（C1）：熟練した。例：He is adept at solving puzzles.　/　unpromising（C1）：見込みの薄い。例：They found water. / cover（B2）：隠れ場所。例：The animal found cover.",
    "短语：be adept at ...（…が得意である）：例：She is adept at finding quick solutions. / find cover（身を隠す）：例：The rabbits found cover.／of all the big cats（すべての大型ネコ科動物の中で）：例：It is the smallest of all the big cats / the most unpromising places（最も見込みの薄い場所）：例：They searched there first.",
  ].join("\n");
  const html = renderToStaticMarkup(<AnalysisText value={value} language="ja" />);
  const lists = html.match(/<ul[^>]*>.*?<\/ul>/g) ?? [];
  expect(lists.map((list) => list.match(/<li>/g)?.length)).toEqual([4, 4]);
  expect(lists[0]).toContain("actor.</li><li>adept");
  expect(lists[1]).toContain("big cats</li><li>the most unpromising places");
});

it("keeps the existing Chinese line breaks, definitions with slashes, and full example sentences", () => {
  const value = [
    "词汇：",
    "- versatile：多才 / 适应性强。例：She is versatile.",
    "- cover：掩护 / 遮蔽物。例：The ratio was 1 / 2.",
    "短语：",
    "1. find cover：找到掩体。例：They found cover.",
    "2. be adept at：擅长。例：She is adept at her job.",
  ].join("\n");
  const html = renderToStaticMarkup(<AnalysisText value={value} language="zh" />);
  const lists = html.match(/<ul[^>]*>.*?<\/ul>/g) ?? [];
  expect(lists.map((list) => list.match(/<li>/g)?.length)).toEqual([2, 2]);
  expect(lists[0]).toContain("多才 / 适应性强");
  expect(lists[0]).toContain("1 / 2");
});

it("breaks the Japanese structure paragraph into grammar points", () => {
  const points = [
    "主節は「The leopards are the most versatile of all the big cats」。",
    "コンマ以下の「adept at finding cover in the most unpromising places」は主語 The leopards を補足する形容詞句で、「they are adept ...」の省略を含む。",
    "非定形は動名詞「finding cover」で、前置詞 at の目的語。",
    "修飾は「of all the big cats」が比較の範囲、「in the most unpromising places」が finding を修飾し、「most」が最上級を作る。",
  ];
  const html = renderToStaticMarkup(<AnalysisText value={`结构：${points.join(" ")}`} language="ja" />);
  expect([...html.matchAll(/<li>(.*?)<\/li>/g)].map((match) => match[1])).toEqual(points);
});

it("keeps quoted and parenthesized examples together while splitting unquoted grammar points", () => {
  const html = renderToStaticMarkup(<AnalysisText
    value={'结构：主句引用「Go. Look!」；从句补充条件（如 A；B）。修饰语限定范围。'}
    language="zh"
  />);
  expect([...html.matchAll(/<li>(.*?)<\/li>/g)].map((match) => match[1])).toEqual([
    "主句引用「Go. Look!」；", "从句补充条件（如 A；B）。", "修饰语限定范围。",
  ]);
});

it("respects explicit structure bullets even when an individual explanation contains two sentences", () => {
  const html = renderToStaticMarkup(<AnalysisText value={"结构：\n- Main clause. It contains a verb.\n- Modifier. It describes the subject."} language="en" />);
  expect([...html.matchAll(/<li>(.*?)<\/li>/g)].map((match) => match[1])).toEqual([
    "Main clause. It contains a verb.", "Modifier. It describes the subject.",
  ]);
});

it("preserves a partial heading and plain saved translations", () => {
  const partial = renderToStaticMarkup(<AnalysisText value={"翻译：こんにちは\n\n结构："} language="ja" />);
  expect(partial).toContain('<p dir="ltr" lang="ja">こんにちは</p>');
  expect(partial.match(/<h2/g)).toHaveLength(2);
  const saved = renderToStaticMarkup(<AnalysisText value="翻译：既存の訳文" plain />);
  expect(saved).toBe('<p class="analysis-plain" dir="auto">翻译：既存の訳文</p>');
});

it("shows and copies the background separately once the streamed text arrives", async () => {
  setUiLanguage("en");
  const partial = "短语：spill the tea：爆料。\n语境背景：";
  const background = "“Spill the tea” 是口语俚语，常用于轻松地分享八卦。";
  expect(renderToStaticMarkup(<AnalysisText value={partial} />)).not.toContain("Context and background");

  const value = partial + background;
  const html = renderToStaticMarkup(<AnalysisText value={value} language="zh" />);
  expect(html).toContain(`>Context and background</h2><p dir="ltr" lang="zh">${background}</p>`);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await copyAnalysisToClipboard("She spilled the tea.", value, { language: "zh" });
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining(`\n\nContext and background\n${background}`));
});

it.each(LANGUAGES.map(([language]) => language))("copies %s without dropping characters or line breaks, including on fallback", async (language) => {
  setUiLanguage("en");
  const source = "The leopards find shelter.";
  const analysis = `翻译：${samples[language]}\n结构：${samples[language]}\n词汇：\n- cover (B2): ${samples[language]}`;
  const expected = [
    `Original: ${source}`,
    `Translation\n${samples[language]}`,
    `Structure\n${samples[language]}`,
    `Vocabulary\n- cover (B2): ${samples[language]}`,
  ].join("\n\n");
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new DOMException("Access denied", "NotAllowedError"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const input = { value: "", style: { cssText: "" }, focus: vi.fn(), select: vi.fn(), remove: vi.fn() };
  const previousFocus = { focus: vi.fn() };
  const createElement = vi.fn(() => input);
  const execCommand = vi.fn(() => true);
  vi.stubGlobal("document", { activeElement: previousFocus, createElement, body: { append: vi.fn() }, execCommand });

  await copyAnalysisToClipboard(source, analysis, { language });
  expect(writeText).toHaveBeenCalledWith(expected);
  expect(createElement).not.toHaveBeenCalled();

  await copyAnalysisToClipboard(source, analysis, { language });
  expect(input.value).toBe(expected);
  expect(input.select).toHaveBeenCalledOnce();
  expect(execCommand).toHaveBeenCalledWith("copy");
  expect(input.remove).toHaveBeenCalledOnce();
  expect(previousFocus.focus).toHaveBeenCalledOnce();
});

it("copies localized headings and the same reflowed items shown for an old inline analysis", async () => {
  setUiLanguage("ja");
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await copyAnalysisToClipboard("The leopards find shelter.", [
    "翻译：ヒョウは隠れ場所を見つける。",
    "结构：主節は「The leopards find shelter」。動詞は「find」。",
    "词汇：shelter：隠れ場所。例：They found shelter.／find：見つける。",
    "短语：find shelter：隠れ場所を見つける。 / the leopards：ヒョウ。",
  ].join("\n"), { language: "ja" });
  expect(writeText).toHaveBeenCalledWith([
    "原文：The leopards find shelter.",
    "翻訳\nヒョウは隠れ場所を見つける。",
    "構造\n- 主節は「The leopards find shelter」。\n- 動詞は「find」。",
    "語彙\n- shelter：隠れ場所。例：They found shelter.\n- find：見つける。",
    "フレーズ\n- find shelter：隠れ場所を見つける。\n- the leopards：ヒョウ。",
  ].join("\n\n"));
});

it("copies a saved translation as plain text even if its content resembles a section label", async () => {
  setUiLanguage("en");
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await copyAnalysisToClipboard("Original wording.", "结构：existing wording", { plain: true });
  expect(writeText).toHaveBeenCalledWith("Original: Original wording.\n\n结构：existing wording");
});

it("merges repeated analysis headings without losing streamed grammar points", () => {
  setUiLanguage("en");
  const firstChunk = "翻译：不，是摘要。\n结构：这是省略句。\n结构：";
  const firstRender = renderToStaticMarkup(<AnalysisText value={firstChunk} language="zh" />);
  expect(firstRender).toContain("这是省略句。");
  expect(firstRender.match(/>Structure<\/h2>/g)).toHaveLength(1);

  const value = firstChunk + "主语被省略。\n**词汇**\n- TLDR：摘要。\n结构：系动词是 is。";
  const html = renderToStaticMarkup(<AnalysisText value={value} language="zh" />);
  expect(html.match(/>Structure<\/h2>/g)).toHaveLength(1);
  expect(html).toContain("<li>这是省略句。</li><li>主语被省略。</li><li>系动词是 is。</li>");
  expect(html).toContain(">Vocabulary</h2>");
});
