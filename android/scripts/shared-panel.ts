import Mdict from "../../extension/vendor/mdict-browser/dist/mdict/mdict.js";
import { analysisSections } from "../../extension/src/shared/analysis-layout";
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
  saveOfflineDictionary,
  saveOfflineDictionaryCss,
  saveOfflineDictionaryResources,
} from "../../extension/src/shared/offline-dictionary";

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
  saveOfflineDictionaryCss,
  saveOfflineDictionaryResources,
};

export async function replaceDictionary(file: File) {
  await saveOfflineDictionary(file);
  main = undefined;
}

export async function replaceResources(files: File[]) {
  await saveOfflineDictionaryResources(files);
  resources = undefined;
}
