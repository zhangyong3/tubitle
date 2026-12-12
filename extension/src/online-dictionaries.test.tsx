import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OnlineDictionaries } from "./online-dictionaries";
import { DEFAULT_SETTINGS } from "./shared/settings";

it("links to dictionary settings when using the default alone or when no dictionaries are enabled", () => {
  const props = { word: "learn", language: "en", targetLanguage: "zh", historyDays: 30 };
  const render = (overrides: Partial<Parameters<typeof OnlineDictionaries>[0]> = {}) =>
    renderToStaticMarkup(<OnlineDictionaries {...props} providers={DEFAULT_SETTINGS.onlineDictionaries} {...overrides} />);
  const settingsLink = 'href="options.html#dictionary"';

  expect(render()).toContain(settingsLink);
  expect(render()).not.toContain('aria-labelledby="custom-dictionary-heading"');
  expect(render({ providers: ["wordnet", "bing"] })).not.toContain(settingsLink);
  expect(render({ offlineConfigured: true })).not.toContain(settingsLink);
  const custom = render({ customDictionaries: [{ id: "one", name: "My English Dictionary", url: "https://example.com/?q=WORD" }] });
  expect(custom).not.toContain(settingsLink);
  expect(custom).toContain('href="https://example.com/?q=learn"');
  expect(custom).toContain("<bdi>My English Dictionary</bdi>");
  expect(custom).toMatch(/<section class="dictionary-source" aria-label="FreeDictionaryAPI.com"[\s\S]*?<\/section><section class="dictionary-source" aria-labelledby="custom-dictionary-heading"/);
  expect(custom).not.toContain("U1");
  expect(render({ providers: [] })).toContain(settingsLink);
});
