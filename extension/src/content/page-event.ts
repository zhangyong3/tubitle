// Firefox isolates extension objects from page scripts, including CustomEvent.detail.
declare const cloneInto: (<T>(value: T, target: Window) => T) | undefined;

export function pageEvent<T>(name: string, detail: T): CustomEvent<T> {
  return new CustomEvent(name, {
    detail: typeof cloneInto === "function" ? cloneInto(detail, window) : detail,
  });
}
