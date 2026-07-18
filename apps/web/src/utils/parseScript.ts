/**
 * Script Parser — Splits a large script text into individual episodes.
 * Supports Chinese/Arabic numerals and custom regex patterns.
 */

export interface Episode {
  index: number;
  chapter: string;
  text: string;
}

// Default regex: matches "第X集" with optional title
const DEFAULT_REG = /第[ \t]*([0-9０-９零一二三四五六七八九十百千万]+)[ \t]*集[ \t]*([^\n\r]*)/g;

/**
 * Parse Chinese/Arabic numeral string to number.
 */
function parseNumber(str: string): number {
  // Arabic digits
  if (/^[0-9]+$/.test(str)) return parseInt(str, 10);
  // Full-width digits
  if (/^[０-９]+$/.test(str)) {
    return parseInt(str.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFF10 + 48)), 10);
  }

  // Chinese numerals
  const CN_NUM: Record<string, number> = {
    '零': 0, '一': 1, '二': 2, '三': 3, '四': 4,
    '五': 5, '六': 6, '七': 7, '八': 8, '九': 9,
  };
  const CN_UNIT: Record<string, number> = {
    '十': 10, '百': 100, '千': 1000, '万': 10000,
  };

  // Special: 十X (11-19)
  if (/^十[零一二三四五六七八九]$/.test(str)) {
    return 10 + (CN_NUM[str[1]] ?? 0);
  }

  let result = 0;
  let current = 0;
  for (const ch of str) {
    if (CN_NUM[ch] !== undefined) {
      current = CN_NUM[ch];
    } else if (CN_UNIT[ch] !== undefined) {
      if (ch === '万') {
        result = (result + current) * 10000;
        current = 0;
      } else {
        result += (current || 1) * CN_UNIT[ch];
        current = 0;
      }
    }
  }
  result += current;
  return result || 1;
}

/**
 * Parse a custom regex string like "/pattern/flags" into RegExp.
 */
function parseRegStr(regStr: string): RegExp {
  const match = regStr.match(/^\/(.+)\/([gimsuy]*)$/);
  if (match) {
    const flags = match[2].includes('g') ? match[2] : match[2] + 'g';
    return new RegExp(match[1], flags);
  }
  return new RegExp(regStr, 'g');
}

/**
 * Parse script text into episodes.
 *
 * @param text - The full script text
 * @param customRegStr - Optional custom regex string (e.g. "/第(\d+)集/g")
 * @returns Array of Episode objects sorted by index
 */
export default function parseScript(text: string, customRegStr?: string): Episode[] {
  if (!text || !text.trim()) return [];

  const regex = customRegStr ? parseRegStr(customRegStr) : DEFAULT_REG;
  const matches = [...text.matchAll(regex)];

  // No matches — treat entire text as single episode
  if (matches.length === 0) {
    return [{ index: 1, chapter: '', text: text.trim() }];
  }

  const episodes: Episode[] = [];

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const index = parseNumber(match[1] || '1');
    const titleFromMatch = match[2]?.trim() || '';

    // Content boundaries
    const contentStart = match.index! + match[0].length;
    const contentEnd = i + 1 < matches.length ? matches[i + 1].index! : text.length;
    let content = text.slice(contentStart, contentEnd).trim();

    let chapter: string;
    if (titleFromMatch) {
      // Title on same line as marker
      chapter = titleFromMatch;
    } else {
      // No title — use marker as title, check next line for content
      chapter = `第${index}集`;
      const lines = content.split('\n');
      if (lines.length > 1 && lines[0].trim()) {
        // First line might be the title
        chapter = lines[0].trim();
        content = lines.slice(1).join('\n').trim();
      }
    }

    episodes.push({ index, chapter, text: content });
  }

  return episodes.sort((a, b) => a.index - b.index);
}
