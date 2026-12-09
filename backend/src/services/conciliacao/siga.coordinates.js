"use strict";

function decodeXml(value) {
  return value.replace(
    /&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,
    (_, entity) => {
      const named = {
        amp: "&", lt: "<", gt: ">",
        quot: '"', apos: "'"
      };
      if (entity.startsWith("#x")) {
        return String.fromCodePoint(
          parseInt(entity.slice(2), 16)
        );
      }
      if (entity.startsWith("#")) {
        return String.fromCodePoint(
          Number(entity.slice(1))
        );
      }
      return named[entity];
    }
  );
}

function extractGeometry(xml) {
  const pages = [...xml.matchAll(
    /<page\b[^>]*>([\s\S]*?)<\/page>/g
  )];

  if (!pages.length) throw Error("SIGA_NO_PAGES");

  return pages.map((page, index) => {
    const words = [...page[1].matchAll(
      /<word\b([^>]*)>([\s\S]*?)<\/word>/g
    )].map(m => {
      const box = {};

      for (const key of [
        "xMin", "yMin", "xMax", "yMax"
      ]) {
        const v = new RegExp(
          key + '="([^"]+)"'
        ).exec(m[1]);

        if (!v || !Number.isFinite(Number(v[1]))) {
          throw Error("SIGA_INVALID_COORDINATE");
        }

        box[key] = Number(v[1]);
      }

      if (box.xMax <= box.xMin ||
          box.yMax <= box.yMin) {
        throw Error("SIGA_INVALID_BOX");
      }

      return {
        ...box,
        text: decodeXml(m[2]).trim(),
        y: (box.yMin + box.yMax) / 2
      };
    });

    if (!words.length) {
      throw Error("SIGA_EMPTY_GEOMETRY");
    }

    return {
      page: index + 1,
      pages: pages.length,
      words
    };
  });
}

function groupRows(words, tolerance = 1.5) {
  if (!(tolerance > 0 && tolerance < 5)) {
    throw Error("SIGA_INVALID_TOLERANCE");
  }

  const sorted = [...words].sort(
    (a, b) => a.y - b.y || a.xMin - b.xMin
  );

  const rows = [];

  for (const word of sorted) {
    const last = rows.at(-1);

    if (last &&
        Math.abs(last.y - word.y) <= tolerance) {
      last.words.push(word);
    } else {
      rows.push({ y: word.y, words: [word] });
    }
  }

  for (const row of rows) {
    row.words.sort((a, b) => a.xMin - b.xMin);
  }

  return rows;
}

function reconstructRow(words, columns) {
  const result = {};
  const ordered = [...columns].sort(
    (a, b) => a.min - b.min
  );

  for (let i = 0; i < ordered.length; i++) {
    const c = ordered[i];

    if (!Number.isFinite(c.min) ||
        !Number.isFinite(c.max) ||
        c.min >= c.max ||
        (i && c.min < ordered[i - 1].max) ||
        Object.hasOwn(result, c.key)) {
      throw Error("SIGA_INVALID_COLUMNS");
    }

    result[c.key] = [];
  }

  for (const w of [...words].sort(
    (a, b) => a.xMin - b.xMin
  )) {
    const matches = ordered.filter(c =>
      w.xMin >= c.min && w.xMax <= c.max
    );

    if (matches.length !== 1) {
      throw Error("SIGA_COLUMN_AMBIGUOUS");
    }

    result[matches[0].key].push(w.text);
  }

  return Object.fromEntries(
    Object.entries(result).map(
      ([key, value]) => [key, value.join(" ")]
    )
  );
}

module.exports = {
  extractGeometry,
  groupRows,
  reconstructRow
};
