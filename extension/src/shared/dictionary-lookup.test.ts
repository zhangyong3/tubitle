import { describe, expect, it } from "vitest";
import { dictionaryWordAtOffset, normalizeDictionaryWord, selectDictionaryCandidates } from "./dictionary-lookup";

describe("offline dictionary lookup", () => {
  it("normalizes subtitle punctuation without losing apostrophes", () => {
    expect(normalizeDictionaryWord("‘Couldn't,’")).toBe("couldn't");
  });

  it("only selects an exact entry while preserving suggestions", () => {
    const result = selectDictionaryCandidates("book", [
      { word: "book", offset: 1 },
      { word: "bookcase", offset: 2 }
    ]);
    expect(result.exact?.offset).toBe(1);
    expect(result.suggestions).toEqual(["book", "bookcase"]);
  });

  it("does not display the next alphabetical entry as a definition", () => {
    const result = selectDictionaryCandidates("booj", [{ word: "book", offset: 1 }]);
    expect(result.exact).toBeUndefined();
  });
});

it("looks up the clicked word without splitting contractions or hyphenated words", () => {
  const text = "I couldn’t re-enter.";
  expect(dictionaryWordAtOffset(text, 8)).toEqual({ word: "couldn't", start: 2, end: 10 });
  expect(dictionaryWordAtOffset(text, 14)).toEqual({ word: "re-enter", start: 11, end: 19 });
  expect(dictionaryWordAtOffset("word   other", 5)).toBeUndefined();
  expect(dictionaryWordAtOffset("🐈 中文", 3)).toEqual({ word: "中文", start: 3, end: 5 });
});
