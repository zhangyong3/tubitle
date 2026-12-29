export interface DictionaryDirectoryBundle {
  directoryName: string;
  mdx: File;
  css?: File;
  mddFiles: File[];
}

export interface DirectoryFileEntryLike {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
}

export interface DirectoryHandleLike {
  kind: "directory";
  name: string;
  values(): AsyncIterable<DirectoryFileEntryLike | DirectoryHandleLike>;
}

const DICTIONARY_FILE_EXTENSIONS = [".mdx", ".css", ".mdd"];

export async function collectDictionaryFilesFromDirectoryHandle(
  handle: DirectoryHandleLike,
  maxDepth = 5
): Promise<{ directoryName: string; files: File[] }> {
  const files: File[] = [];
  async function visit(dir: DirectoryHandleLike, depth: number): Promise<void> {
    for await (const entry of dir.values()) {
      if (entry.kind === "file") {
        const lower = entry.name.toLowerCase();
        if (DICTIONARY_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
          files.push(await entry.getFile());
        }
      } else if (entry.kind === "directory" && depth < maxDepth) {
        await visit(entry, depth + 1);
      }
    }
  }
  await visit(handle, 0);
  return { directoryName: handle.name || "已选择的词典目录", files };
}

export function selectDictionaryDirectoryFiles(
  files: File[],
  preferredDirectoryName?: string
): DictionaryDirectoryBundle {
  const mdxFiles = files.filter((file) => file.name.toLowerCase().endsWith(".mdx"));
  if (mdxFiles.length === 0) throw new Error("所选目录中没有找到 MDX 文件");
  const mdx = [...mdxFiles].sort((left, right) => right.size - left.size)[0]!;
  const css = selectMatchingCss(mdx, files.filter((file) => file.name.toLowerCase().endsWith(".css")));
  const mddFiles = files
    .filter((file) => file.name.toLowerCase().endsWith(".mdd"))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
  const allSelected = [mdx, ...(css ? [css] : []), ...mddFiles];
  if (allSelected.some((file) => file.size === 0)) throw new Error("词典目录中包含空文件");
  const relativePath = (mdx as File & { webkitRelativePath?: string }).webkitRelativePath ?? "";
  return {
    directoryName: preferredDirectoryName?.trim() || relativePath.split("/")[0] || "已选择的词典目录",
    mdx,
    css,
    mddFiles
  };
}

function selectMatchingCss(mdx: File, cssFiles: File[]): File | undefined {
  if (cssFiles.length <= 1) return cssFiles[0];
  const dictionaryName = comparableFileName(mdx.name);
  return [...cssFiles].sort((left, right) => {
    const leftName = comparableFileName(left.name);
    const rightName = comparableFileName(right.name);
    return commonPrefixLength(dictionaryName, rightName) - commonPrefixLength(dictionaryName, leftName)
      || right.size - left.size;
  })[0];
}

function comparableFileName(name: string): string {
  return name.replace(/\.[^.]+$/, "").normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

function commonPrefixLength(left: string, right: string): number {
  let length = 0;
  while (length < left.length && length < right.length && left[length] === right[length]) length += 1;
  return length;
}
