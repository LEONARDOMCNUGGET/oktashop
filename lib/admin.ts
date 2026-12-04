// Админка OKTASHOP: конфигурация и обёртка над GitHub API.
//
// Сайт статический (GitHub Pages), поэтому изменение каталога = коммит в репозиторий
// через GitHub Contents API прямо из браузера, после чего CI пересобирает и публикует.
// Токен (PAT с правами repo) вводит владелец при входе и хранится только в
// localStorage браузера — в бандл и в репозиторий он не попадает.

/** Пароль входа в админку. Сменить здесь же (в CI переменная не задаётся). */
export const ADMIN_PASSWORD = "tebya_vzlomali";

/** Отпечаток пароля: меняется вместе с паролем → старые сессии админки сбрасываются. */
export function adminPasswordFp(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const GITHUB_REPO = "x8haker/oktashop"; // owner/repo
export const GITHUB_BRANCH = "main";

export const CATALOG_PATH = "lib/catalog.json";
export const PRODUCT_IMG_DIR = "public/products";

export interface CatalogJson {
  products: RawProduct[];
  categories: RawCategory[];
}

export interface RawProduct {
  id: string;
  slug: string;
  name: string;
  category: string;
  price: number;
  sizes: string[];
  images: number[];
  isNew: boolean;
  sku: string;
  description: string;
}

export interface RawCategory {
  name: string;
  label: string;
  image: { slug: string; n: number };
}

/** Заказ, который пишет Cloudflare Worker в KV. */
export interface AdminOrder {
  id: string;
  ts: string; // ISO
  type: "order" | "register";
  name: string;
  phone: string;
  city?: string;
  details?: string;
  email?: string;
  items?: { name: string; size: string; qty: number; price: number }[];
  subtotal?: number;
}

const api = (path: string, token: string, init: RequestInit = {}) =>
  fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers || {}),
    },
  });

const repoPath = (p: string) =>
  `/repos/${GITHUB_REPO}/contents/${p.split("/").map(encodeURIComponent).join("/")}`;

async function ghError(res: Response): Promise<string> {
  let msg = `${res.status}`;
  try {
    const j = await res.json();
    if (j?.message) msg = `${res.status}: ${j.message}`;
  } catch {
    /* ignore */
  }
  if (res.status === 401) msg += " — токен недействителен";
  if (res.status === 403) msg += " — нет прав или исчерпан лимит";
  if (res.status === 404) msg += " — не найдено (нет прав на репозиторий?)";
  return msg;
}

/** UTF-8 строка → base64 (для JSON с кириллицей). */
export function utf8ToB64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...Array.from(bytes.subarray(i, i + 0x8000)));
  }
  return btoa(bin);
}

export function b64ToUtf8(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ""));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Файл из <input type=file> → base64. */
export function fileToB64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Чтение файла репозитория: содержимое (text для JSON/текста) + sha для записи. */
export async function ghGetFile(
  token: string,
  path: string
): Promise<{ text: string; sha: string; base64: string }> {
  const res = await api(`${repoPath(path)}?ref=${GITHUB_BRANCH}`, token);
  if (!res.ok) throw new Error(await ghError(res));
  const j = await res.json();
  return { text: b64ToUtf8(j.content), sha: j.sha, base64: j.content.replace(/\s/g, "") };
}

/** Запись файла (создание или обновление — sha необязателен). Возвращает ссылку на коммит. */
export async function ghPutFile(
  token: string,
  path: string,
  content: { text?: string; base64?: string },
  message: string,
  sha?: string
): Promise<string> {
  const res = await api(repoPath(path), token, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      content: content.text !== undefined ? utf8ToB64(content.text) : content.base64,
      branch: GITHUB_BRANCH,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!res.ok) throw new Error(await ghError(res));
  const j = await res.json();
  return j?.commit?.html_url ?? "";
}

/** Удаление файла репозитория. */
export async function ghDeleteFile(
  token: string,
  path: string,
  sha: string,
  message: string
): Promise<string> {
  const res = await api(repoPath(path), token, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, sha, branch: GITHUB_BRANCH }),
  });
  if (!res.ok) throw new Error(await ghError(res));
  const j = await res.json();
  return j?.commit?.html_url ?? "";
}

/** Чтение каталога из репозитория (актуальное, не из бандла). */
export async function ghGetCatalog(token: string): Promise<CatalogJson> {
  const { text } = await ghGetFile(token, CATALOG_PATH);
  return JSON.parse(text) as CatalogJson;
}

/** Запись каталога одним коммитом. */
export async function ghPutCatalog(
  token: string,
  catalog: CatalogJson,
  message: string
): Promise<string> {
  const current = await ghGetFile(token, CATALOG_PATH);
  return ghPutFile(
    token,
    CATALOG_PATH,
    { text: JSON.stringify(catalog, null, 2) + "\n" },
    message,
    current.sha
  );
}

/** Проверка токена: логин владельца. */
export async function ghVerify(token: string): Promise<string> {
  const res = await api("/user", token);
  if (!res.ok) throw new Error(await ghError(res));
  const j = await res.json();
  return j.login as string;
}

/** Путь файла фото товара: public/products/<slug>/01.jpg */
export const productImgPath = (slug: string, n: number) =>
  `${PRODUCT_IMG_DIR}/${slug}/${String(n).padStart(2, "0")}.jpg`;
