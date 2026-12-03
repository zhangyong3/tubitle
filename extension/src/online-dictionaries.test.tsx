import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OnlineDictionaries } from "./online-dictionaries";
import { DEFAULT_SETTINGS } from "./shared/settings";

it("links to dictionary settings only when WordNet is the sole available dictionary", () => {
  const props = { word: "learn", language: "en", targetLanguage: "zh", historyDays: 30 };
  const render = (overrides: Partial<Parameters<typeof OnlineDictionaries>[0]> = {}) =>
    renderToStaticMarkup(<OnlineDictionaries {...props} providers={DEFAULT_SETTINGS.onlineDictionaries} {...overrides} />);
  const settingsLink = 'href="options.html#dictionary"';

  expect(render()).toContain(settingsLink);
  expect(render({ providers: ["wordnet", "bing"] })).not.toContain(settingsLink);
  expect(render({ offlineConfigured: true })).not.toContain(settingsLink);
  expect(render({ customUrls: "https://example.com/?q=WORD" })).not.toContain(settingsLink);
  expect(render({ providers: [] })).not.toContain(settingsLink);
});
