import { expect, it } from "vitest";
import { customDictionaryUrl, parseCustomDictionaries } from "./custom-dictionaries";

it("keeps valid templates in order, reports invalid lines, and encodes lookup text", () => {
  const { urls, invalidLines } = parseCustomDictionaries([
    "https://example.com/WORD?copy=WORD",
    "",
    "javascript:alert(WORD)",
    "https://WORD.example.com/",
    "https://user:password@example.com/?q=WORD",
    "https://dictionary.example/?q=word",
    "https://dictionary.example/#/lookup/WORD",
  ].join("\r\n"));
  expect(invalidLines).toEqual([3, 4, 5, 6]);
  expect(urls).toHaveLength(2);
  expect(customDictionaryUrl(urls[0]!, "日 & /")).toBe("https://example.com/%E6%97%A5%20%26%20%2F?copy=%E6%97%A5%20%26%20%2F");
  expect(customDictionaryUrl(urls[1]!, "test")).toBe("https://dictionary.example/#/lookup/test");
});
