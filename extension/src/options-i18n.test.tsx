import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_SETTINGS } from "./shared/settings";
import { catalogs } from "./shared/locales/catalogs";
import { UI_LANGUAGES, setUiLanguage } from "./shared/i18n";

const preview = vi.hoisted(() => ({ stateIndex: 0 }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useState: (initial: unknown) => {
    const index = preview.stateIndex++;
    return react.useState(index === 0 ? DEFAULT_SETTINGS : index === 1 ? true : initial);
  } };
});
import { App } from "./options";

function render(language: string, category: "general" | "services" | "dictionary" = "general", languageSetup = false) {
  preview.stateIndex = 0;
  setUiLanguage(language);
  return renderToStaticMarkup(<App initialCategory={category} languageSetup={languageSetup} />);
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
});

it("combines subtitle services with Chrome selected and removes redundant controls", () => {
  const html = render("en", "services");
  expect(html).not.toContain('id="service-mode"');
  expect(html).not.toContain('permission-note');
  expect(html).not.toContain('value="baidu-free"');
  expect(html).not.toContain('value="deepl-free"');
  const providers = html.match(/<select id="provider"[\s\S]*?<\/select>/)?.[0];
  expect(providers).toContain('value="chrome-local" selected=""');
  expect(providers).not.toContain('value="hy-mt-local"');
  expect(html).toContain('id="analysis-service-mode"');
});

it("shows online, offline, and custom dictionaries on the same settings page", () => {
  const html = render("en", "dictionary");
  expect(html).not.toContain('class="compact-settings" hidden=""');
  expect(html).toContain("Online dictionaries");
  expect(html).toContain("Offline dictionary");
  expect(html).toContain('id="custom-dictionary-urls"');
});

it("groups the three language fields and shows onboarding only from the first-install entry", () => {
  const html = render("zh-CN", "general", true);
  const fields = html.match(/<section[^>]+aria-labelledby="language"[\s\S]+?<\/section>/)?.[0];
  expect(fields?.match(/<select /g)).toHaveLength(3);
  expect(fields).toContain('id="learning-language"');
  expect(fields).toContain('id="language-setup-hint"');
  expect(fields).not.toContain('id="history-limit"');
  expect(html).not.toContain("不需要翻译的语言");
  expect(render("zh-CN")).not.toContain('id="language-setup-hint"');
});
