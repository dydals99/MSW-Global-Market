// 시험용 매물을 만든다. content/RootDesk/MyDesk/Auction/AuctionMarket.mlua의 MakeSellers·MakeListings를 옮긴 것이다.
// 난수를 같은 순서로 뽑으므로, 첫 바퀴는 게임 안에서 만들던 매물(고정 시드 2011, 3,587건)과 같다.
// 매물이 목표 수보다 적으면 같은 난수를 이어 쓰며 아이템을 한 바퀴씩 더 돈다.
import type { ItemTemplate } from "./catalog.ts";

export type PotentialLine = { name: string; value: number; percent: boolean };

export type SeedListing = {
  templateId: string;
  unitPrice: number;
  qty: number;
  seller: number; // sellers 배열의 번호
  minutesAgo: number;
  grade: number;
  addGrade: number;
  potential: PotentialLine[];
  addPotential: PotentialLine[];
};

export class SeedRandom {
  // Lua의 정수 연산과 같게 BigInt로 계산한다(곱이 2^53을 넘는다).
  private state: bigint;

  constructor(seed: number) {
    this.state = BigInt(seed);
  }

  next(): number {
    this.state = (this.state * 1103515245n + 12345n) % 2147483648n;
    return Number(this.state) / 2147483648;
  }

  // weights[i]는 등급 i(0=없음 … 4=레전드리)의 누적 확률이다.
  pickGrade(weights: number[]): number {
    const r = this.next();
    for (let i = 0; i < weights.length; i++) {
      if (r < weights[i]) {
        return i;
      }
    }
    return weights.length;
  }
}

export function makeSellers(rng: SeedRandom, count: number): string[] {
  // 낱말을 조합한 시험용 이름. 한국어·영어·번체 이용자가 섞인 월드처럼 보이게 한다.
  const pools: [string[], string[]][] = [
    [
      ["푸른", "작은", "빠른", "졸린", "용감한", "하얀", "검은", "달빛", "새벽", "단풍"],
      ["버섯", "슬라임", "달팽이", "돼지", "토끼", "전사", "궁수", "도적", "상인", "여행자"],
    ],
    [
      ["Blue", "Tiny", "Swift", "Sleepy", "Brave", "Snow", "Shadow", "Moon", "Lucky", "Maple"],
      ["Mushroom", "Slime", "Snail", "Pig", "Bunny", "Knight", "Archer", "Rogue", "Trader", "Wanderer"],
    ],
    [
      ["藍色", "小小", "疾風", "愛睏", "勇敢", "白雪", "暗影", "月光", "幸運", "楓葉"],
      ["菇菇", "史萊姆", "蝸牛", "豬豬", "兔兔", "劍士", "弓手", "盜賊", "商人", "旅人"],
    ],
  ];
  const sellers: string[] = [];
  const used = new Set<string>();
  while (sellers.length < count) {
    const p = pools[Math.floor(rng.next() * pools.length)];
    let name = p[0][Math.floor(rng.next() * p[0].length)];
    name += p[1][Math.floor(rng.next() * p[1].length)];
    if (rng.next() < 0.5) {
      name += String(1 + Math.floor(rng.next() * 999));
    }
    if (!used.has(name)) {
      used.add(name);
      sellers.push(name);
    }
  }
  return sellers;
}

type PoolEntry = [string, number[], boolean]; // 능력치, 등급별 값(레어·에픽·유니크·레전드리), %인지

function potentialPool(item: ItemTemplate, bonus: boolean): PoolEntry[] {
  // 원작의 잠재능력 표가 아니라, 등급이 오를수록 커지게 정한 시험용 값이다.
  const atk = item.job === "magician" ? "magicAttack" : "attack";
  const pool: PoolEntry[] = [];
  if (item.tab === "weapon" && item.type !== "shield") {
    if (bonus) {
      pool.push([atk, [6, 10, 12, 14], false], [atk, [0, 3, 6, 9], true], ["damage", [0, 0, 3, 6], true]);
    } else {
      pool.push(
        [atk, [3, 6, 9, 12], true],
        ["damage", [3, 6, 9, 12], true],
        ["bossDamage", [0, 0, 30, 40], true],
        ["ignoreDefense", [0, 0, 30, 35], true],
        ["critRate", [0, 4, 8, 12], true],
      );
    }
  }
  for (const s of ["str", "dex", "int", "luk"]) {
    pool.push(bonus ? [s, [6, 10, 14, 18], false] : [s, [3, 6, 9, 12], true]);
  }
  if (bonus) {
    pool.push(["maxHp", [60, 120, 180, 240], false]);
  } else {
    pool.push(["maxHp", [3, 6, 9, 12], true], ["allStat", [0, 3, 6, 9], true]);
  }
  return pool;
}

function makePotential(rng: SeedRandom, item: ItemTemplate, grade: number, bonus: boolean): PotentialLine[] {
  // 2줄(75%) 또는 3줄(25%). 첫 줄은 그 등급, 둘째 줄부터는 70% 확률로 한 등급 아래 값이다.
  const lines: PotentialLine[] = [];
  if (grade <= 0) {
    return lines;
  }
  const pool = potentialPool(item, bonus);
  const count = rng.next() < 0.25 ? 3 : 2;
  for (let i = 1; i <= count; i++) {
    let g = grade;
    if (i > 1 && grade > 1 && rng.next() < 0.7) {
      g = grade - 1;
    }
    const usable = pool.filter((p) => p[1][g - 1] > 0);
    const pick = usable[Math.floor(rng.next() * usable.length)];
    lines.push({ name: pick[0], value: pick[1][g - 1], percent: pick[2] });
  }
  return lines;
}

function newListing(
  rng: SeedRandom,
  sellerCount: number,
  templateId: string,
  unitPrice: number,
  qty: number,
): SeedListing {
  const seller = Math.floor(rng.next() * sellerCount);
  const minutesAgo = Math.floor(rng.next() * 7 * 24 * 60);
  return { templateId, unitPrice, qty, seller, minutesAgo, grade: 0, addGrade: 0, potential: [], addPotential: [] };
}

export function makeListings(rng: SeedRandom, item: ItemTemplate, sellerCount: number): SeedListing[] {
  // 아이템마다 시세를 먼저 정하고, 판매자마다 그 근처에서 값을 부른다. 매물 수는 아이템마다 크게 다르다.
  const list: SeedListing[] = [];
  if (item.tab === "consume") {
    const base: Record<string, number> = { cube: 1200000, potion: 2500, scroll: 450000, hammer: 1800000 };
    const stack: Record<string, number> = { cube: 30, potion: 300, scroll: 10, hammer: 5 };
    const market = (base[item.type] ?? 10000) * (0.7 + rng.next() * 0.8);
    const r = rng.next();
    const count = 1 + Math.floor(r * r * 15);
    for (let i = 0; i < count; i++) {
      const unit = market * (0.85 + rng.next() * 0.35);
      const qty = 1 + Math.floor(rng.next() * (stack[item.type] ?? 10));
      list.push(newListing(rng, sellerCount, item.id, Math.floor(unit / 100) * 100, qty));
    }
  } else if (rng.next() >= 0.1) {
    const mult = [1, 1.8, 5, 18, 70];
    const level = Math.max(item.reqLevel, 10);
    const market = level * level * 3000 * (0.6 + rng.next() * 1.0);
    const r = rng.next();
    const count = 1 + Math.floor(r * r * 45);
    for (let i = 0; i < count; i++) {
      const grade = rng.pickGrade([0.5, 0.82, 0.95, 0.993]);
      const addGrade = rng.pickGrade([0.8, 0.95, 0.99, 0.999]);
      const price = market * (0.8 + rng.next() * 0.5) * mult[grade] * (1 + addGrade * 0.6);
      const l = newListing(rng, sellerCount, item.id, Math.floor(price / 1000) * 1000, 1);
      l.grade = grade;
      l.addGrade = addGrade;
      l.potential = makePotential(rng, item, grade, false);
      l.addPotential = makePotential(rng, item, addGrade, true);
      list.push(l);
    }
  }
  return list;
}
