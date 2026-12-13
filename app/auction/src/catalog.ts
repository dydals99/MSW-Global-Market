// 아이템 종류를 MSW 데이터셋 CSV에서 읽는다. 게임과 같은 파일을 읽어 이름과 분류가 어긋나지 않게 한다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";

const MY_DESK = fileURLToPath(new URL("../../../content/RootDesk/MyDesk/", import.meta.url));

export const LANGS = ["ko", "en", "zhTw", "zhCn", "ja"] as const;
export type Lang = (typeof LANGS)[number];

export type ItemOption = { name: string; value: number };

export type ItemTemplate = {
  id: string;
  tab: "weapon" | "armor" | "consume";
  type: string;
  job: string;
  reqLevel: number;
  options: ItemOption[];
  names: Partial<Record<Lang, string>>;
};

function readCsv(path: string): Record<string, string>[] {
  return parse(readFileSync(MY_DESK + path, "utf8"), { bom: true, columns: true, skip_empty_lines: true });
}

// "attack:83|str:5" → [{name: "attack", value: 83}, {name: "str", value: 5}]
function parseOptions(text: string): ItemOption[] {
  const list: ItemOption[] = [];
  for (const part of (text ?? "").split("|")) {
    const m = /^(\w+):(-?\d+)$/.exec(part);
    if (m) {
      list.push({ name: m[1], value: Number(m[2]) });
    }
  }
  return list;
}

export function loadCatalog(): ItemTemplate[] {
  const names = new Map<string, Partial<Record<Lang, string>>>();
  for (const row of readCsv("Glossary/GameTerms.csv")) {
    const entry: Partial<Record<Lang, string>> = {};
    for (const lang of LANGS) {
      if (row[lang]) {
        entry[lang] = row[lang];
      }
    }
    names.set(row.id, entry);
  }
  return readCsv("Shop/ShopItems.csv").map((row) => ({
    id: row.id,
    tab: row.tab as ItemTemplate["tab"],
    type: row.type,
    job: row.job,
    reqLevel: Number(row.reqLevel) || 0,
    options: parseOptions(row.options),
    names: names.get(row.id) ?? {},
  }));
}
