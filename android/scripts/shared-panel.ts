import { selectDictionaryDirectoryFiles } from "../../extension/src/shared/dictionary-directory";
import { cuesToSentences } from "../../extension/src/content/captions";
export { parseCustomDictionaryUrl, customDictionaryUrl } from "../../extension/src/shared/custom-dictionaries";
export { parseFreeDictionary, wiktionaryEntryUrl } from "../../extension/src/shared/free-dictionary";
export { androidLanguages, androidQuantity, androidStudyLanguages, resolveAndroidLanguage, translateAndroidLabel } from "./study-languages";
import Mdict from "../../extension/vendor/mdict-browser/dist/mdict/mdict.js";
import { analysisSections } from "../../extension/src/shared/analysis-layout";
export { dictionaryTokens } from "../../extension/src/shared/dictionary-lookup";
export { dictionaryLanguage } from "../../extension/src/shared/languages";
import {
  normalizeDictionaryWord,
  selectDictionaryCandidates,
} from "../../extension/src/shared/dictionary-lookup";
import { prepareDictionaryAudio } from "../../extension/src/shared/dictionary-audio";
import { loadDictionaryCss } from "../../extension/src/shared/dictionary-presentation";
import { sanitizeDictionaryHtml } from "../../extension/src/shared/dictionary-sanitize";
import {
  getOfflineDictionaryFile,
  getOfflineDictionaryCss,
  getOfflineDictionaryResourceFiles,
  getOfflineDictionaryCssFile,
  replaceOfflineDictionaryBundle,
} from "../../extension/src/shared/offline-dictionary";

export function splitImportedCaptions(cues: ReadonlyArray<{ start: number; end: number; text: string }>) {
  const sentences = cuesToSentences(cues.map(({ start, end, text }) => ({
    startMs: start * 1000,
    endMs: end * 1000,
    text,
  })), { preserveCueBoundaries: true });
  return sentences.map(({ startMs, endMs, text }) => ({
    start: startMs / 1000,
    end: endMs / 1000,
    text,
  }));
}

let main: Promise<InstanceType<typeof Mdict>> | undefined;
let resources: Promise<InstanceType<typeof Mdict>[]> | undefined;

async function lookup(word: string) {
  const normalized = normalizeDictionaryWord(word);
  if (!normalized) throw new Error("无法识别查询单词");
  main ??= getOfflineDictionaryFile().then((file) => {
    if (!file) throw new Error("请选择离线词典文件");
    return Mdict.build(file);
  });
  const dictionary = await main.catch((error) => {
    main = undefined;
    throw error;
  });
  const { exact, suggestions } = selectDictionaryCandidates(
    normalized,
    await dictionary.getWordList(normalized),
  );
  if (!exact) return { suggestions };
  const definition = await dictionary.getDefinition(exact.offset);
  const css = await loadDictionaryCss(
    dictionary,
    definition,
    await getOfflineDictionaryCss(),
  );
  resources ??= getOfflineDictionaryResourceFiles().then(async (files) => {
    const assets: InstanceType<typeof Mdict>[] = [];
    for (const file of files) assets.push(await Mdict.build(file));
    return assets;
  });
  const companions = await resources.catch(() => {
    resources = undefined;
    return [];
  });
  return {
    css,
    ...(await prepareDictionaryAudio(
      sanitizeDictionaryHtml(definition),
      companions,
    )),
    suggestions,
  };
}

export {
  analysisSections,
  getOfflineDictionaryFile,
  lookup,
};

export async function replaceDictionaryBundle(files: File[] | null) {
  const bundle = files ? selectDictionaryDirectoryFiles(files) : null;
  if (bundle) await Mdict.build(bundle.mdx);
  await replaceOfflineDictionaryBundle(bundle);
  main = undefined;
  resources = undefined;
}

export async function androidDictionaryFiles() {
  const [mdx, css, resources] = await Promise.all([
    getOfflineDictionaryFile(), getOfflineDictionaryCssFile(), getOfflineDictionaryResourceFiles(),
  ]);
  return { mdx, css, resources };
}
