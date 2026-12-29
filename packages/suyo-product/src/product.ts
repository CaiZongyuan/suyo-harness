// Public build inputs shared by the renderer, Electron, CLI and packager.
export const product = {
  name: "SUYO",
  slug: "suyo",
  appId: "local.suyo.harness",
  installerName: "SUYO-Setup",
  description: "SUYO Agent Harness",
  attribution: "Unofficial fork of T3 Code. Independent of T3 Tools, Inc.",
  website: "https://suyo.example",
  maintainer: "SUYO <build@suyo.example>",
  mobileUrl: "",
  privacyUrl: "",
  updateFeed: "",
  releasePackage: "",
  installCliOnFirstLaunch: false,
  serverPort: 4773,
  theme: { background: "#292420", accent: "#D2AC66", light: "#82601C" },
  // A single 64-unit mark is rasterized for the OS and drawn inline in the sidebar.
  mark: "M46 13H26a13 13 0 0 0 0 26h12a3 3 0 0 1 0 6H17v9h21a12 12 0 0 0 0-24H26a4 4 0 0 1 0-8h20z",
};

if (!/^[a-z][a-z0-9-]+$/.test(product.slug)) throw new Error("Invalid product slug");

export const homeDirectoryName = `.${product.slug}`;
export const desktopAppId = (development: boolean) =>
  development ? `${product.appId}.dev` : product.appId;
export const desktopProfile = (development: boolean) =>
  development ? `${product.slug}-dev` : product.slug;
export const desktopScheme = desktopProfile;
export const isDesktopProtocol = (protocol: string) =>
  protocol === `${desktopScheme(false)}:` || protocol === `${desktopScheme(true)}:`;

export function updateFeedUrl(
  value = product.updateFeed,
  allowSshCredentials = false,
): string | undefined {
  if (!value.trim()) return undefined;
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    (!allowSshCredentials && (url.username || url.password)) ||
    /(^|\.)(t3\.codes|t3\.tools)\.?$/i.test(url.hostname) ||
    (/^(www\.|api\.)?github\.com\.?$/i.test(url.hostname) &&
      /^\/(repos\/)?pingdotgg\/t3code(\/|$)/i.test(url.pathname))
  ) {
    throw new Error("Configure an independent HTTPS release feed for this build.");
  }
  return url.href;
}
