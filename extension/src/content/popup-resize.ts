export interface PopupSize {
  width: number;
  height: number;
}

export interface PopupRect extends PopupSize {
  left: number;
  top: number;
}

export type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const STORAGE_KEY = "tubitle_lookup_popup_size";
const VIEWPORT_MARGIN = 10;
const DEFAULT_MIN_WIDTH = 320;
const DEFAULT_MIN_HEIGHT = 280;

let cachedSize: PopupSize | undefined;

export const POPUP_RESIZE_STYLES = `
  :host(.tubitle-resizing) iframe { pointer-events: none !important; user-select: none !important; }
  .tubitle-rh { position: absolute; z-index: 20; touch-action: none; }
  .tubitle-rh-n { top: -3px; left: 10px; right: 10px; height: 7px; cursor: ns-resize; }
  .tubitle-rh-s { bottom: -3px; left: 10px; right: 10px; height: 7px; cursor: ns-resize; }
  .tubitle-rh-e { top: 10px; bottom: 10px; right: -3px; width: 7px; cursor: ew-resize; }
  .tubitle-rh-w { top: 10px; bottom: 10px; left: -3px; width: 7px; cursor: ew-resize; }
  .tubitle-rh-nw { top: -4px; left: -4px; width: 13px; height: 13px; cursor: nwse-resize; }
  .tubitle-rh-ne { top: -4px; right: -4px; width: 13px; height: 13px; cursor: nesw-resize; }
  .tubitle-rh-sw { bottom: -4px; left: -4px; width: 13px; height: 13px; cursor: nesw-resize; }
  .tubitle-rh-se { bottom: -2px; right: -2px; width: 16px; height: 16px; cursor: nwse-resize; }
  .tubitle-rh-se::after {
    content: "";
    position: absolute;
    right: 5px;
    bottom: 5px;
    width: 8px;
    height: 8px;
    border-right: 2px solid rgba(169, 153, 255, 0.55);
    border-bottom: 2px solid rgba(169, 153, 255, 0.55);
    border-bottom-right-radius: 2px;
    pointer-events: none;
    transition: border-color .15s ease;
  }
  .tubitle-rh-se:hover::after,
  :host(.tubitle-resizing) .tubitle-rh-se::after {
    border-right-color: rgba(189, 174, 255, 0.95);
    border-bottom-color: rgba(189, 174, 255, 0.95);
  }
`;

export function clampPopupSize(
  size: PopupSize,
  viewportWidth: number,
  viewportHeight: number,
  minWidth = DEFAULT_MIN_WIDTH,
  minHeight = DEFAULT_MIN_HEIGHT
): PopupSize {
  const maxWidth = Math.max(minWidth, viewportWidth - VIEWPORT_MARGIN * 2);
  const maxHeight = Math.max(minHeight, viewportHeight - VIEWPORT_MARGIN * 2);
  return {
    width: Math.round(Math.max(minWidth, Math.min(size.width, maxWidth))),
    height: Math.round(Math.max(minHeight, Math.min(size.height, maxHeight))),
  };
}

export function computeResizedRect(
  start: PopupRect,
  edge: ResizeEdge,
  dx: number,
  dy: number,
  viewportWidth: number,
  viewportHeight: number,
  minWidth = DEFAULT_MIN_WIDTH,
  minHeight = DEFAULT_MIN_HEIGHT
): PopupRect {
  let left = start.left;
  let top = start.top;
  let width = start.width;
  let height = start.height;

  const maxRight = viewportWidth - VIEWPORT_MARGIN;
  const maxBottom = viewportHeight - VIEWPORT_MARGIN;

  if (edge.includes("e")) {
    const maxW = Math.max(minWidth, maxRight - start.left);
    width = Math.max(minWidth, Math.min(start.width + dx, maxW));
  } else if (edge.includes("w")) {
    const right = start.left + start.width;
    const minLeft = VIEWPORT_MARGIN;
    const maxLeft = right - minWidth;
    left = Math.max(minLeft, Math.min(start.left + dx, maxLeft));
    width = right - left;
  }

  if (edge.includes("s")) {
    const maxH = Math.max(minHeight, maxBottom - start.top);
    height = Math.max(minHeight, Math.min(start.height + dy, maxH));
  } else if (edge.includes("n")) {
    const bottom = start.top + start.height;
    const minTop = VIEWPORT_MARGIN;
    const maxTop = bottom - minHeight;
    top = Math.max(minTop, Math.min(start.top + dy, maxTop));
    height = bottom - top;
  }

  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function applySavedPopupSize(
  host: HTMLElement,
  defaultWidth: number,
  defaultHeight: number,
  onReady?: () => void
): void {
  const apply = (size: PopupSize) => {
    const clamped = clampPopupSize(size, window.innerWidth, window.innerHeight);
    host.style.width = `${clamped.width}px`;
    host.style.height = `${clamped.height}px`;
    onReady?.();
  };

  if (cachedSize) {
    apply(cachedSize);
    return;
  }

  apply({ width: defaultWidth, height: defaultHeight });

  try {
    const storage = chrome?.storage?.local;
    if (!storage?.get) return;
    void Promise.resolve(storage.get(STORAGE_KEY))
      .then((result) => {
        const saved = result?.[STORAGE_KEY] as Partial<PopupSize> | undefined;
        if (
          saved &&
          typeof saved.width === "number" &&
          typeof saved.height === "number" &&
          Number.isFinite(saved.width) &&
          Number.isFinite(saved.height)
        ) {
          cachedSize = { width: saved.width, height: saved.height };
          if (host.isConnected !== false) {
            apply(cachedSize);
          }
        }
      })
      .catch(() => undefined);
  } catch {
    // Ignore storage unavailability in restricted contexts or tests.
  }
}

function persistPopupSize(size: PopupSize): void {
  cachedSize = { width: size.width, height: size.height };
  try {
    const storage = chrome?.storage?.local;
    if (storage?.set) {
      void Promise.resolve(storage.set({ [STORAGE_KEY]: cachedSize })).catch(
        () => undefined
      );
    }
  } catch {
    // Ignore storage unavailability.
  }
}

const EDGES: ResizeEdge[] = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];

export function attachPopupResize(
  host: HTMLElement,
  root: ShadowRoot,
  signal: AbortSignal,
  options?: { minWidth?: number; minHeight?: number; onResize?: () => void }
): void {
  const minWidth = options?.minWidth ?? DEFAULT_MIN_WIDTH;
  const minHeight = options?.minHeight ?? DEFAULT_MIN_HEIGHT;

  for (const edge of EDGES) {
    const handle = document.createElement("span");
    if (typeof handle.addEventListener !== "function") continue;
    handle.className = `tubitle-rh tubitle-rh-${edge}`;
    handle.setAttribute("aria-hidden", "true");

    handle.addEventListener(
      "mousedown",
      (event) => {
        event.stopPropagation();
      },
      { signal }
    );

    handle.addEventListener(
      "pointerdown",
      (event: PointerEvent) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();

        const rect = host.getBoundingClientRect();
        const startRect: PopupRect = {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        };
        const startX = event.clientX;
        const startY = event.clientY;
        const pointerId = event.pointerId;
        let lastSize: PopupSize = {
          width: startRect.width,
          height: startRect.height,
        };

        host.classList?.add("tubitle-resizing");
        try {
          handle.setPointerCapture?.(pointerId);
        } catch {
          // Ignore if pointer capture is unavailable.
        }

        const dragController = new AbortController();
        const onMove = (moveEvent: PointerEvent) => {
          const next = computeResizedRect(
            startRect,
            edge,
            moveEvent.clientX - startX,
            moveEvent.clientY - startY,
            window.innerWidth,
            window.innerHeight,
            minWidth,
            minHeight
          );
          host.style.left = `${next.left}px`;
          host.style.top = `${next.top}px`;
          host.style.width = `${next.width}px`;
          host.style.height = `${next.height}px`;
          lastSize = { width: next.width, height: next.height };
          options?.onResize?.();
        };

        const finish = () => {
          dragController.abort();
          host.classList?.remove("tubitle-resizing");
          try {
            if (handle.hasPointerCapture?.(pointerId)) {
              handle.releasePointerCapture(pointerId);
            }
          } catch {
            // Ignore.
          }
          persistPopupSize(lastSize);
        };

        handle.addEventListener("pointermove", onMove, {
          signal: dragController.signal,
        });
        handle.addEventListener("pointerup", finish, {
          signal: dragController.signal,
        });
        handle.addEventListener("pointercancel", finish, {
          signal: dragController.signal,
        });
        signal.addEventListener("abort", finish, {
          once: true,
          signal: dragController.signal,
        });
      },
      { signal }
    );

    root.append(handle);
  }
}

export function moveLookupPopup(host: HTMLElement, dx: number, dy: number): void {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const rect = host.getBoundingClientRect();
  const left = Math.max(0, Math.min(rect.left + dx, window.innerWidth - rect.width));
  const top = Math.max(0, Math.min(rect.top + dy, window.innerHeight - rect.height));
  host.style.left = `${left}px`;
  host.style.top = `${top}px`;
}
