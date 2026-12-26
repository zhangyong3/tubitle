// Safari may serialize its extension UUID with different casing in MessageEvent.origin.
export function panelOrigin(origin: string): string {
  return origin.startsWith("safari-web-extension://") ? origin.toLowerCase() : origin;
}
