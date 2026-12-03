export function isExtensionContextInvalidated(error: unknown): boolean {
  const message = error instanceof Error ? error.message : error;
  return typeof message === "string" && /extension context invalidated/i.test(message);
}
