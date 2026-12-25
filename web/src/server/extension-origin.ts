export function isExtensionOrigin(origin: string | null): boolean {
  if (!origin) return false;
  return (
    /^(?:moz-extension|safari-web-extension):\/\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(origin) ||
    /^chrome-extension:\/\/[a-p]{32}$/.test(origin)
  );
}
