// Каталог OKTASHOP — данные хранятся в lib/catalog.json (источник правды,
// админка /admin редактирует его через GitHub API, CI пересобирает сайт).
// Здесь — только типы, сборка путей к фото и производные хелперы.
//
// ФОТО: реальные (public/products/<slug>/NN.jpg, progressive JPEG).
// ЦЕНЫ И РАЗМЕРЫ: на фото цен нет — выставлены по рынку Душанба +10–15%.
// Состав ткани, плотность и размерная сетка не указаны, пока не подтверждены продавцом.

import { asset } from "./asset";
import raw from "./catalog.json";

export type Category =
  | "HOODIES"
  | "SWEATSHIRTS"
  | "SETS"
  | "BAGGY JEANS"
  | "JACKETS"
  | "SHOES"
  | "ACCESSORIES"
  | "ASTRE"
  | "OTAKUWEAR";

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: Category;
  price: number; // TJS — цены по рынку Душанба +10–15% (см. FIXES/исследование конкурентов)
  sizes: string[];
  images: string[]; // локальные пути /products/<slug>/NN.jpg
  isNew: boolean;
  sku: string;
  description: string;
}

/** Сырая запись каталога: изображения — номера файлов, путь строится здесь. */
interface RawProduct {
  id: string;
  slug: string;
  name: string;
  category: Category;
  price: number;
  sizes: string[];
  images: number[];
  isNew: boolean;
  sku: string;
  description: string;
}

interface RawCategory {
  name: Category;
  label: string;
  image: { slug: string; n: number };
}

const data = raw as unknown as { products: RawProduct[]; categories: RawCategory[] };

const pimg = (slug: string, n: number, ext = "jpg") =>
  asset(`/products/${slug}/${String(n).padStart(2, "0")}.${ext}`);

export const categories: { name: Category; label: string; image: string }[] =
  data.categories.map((c) => ({
    name: c.name,
    label: c.label,
    image: pimg(c.image.slug, c.image.n),
  }));

/** Бесплатные цены: true — все товары по 0 TJS, false — реальные цены из каталога. */
export const FREE_PRICE = true;

export const products: Product[] = data.products.map((p) => ({
  ...p,
  price: FREE_PRICE ? 0 : p.price,
  images: p.images.map((n) => pimg(p.slug, n)),
}));

export const getBySlug = (slug: string) => products.find((p) => p.slug === slug);

/** Русское название категории для показа покупателю (ключ URL — английский). */
export const catLabel = (c: Category | "ALL") =>
  categories.find((x) => x.name === c)?.label ?? (c === "ALL" ? "ВСЕ" : c);

export const getRelated = (p: Product, n = 4) =>
  products.filter((x) => x.id !== p.id && x.category === p.category).slice(0, n);

/** Размеры для фильтра: S/M/L/XL идут первыми, потом числа (30 < 32 < 40).
 *  Дефолтная сортировка строк давала «30,32,…,L,M,S,XL». */
const sizeRank = (s: string) => {
  const order = ["S", "M", "L", "XL", "XXL"];
  const i = order.indexOf(s);
  return i >= 0 ? i : order.length;
};
export const allSizes = Array.from(new Set(products.flatMap((p) => p.sizes))).sort(
  (a, b) => sizeRank(a) - sizeRank(b) || (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || a.localeCompare(b)
);

export const formatPrice = (v: number) =>
  v === 0 ? "БЕСПЛАТНО" : `${v.toLocaleString("ru-RU")} TJS`;
