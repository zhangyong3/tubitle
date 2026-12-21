import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_SETTINGS } from "./shared/settings";
import { catalogs } from "./shared/locales/catalogs";
import { UI_LANGUAGES, setUiLanguage } from "./shared/i18n";
import { LANGUAGES } from "./shared/languages";

const preview = vi.hoisted(() => ({ stateIndex: 0 }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useState: (initial: unknown) => {
    const index = preview.stateIndex++;
    return react.useState(index === 0 ? DEFAULT_SETTINGS : index === 1 ? true : initial);
  } };
});
import { App } from "./options";

function render(language: string, category: "general" | "services" | "dictionary" | "about" = "general", languageSetup = false) {
  preview.stateIndex = 0;
  setUiLanguage(language);
  return renderToStaticMarkup(<App initialCategory={category} languageSetup={languageSetup} extensionVersion="9.8.7" />);
}

describe("localized settings surface", () => {
  for (const [language] of UI_LANGUAGES) {
    it(`renders ${language} with the product logo and a separate interface language selector`, () => {
      const html = render(language);
      const catalog = catalogs[language]!;
      expect(html).toContain('src="icons/logo.svg"');
      expect(html).toContain('id="ui-language"');
      expect(html).toContain(catalog["界面语言"]);
      expect(html).toContain(catalog["所有更改已保存"]);
      expect(html).toContain('class="compact-settings general-settings"');
      expect(html).not.toContain('class="compact-settings general-settings" hidden=""');
      expect(html).toContain('id="target-language"');
      expect(html).toContain('id="shortcut-togglePlayback"');
      expect(html).toContain('value="Space"');
      expect(html).not.toContain('type="submit"');
      const languageOptions = html.match(/<select id="ui-language"[\s\S]*?<\/select>/)?.[0];
      expect(languageOptions?.match(/<option /g)).toHaveLength(14);
    });
  }

  it("has no Chinese UI remnants in English apart from native language names", () => {
    const html = render("en").replace(/<select id="ui-language"[\s\S]*?<\/select>/, "");
    expect(html).not.toMatch(/\p{Script=Han}/u);
    expect(html).toContain("Subtitle behavior");
  });

  it("moves About out of General and localizes its content in every interface language", () => {
    const general = render("en");
    expect(general).toContain("About Tubitle");
    expect(general).not.toContain("Manage learning history and preferences.");
    expect(general).not.toContain('id="about-title"');
    expect(general).not.toContain("9.8.7");

    for (const [language] of UI_LANGUAGES) {
      const html = render(language, "about");
      const catalog = catalogs[language]!;
      expect(html).toContain(`<h1>${catalog["关于 Tubitle"]}</h1>`);
      expect(html).toContain(`<h2 id="about-title">${catalog["用 YouTube 学英语"]}</h2>`);
      expect(html).toContain(catalog["看你喜欢的视频，弄懂每个词，把听到的英语变成自己的表达。"]);
      expect(html).toContain(catalog["扩展版本 {0}"]!.replace("{0}", "9.8.7"));
      expect(html).toContain(catalog["© {0} Tubitle。保留所有权利。"]!.replace("{0}", String(new Date().getFullYear())));
    }
  });
});

it("combines subtitle services with Chrome selected and removes redundant controls", () => {
  const html = render("en", "services");
  expect(html).not.toContain('id="service-mode"');
  expect(html).not.toContain('permission-note');
  expect(html).not.toContain('value="baidu-free"');
  expect(html).not.toContain('value="deepl-free"');
  const providers = html.match(/<select id="provider"[\s\S]*?<\/select>/)?.[0];
  expect(providers).toContain('value="edge-free" selected=""');
  expect(providers).not.toContain('value="hy-mt-local"');
  expect(html).not.toContain('id="analysis-service-mode"');
  expect(html).toContain('<label for="voice-reply-language">Reply language</label>');
  const replyOptions = html.match(/<select id="voice-reply-language"[\s\S]*?<\/select>/)?.[0] ?? "";
  expect(replyOptions).toContain('<option value="auto" selected="">Auto</option>');
  expect([...replyOptions.matchAll(/<option value="([^"]+)"/g)].map(([, code]) => code))
    .toEqual(["auto", ...LANGUAGES.map(([code]) => code)]);
});

it("shows online, offline, and custom dictionaries on the same settings page", () => {
  const html = render("en", "dictionary");
  expect(html).not.toContain('class="compact-settings" hidden=""');
  expect(html).toContain("Online dictionaries");
  expect(html).toContain("Offline dictionary");
  expect(html).toContain('aria-label="Add custom dictionary"');
  expect(html).toContain('href="https://tubitle.com/offline-dictionary"');
  expect(html).toContain('data-tooltip="How to use the offline dictionary"');
  const chinese = render("zh-CN", "dictionary");
  expect(chinese).toContain('href="https://tubitle.com/zh/offline-dictionary"');
  expect(chinese).toContain('data-tooltip="如何使用离线词典"');
  expect(html).toContain('id="dictionary-languages-bing">Mainly supports English and Chinese');
});

it("groups the language and proficiency fields and shows onboarding only from the first-install entry", () => {
  const html = render("zh-CN", "general", true);
  const fields = html.match(/<section[^>]+aria-labelledby="language"[\s\S]+?<\/section>/)?.[0];
  expect(fields?.match(/<select /g)).toHaveLength(4);
  expect(fields).toContain('id="learning-language"');
  expect(fields).toContain('id="proficiency-level"');
  expect(fields).toContain('id="language-setup-hint"');
  expect(fields).not.toContain('id="history-limit"');
  expect(html).not.toContain("不需要翻译的语言");
  expect(render("zh-CN")).not.toContain('id="language-setup-hint"');
});
