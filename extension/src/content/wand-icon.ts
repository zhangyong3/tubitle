export const WAND_PATHS = [
  "M3.9 20.1a1.7 1.7 0 0 0 2.4 0L19 7.4a1.7 1.7 0 0 0-2.4-2.4L3.9 17.7a1.7 1.7 0 0 0 0 2.4ZM13.5 8.1l2.4 2.4",
  "M6 3v5M3.5 5.5h5M19 14v5m-2.5-2.5h5",
] as const;

export const WAND_ICON = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    ${WAND_PATHS.map(path => `<path d="${path}"/>`).join("")}
  </svg>
`;
