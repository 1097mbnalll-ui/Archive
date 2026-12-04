// Outbound requests identify the tool generically (Wikimedia asks automated
// clients for a User-Agent); no personal details are sent.
export const UA = "DocumentaryStudio/0.1 (local production tool)";

const request = async (url: string, init?: RequestInit): Promise<Response> => {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...init, headers: { "User-Agent": UA, "Api-User-Agent": UA, ...(init?.headers ?? {}) } });
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      const wait = Number(res.headers.get("retry-after")) || 2 ** attempt * 1.5;
      await new Promise((r) => setTimeout(r, Math.min(30, wait) * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url.split("?")[0]}`);
    return res;
  }
};

export const getJson = async <T>(url: string, init?: RequestInit): Promise<T> => (await (await request(url, init)).json()) as T;
export const getBuffer = async (url: string, init?: RequestInit): Promise<Buffer> => Buffer.from(await (await request(url, init)).arrayBuffer());
