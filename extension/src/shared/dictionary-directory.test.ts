import { describe, expect, it } from "vitest";
import {
  collectDictionaryFilesFromDirectoryHandle,
  selectDictionaryDirectoryFiles,
  type DirectoryHandleLike
} from "./dictionary-directory";

function fixture(name: string, size: number): File {
  return { name, size, lastModified: 1 } as File;
}

describe("dictionary directory import", () => {
  it("selects the main MDX, matching CSS and all ordered MDD volumes", () => {
    const selected = selectDictionaryDirectoryFiles([
      fixture("other.css", 500),
      fixture("牛津高阶第9版.css", 300),
      fixture("牛津高阶第9版.mdx", 5_000),
      fixture("牛津高阶第9版.2.mdd", 2_000),
      fixture("牛津高阶第9版.1.mdd", 2_000)
    ], "Oxford Advanced Learner's Dictionary, 9th Ed");
    expect(selected.directoryName).toBe("Oxford Advanced Learner's Dictionary, 9th Ed");
    expect(selected.mdx.name).toBe("牛津高阶第9版.mdx");
    expect(selected.css?.name).toBe("牛津高阶第9版.css");
    expect(selected.mddFiles.map((file) => file.name)).toEqual(["牛津高阶第9版.1.mdd", "牛津高阶第9版.2.mdd"]);
  });

  it("collects only dictionary files recursively from a FileSystemDirectoryHandle", async () => {
    const subDir: DirectoryHandleLike = {
      kind: "directory",
      name: "resources",
      async *values() {
        yield { kind: "file", name: "oald9.1.mdd", getFile: async () => fixture("oald9.1.mdd", 1_200) };
        yield { kind: "file", name: "readme.txt", getFile: async () => { throw new Error("should not read txt"); } };
      }
    };
    const rootDir: DirectoryHandleLike = {
      kind: "directory",
      name: "OALD9",
      async *values() {
        yield { kind: "file", name: "oald9.mdx", getFile: async () => fixture("oald9.mdx", 5_000) };
        yield { kind: "file", name: "oald9.css", getFile: async () => fixture("oald9.css", 300) };
        yield subDir;
      }
    };

    const collected = await collectDictionaryFilesFromDirectoryHandle(rootDir);
    expect(collected.directoryName).toBe("OALD9");
    expect(collected.files.map((file) => file.name)).toEqual(["oald9.mdx", "oald9.css", "oald9.1.mdd"]);
  });
});
