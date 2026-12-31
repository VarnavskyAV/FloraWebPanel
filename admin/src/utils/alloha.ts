export const MAX_ALLOHA_ENQUEUE_PAGES = 5000;
export const MAX_ALLOHA_PAGE = 1_000_000;

/**
 * Разбирает "1, 2, 5-10" в отсортированный уникальный список страниц Alloha.
 */
export const parseAllohaPages = (raw: string): number[] => {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length === 0) throw new Error('Укажите хотя бы одну страницу или диапазон');

  const pages = new Set<number>();
  const add = (value: number) => {
    if (!Number.isSafeInteger(value) || value < 1 || value > MAX_ALLOHA_PAGE) {
      throw new Error(`Номер страницы должен быть целым числом от 1 до ${MAX_ALLOHA_PAGE}`);
    }
    pages.add(value);
    if (pages.size > MAX_ALLOHA_ENQUEUE_PAGES) {
      throw new Error(`За один раз можно добавить не более ${MAX_ALLOHA_ENQUEUE_PAGES} страниц`);
    }
  };

  for (const token of tokens) {
    const range = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(token);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (from < 1 || to > MAX_ALLOHA_PAGE || from > to) {
        throw new Error(`Некорректный диапазон страниц: ${token}`);
      }
      if (pages.size + (to - from + 1) > MAX_ALLOHA_ENQUEUE_PAGES) {
        throw new Error(`За один раз можно добавить не более ${MAX_ALLOHA_ENQUEUE_PAGES} страниц`);
      }
      for (let page = from; page <= to; page += 1) pages.add(page);
      continue;
    }
    if (!/^\d+$/.test(token)) throw new Error(`Некорректный фрагмент: ${token}`);
    add(Number(token));
  }

  return Array.from(pages).sort((left, right) => left - right);
};
