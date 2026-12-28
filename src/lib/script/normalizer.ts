const SATUAN = [
  '',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
  'sepuluh',
  'sebelas',
];

function terbilang(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  if (n === 0) return 'nol';
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${terbilang(n - 10)} belas`;
  if (n < 100) {
    const puluh = Math.floor(n / 10);
    const sisa = n % 10;
    return sisa === 0 ? `${SATUAN[puluh]} puluh` : `${SATUAN[puluh]} puluh ${terbilang(sisa)}`;
  }
  if (n < 200) {
    return n === 100 ? 'seratus' : `seratus ${terbilang(n - 100)}`;
  }
  if (n < 1000) {
    const ratus = Math.floor(n / 100);
    const sisa = n % 100;
    return sisa === 0
      ? `${SATUAN[ratus]} ratus`
      : `${SATUAN[ratus]} ratus ${terbilang(sisa)}`;
  }
  if (n < 2000) {
    return n === 1000 ? 'seribu' : `seribu ${terbilang(n - 1000)}`;
  }
  if (n < 1_000_000) {
    const ribu = Math.floor(n / 1000);
    const sisa = n % 1000;
    return sisa === 0 ? `${terbilang(ribu)} ribu` : `${terbilang(ribu)} ribu ${terbilang(sisa)}`;
  }
  if (n < 1_000_000_000) {
    const juta = Math.floor(n / 1_000_000);
    const sisa = n % 1_000_000;
    return sisa === 0 ? `${terbilang(juta)} juta` : `${terbilang(juta)} juta ${terbilang(sisa)}`;
  }
  if (n < 1_000_000_000_000) {
    const miliar = Math.floor(n / 1_000_000_000);
    const sisa = n % 1_000_000_000;
    return sisa === 0
      ? `${terbilang(miliar)} miliar`
      : `${terbilang(miliar)} miliar ${terbilang(sisa)}`;
  }
  return String(n);
}

const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bdll\./gi, 'dan lain-lain'],
  [/\bdsb\./gi, 'dan sebagainya'],
  [/\bdst\./gi, 'dan seterusnya'],
  [/\byth\./gi, 'yang terhormat'],
  [/\btgl\./gi, 'tanggal'],
  [/\bno\./gi, 'nomor'],
  [/\bs\/d\b/gi, 'sampai dengan'],
  [/\ba\/n\b/gi, 'atas nama'],
  [/\byaitu\b/gi, 'yaitu'],
  [/\byg\b/gi, 'yang'],
  [/\bdgn\b/gi, 'dengan'],
  [/\butk\b/gi, 'untuk'],
  [/\btdk\b/gi, 'tidak'],
];

/**
 * Auto-Normalizer teks Bahasa Indonesia opsional:
 * Mengubah mata uang (Rp), persen (%), singkatan umum, dan angka menjadi teks natural
 * sambil melindungi label dialog, [audio tags], dan <break ... /> SSML.
 */
export function normalizeIndonesianText(input: string): string {
  const placeholders: string[] = [];

  // Proteksi tag audio, SSML break, dan label "Nama:" di awal baris
  let result = input.replace(
    /(\[[^\]\n]{1,40}\]|<break\b[^>]*\/?>|^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9 .'-]{0,34}:(?=\s))/gm,
    (match) => {
      const token = `__NORMKEEP_${placeholders.length}__`;
      placeholders.push(match);
      return token;
    }
  );

  // Mata uang Rupiah: Rp 15.000 / Rp150.000,00
  result = result.replace(
    /\bRp\.?\s*([0-9]{1,3}(?:\.[0-9]{3})+|[0-9]+)(?:,00)?\b/gi,
    (_, numStr: string) => {
      const value = Number(numStr.replace(/\./g, ''));
      if (!Number.isFinite(value)) return _;
      return `${terbilang(value)} rupiah`;
    }
  );

  // Persentase: 50% / 12,5%
  result = result.replace(/\b(\d+)(?:,(\d+))?%/g, (_, whole: string, frac?: string) => {
    const wholeWords = terbilang(Number(whole));
    if (!frac) return `${wholeWords} persen`;
    const fracWords = frac
      .split('')
      .map((d) => terbilang(Number(d)))
      .join(' ');
    return `${wholeWords} koma ${fracWords} persen`;
  });

  // Format jam: 10:30 -> sepuluh tiga puluh
  result = result.replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h: string, m: string) => {
    const hour = Number(h);
    const min = Number(m);
    if (hour > 24 || min > 59) return `${h}:${m}`;
    if (min === 0) return `${terbilang(hour)} tepat`;
    return `${terbilang(hour)} lewat ${terbilang(min)}`;
  });

  // Singkatan umum
  for (const [pattern, replacement] of ABBREVIATIONS) {
    result = result.replace(pattern, replacement);
  }

  // Angka ribuan bertitik (mis. 12.500) atau angka berdiri sendiri (maks 9 digit)
  result = result.replace(
    /\b([0-9]{1,3}(?:\.[0-9]{3})+|[0-9]{1,9})\b/g,
    (match, numStr: string) => {
      const cleaned = numStr.replace(/\./g, '');
      const value = Number(cleaned);
      if (!Number.isFinite(value)) return match;
      return terbilang(value);
    }
  );

  // Kembalikan token yang diproteksi
  result = result.replace(/__NORMKEEP_(\d+)__/g, (_, idxStr: string) => {
    return placeholders[Number(idxStr)] ?? '';
  });

  return result;
}
