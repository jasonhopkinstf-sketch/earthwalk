// Where the newest Windows installer is. The installers are published on the project's GitHub releases
// page, each under its own name (EarthWalk-Setup-0.2.53.exe), so a page that says "download the game" has
// to find out which is the newest. This asks GitHub for the latest release, keeps the answer half an hour,
// and falls back to the releases page itself when GitHub does not answer: `/download` goes to one or the
// other, and the join page (public/join.html) says what the file is called and how big it is.

/** The releases page, for when the newest installer cannot be found: a person can pick it there themselves. */
export const RELEASES_PAGE = "https://github.com/jasonhopkinstf-sketch/earthwalk/releases/latest";
const LATEST_API = "https://api.github.com/repos/jasonhopkinstf-sketch/earthwalk/releases/latest";
const INSTALLER = /^EarthWalk-Setup-[0-9][0-9A-Za-z.-]*\.exe$/;
const KEEP_MS = 30 * 60_000;
const AGAIN_MS = 5 * 60_000;

export interface Installer {
  /** The file's own address, which downloads it. */
  url: string;
  /** Its name, such as EarthWalk-Setup-0.2.53.exe. */
  name: string;
  /** The release it belongs to, without the "v": 0.2.53. */
  version: string;
  /** Its size in megabytes, rounded. */
  mb: number;
}

export interface InstallersOptions {
  /** How the release is asked for (tests give their own). */
  fetch?: typeof fetch;
  now?: () => number;
}

export class Installers {
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  private found: Installer | null = null;
  private askedAt = -Infinity;
  private asking: Promise<Installer | null> | null = null;

  constructor(options: InstallersOptions = {}) {
    this.fetch = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
  }

  /** The newest installer, or null when GitHub has not said (the last one found is kept through a failure). */
  async latest(): Promise<Installer | null> {
    const age = this.now() - this.askedAt;
    if (age < (this.found ? KEEP_MS : AGAIN_MS)) return this.found;
    this.asking ??= this.ask().finally(() => { this.asking = null; });
    return this.asking;
  }

  private async ask(): Promise<Installer | null> {
    this.askedAt = this.now();
    try {
      const res = await this.fetch(LATEST_API, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "earthwalk-server" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      const release = (await res.json()) as { tag_name?: unknown; assets?: unknown };
      const assets = Array.isArray(release.assets) ? release.assets : [];
      for (const a of assets as { name?: unknown; browser_download_url?: unknown; size?: unknown }[]) {
        if (typeof a.name !== "string" || !INSTALLER.test(a.name) || typeof a.browser_download_url !== "string") continue;
        // (Only ever a file of this project's own releases: the address is checked, not trusted.)
        if (!a.browser_download_url.startsWith("https://github.com/jasonhopkinstf-sketch/earthwalk/releases/download/")) continue;
        this.found = {
          url: a.browser_download_url, name: a.name,
          version: String(release.tag_name ?? "").replace(/^v/, "") || a.name.replace(/^EarthWalk-Setup-|\.exe$/g, ""),
          mb: typeof a.size === "number" && a.size > 0 ? Math.round(a.size / 1_048_576) : 0,
        };
        return this.found;
      }
      throw new Error("the latest release has no installer");
    } catch (err) {
      console.error(`installer: ${err instanceof Error ? err.message : String(err)}`);
      return this.found;
    }
  }
}
