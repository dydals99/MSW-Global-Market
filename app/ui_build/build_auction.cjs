// 원작 경매장 화면(검색/시세/찜목록/판매/완료)을 content/ui/AuctionGroup.ui로 만든다.
// 실행: node app/ui_build/build_auction.cjs [-v]   (어느 폴더에서 실행해도 된다. -v는 lint 경고를 모두 보인다)
// 이 스크립트는 .ui 파일 전체를 새로 쓴다. Maker에서 직접 고친 내용은 다시 실행하면 사라진다.
// 엔티티 이름과 계층은 content/RootDesk/MyDesk/Auction/AuctionUI.mlua가 경로로 찾으므로 함께 맞춰야 한다.
const path = require("path");
process.chdir(path.resolve(__dirname, "../../content"));
const { UIBuilder } = require(path.resolve(".claude/skills/msw-ui-system/scripts/msw_ui_builder.cjs"));

const b = new UIBuilder("AuctionGroup", 1, true);
b.patchComponent("AuctionGroup", "MOD.Core.UIGroupComponent", { GroupOrder: 10 });

// ---------- 색 ----------
const C = {
  bg: "#262626", panel: "#1e1e1e", line: "#3c3c3c", text: "#ffffff", dim: "#8a8a8a", label: "#e6e6e6",
  teal: "#1595a9", tealBorder: "#5fd3e2", hdr: "#29424f", hdrBorder: "#3d6070",
  tab: "#303030", tabBorder: "#4a4a4a", row: "#2e2e2e", rowBorder: "#454545",
  dd: "#3a3a3a", ddBorder: "#1a1a1a", ddArrow: "#2a2a2a", green: "#8cbc1f", greenBorder: "#b9e04a",
  detail: "#28505f", detailBorder: "#4f8a9c", btn: "#2c2c2c", btnBorder: "#555555",
  slot: "#c9c9c9", slotHi: "#ececec", title: "#e8f43a",
};
function rgba(hex, a = 1) {
  const n = parseInt(hex.slice(1), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a };
}

// ---------- 배치 도우미 ----------
// 부모의 왼쪽 위 모서리를 (0,0)으로 보고 x는 오른쪽, y는 아래로 잰다.
const TL = (x, y, w, h) => ({ anchor: "top-left", pos: [x, -y], rect_size: [w, h] });
const TR = (x, y, w, h) => ({ anchor: "top-right", pos: [-x, -y], rect_size: [w, h] }); // x: 오른쪽 끝에서 잰 거리
const TC = (x, y, w, h) => ({ anchor: "top-center", pos: [x, -y], rect_size: [w, h] }); // x: 가운데에서 잰 거리
// 아이콘처럼 가운데를 기준으로 그리는 것
const CTR = (cx, cy, w, h) => ({ anchor: "top-left", pos: [cx, -cy], rect_size: [w, h], pivot: [0.5, 0.5] });

function fit(p, l, t, r, btm) {
  b.patchComponent(p, "MOD.Core.UITransformComponent", { OffsetMin: { x: l, y: btm }, OffsetMax: { x: -r, y: -t } });
}
// stretch-top: 가로는 부모에 맞추고, 세로 위치와 높이는 anchoredPosition·RectSize로 정한다
// (엔진이 늘어나지 않는 축은 OffsetMin/Max가 아니라 이 두 값으로 다시 계산한다).
function fitTop(p, l, r, y, h) {
  const t = b.getComponent(p, "MOD.Core.UITransformComponent");
  const parentW = t.RectSize.x + (t.OffsetMin.x - t.OffsetMax.x);
  b.patchComponent(p, "MOD.Core.UITransformComponent", {
    Pivot: { x: 0.5, y: 1 }, anchoredPosition: { x: (l - r) / 2, y: -y }, RectSize: { x: parentW - l - r, y: h },
    OffsetMin: { x: l, y: -(y + h) }, OffsetMax: { x: -r, y: -y } });
}
function fitBottom(p, l, r, y, h) {
  const t = b.getComponent(p, "MOD.Core.UITransformComponent");
  const parentW = t.RectSize.x + (t.OffsetMin.x - t.OffsetMax.x);
  b.patchComponent(p, "MOD.Core.UITransformComponent", {
    Pivot: { x: 0.5, y: 0 }, anchoredPosition: { x: (l - r) / 2, y: y }, RectSize: { x: parentW - l - r, y: h },
    OffsetMin: { x: l, y: y }, OffsetMax: { x: -r, y: y + h } });
}
function box(p, opt, fill, a = 1) {
  b.sprite(p, { ...opt, color: rgba(fill, a) });
}
function fillBox(p, inset, fill, a = 1) {
  b.sprite(p, { anchor: "stretch", color: rgba(fill, a) });
  fit(p, inset, inset, inset, inset);
}
function shine(p, a = 0.06, h = 40) {
  // 위쪽 절반을 조금 밝게 해 그라데이션처럼 보이게 한다. h는 부모 높이.
  b.sprite(p, { anchor: "stretch-top", color: rgba("#ffffff", a) });
  fitTop(p, 2, 2, 2, Math.max(2, h / 2 - 2));
}
function label(p, s, opt, o = {}) {
  b.text(p, s, { ...opt, size: o.size ?? 22, color: o.color ?? C.text, bold: o.bold ?? true, alignment: o.align ?? 4,
    overflow: o.overflow ?? 0 });
}
function stretchLabel(p, s, o = {}, pad = [0, 0, 0, 0]) {
  label(p, s, { anchor: "stretch" }, o);
  fit(p, pad[0], pad[1], pad[2], pad[3]);
}
// 테두리 있는 버튼. 글자는 자식 Label에 둔다(배경 위에 그려지도록).
function btn(p, text, opt, o = {}) {
  b.button(p, "", { ...opt, bg_color: rgba(o.border ?? o.bg ?? C.btn) });
  if (o.border) fillBox(p + "/Fill", o.inset ?? 2, o.bg ?? C.btn);
  if (o.shine !== false) shine(p + "/Shine", o.shineA ?? 0.06, opt.rect_size[1]);
  if (text !== null) stretchLabel(p + "/Label", text, o, o.pad ?? [0, 0, 0, 0]);
}
function hline(p, opt, color = C.line) {
  box(p, opt, color);
}

// ---------- 아이콘 ----------
// 이 월드에서는 Polygon/Line GUI 렌더러가 그려지지 않아서, 아이콘은 모두 MSW UI 키트 스프라이트로 그린다.
// tint: 흰 단색 그림이라 color로 색을 입힌다. 아니면 원래 색 그대로(color는 곱해진다).
const ICON = {
  search: ["cea0473a89f74a48845301114c6919c2", 50, 50],   // supersimple Tint_Search
  bars: ["434a1a94ffc54184aa303b0d19748127", 40, 40],     // supersimple Tint_Statistic
  check: ["bbc23188bd544d5a9dec38e25e3082bd", 42, 42],    // supersimple Tint_Check
  right: ["654f8b920bb24d109d34066f8f54daf9", 42, 42],    // supersimple Tint_Arrow_Right
  left: ["96841dd80ba04fff97cf57468d3187f8", 42, 42],     // supersimple Tint_Arrow_Left
  refresh: ["4ef31ce06bd34f8d83b8eb2e91c19b41", 52, 52],  // supersimple Tint_Refresh
  box: ["0fd0ee91762549dfa3263fa7aefb081d", 50, 50],      // supersimple Tint_Storage
  down: ["0c2db2ad2c694210ba492d0ab060b5e7", 20, 20],     // simplefantasy Icon_Triangle_Down
  download: ["a714a1eaa4aa46098c0c265110ee91c0", 60, 60], // simplefantasy Icon_Arrow_Down
  star: ["ce3304b16b51400ba63fe6ac6d149eff", 60, 60],     // simplefantasy Icon_Star (컬러)
  coin: ["9b8936f08455493ab28cf7333b33fcbc", 38, 38],     // simplefantasy Icon_Gold (컬러)
  warn: ["5fc9e15f755642319b57a4be0f731651", 27, 27],     // simplefantasy Icon_Alert (컬러)
};
function iconSprite(p, kind, cx, cy, s, color) {
  const [ruid, w, h] = ICON[kind];
  const k = s / Math.max(w, h);
  b.sprite(p, { ...CTR(cx, cy, w * k, h * k), image_ruid: ruid, color: rgba(color), raycast: false });
}
function glyph(p, kind, cx, cy, s, color = "#ffffff") {
  if (kind === "first" || kind === "last") {
    // 화살표 옆에 세로 막대를 붙여 처음/끝으로 보이게 한다.
    const d = kind === "last" ? 1 : -1;
    b.empty(p, { ...CTR(cx, cy, s, s), raycast: false });
    iconSprite(p + "/Arrow", d > 0 ? "right" : "left", s / 2 - d * s * 0.08, s / 2, s * 0.9, color);
    box(p + "/Bar", CTR(s / 2 + d * s * 0.3, s / 2, Math.max(2, s * 0.12), s * 0.6), color);
    return;
  }
  if (kind === "coin" || kind === "warn") color = "#ffffff"; // 컬러 그림은 원래 색으로 둔다
  iconSprite(p, kind, cx, cy, s, color);
}
function checkbox(p, opt, checked) {
  btn(p, null, opt, { bg: "#ffffff", border: "#8a8a8a", inset: 1, shine: false });
  const s = opt.rect_size[0];
  glyph(p + "/Mark", "check", s / 2, s / 2, s * 0.9, "#1c8fb0");
  b.patch(p + "/Mark", { enable: checked });
}
function dropdown(p, opt, text) {
  btn(p, null, opt, { bg: C.dd, border: C.ddBorder, inset: 1, shineA: 0.05 });
  const [w, h] = opt.rect_size;
  label(p + "/Value", text, TL(10, 0, w - h - 14, h), { size: 19, bold: true, align: 3, overflow: 1 });
  box(p + "/ArrowBox", TR(1, 1, h - 2, h - 2), C.ddArrow);
  glyph(p + "/ArrowBox/Arrow", "down", (h - 2) / 2, (h - 2) / 2, 14, "#d0d0d0");
}
function input(p, opt, placeholder = "") {
  b.textInput(p, { ...opt, placeholder, font_size: 19, color: "#111111", bg_color: rgba("#ffffff"), content_type: 0 });
}

// ---------- 열기 버튼(창이 닫혀 있을 때만 보인다) ----------
btn("OpenBtn", "메이플옥션", { anchor: "middle-right", pos: [-24, 160], rect_size: [190, 64] },
  { bg: C.teal, border: C.tealBorder, size: 24 });

// ---------- 창 ----------
b.panel("Window", { anchor: "stretch", color: rgba(C.bg), raycast: true });
fit("Window", 0, 0, 0, 0);

// 제목 줄
label("Window/Title", "메이플옥션", TL(22, 10, 230, 62), { size: 42, color: C.title, align: 3 });
b.patchComponent("Window/Title", "MOD.Core.TextGUIRendererComponent", {
  ColorGradient: true, GradientMode: 2, TopLeftColor: rgba("#f7ff7a"), TopRightColor: rgba("#f7ff7a"),
  BottomLeftColor: rgba("#a6d41a"), BottomRightColor: rgba("#a6d41a"),
  OutlineWidth: 0.2, FaceDilate: 0.2, OutlineColor: rgba("#151515"),
});
hline("Window/TitleBar", TL(254, 22, 3, 38), "#6a6a6a");
label("Window/SubTitle", "MAPLE AUCTION", TL(268, 14, 250, 54), { size: 26, align: 3 });
btn("Window/ExitBtn", "나가기", TL(530, 6, 150, 64), { bg: "#2b2b2b", border: "#151515", size: 24, pad: [0, 0, 26, 0] });
glyph("Window/ExitBtn/Icon", "right", 122, 32, 22);

// 빠른검색
glyph("Window/QuickIcon", "search", 36, 98, 24);
label("Window/QuickLabel", "빠른검색", TL(52, 80, 110, 36), { size: 21, align: 3 });
input("Window/QuickInput", TL(166, 82, 380, 34));
checkbox("Window/ExactCheck", TL(566, 87, 24, 24), true);
label("Window/ExactLabel", "정확히 일치", TL(598, 80, 140, 36), { size: 19, color: "#bdbdbd", bold: false, align: 3 });

// 오른쪽 위: 메소와 SLOT (오른쪽 위 시스템 버튼 자리는 비워 둔다)
btn("Window/Meso", null, TR(300, 74, 220, 40), { bg: "#141414", border: "#3a3a3a", inset: 1, shine: false });
b.patch("Window/Meso", { enable: true });
glyph("Window/Meso/Coin", "coin", 22, 20, 26, "#f0c419");
label("Window/Meso/Value", "0", TL(40, 0, 168, 40), { size: 21, align: 5 });
btn("Window/SlotBtn", "SLOT", TR(184, 74, 96, 40), { bg: "#222222", border: "#0d0d0d", size: 19, pad: [0, 0, 20, 0] });
glyph("Window/SlotBtn/Icon", "right", 80, 20, 16);

// 탭: 너비는 스크립트가 화면 너비에 맞춰 다시 나눈다.
const TABS = [["TabSearch", "검색", "search"], ["TabPrice", "시세", "bars"], ["TabWish", "찜목록", "star"],
  ["TabSell", "판매", "coin"], ["TabDone", "완료", "check"]];
const tabW = (1920 - 28 - 4 * 6) / 5;
TABS.forEach(([name, text, icon], i) => {
  const p = "Window/" + name;
  btn(p, null, TL(14 + i * (tabW + 6), 124, tabW, 62), { bg: C.tab, border: C.tabBorder, inset: 2, shineA: 0.07 });
  b.empty(p + "/Content", { anchor: "middle-center", pos: [0, 0], rect_size: [160, 40] });
  glyph(p + "/Content/Icon", icon, 18, 20, 26, icon === "coin" ? "#ffffff" : "#ffffff");
  label(p + "/Content/Label", text, TL(40, 0, 120, 40), { size: 24, align: 3 });
});
hline("Window/TabLine", { anchor: "stretch-top" });
fitTop("Window/TabLine", 0, 0, 186, 3);
b.patchComponent("Window/TabLine", "MOD.Core.SpriteGUIRendererComponent", { Color: rgba("#3f3f3f") });

// ---------- 페이지 공통 영역 ----------
function page(name) {
  b.empty("Window/" + name, { anchor: "stretch" });
  fit("Window/" + name, 0, 196, 0, 0);
}

// ===== 검색 페이지 =====
page("PageSearch");
const F = "Window/PageSearch/Filter";
box(F, TL(14, 0, 420, 874), C.panel);
const HDRS = [["HdrArmor", "방어구"], ["HdrWeapon", "무기"], ["HdrConsume", "소비아이템"], ["HdrEtc", "기타아이템"]];
HDRS.forEach(([name, text], i) => {
  const p = `${F}/${name}`;
  btn(p, null, TL(0, i * 54, 420, 52), { bg: C.hdr, border: C.hdrBorder, inset: 1, shineA: 0.08 });
  label(p + "/Label", text, TL(16, 0, 300, 52), { size: 22, align: 3 });
  glyph(p + "/Chevron", "down", 392, 26, 22);
});

// 장비(방어구, 무기) 필터
const E = `${F}/EquipBody`;
b.empty(E, TL(0, 54, 420, 600));
label(`${E}/CatLabel`, "아이템분류", TL(18, 12, 200, 34), { size: 20, align: 3 });
dropdown(`${E}/JobDrop`, TL(18, 52, 196, 34), "전체");
dropdown(`${E}/TypeDrop`, TL(226, 52, 180, 34), "전체");
label(`${E}/PotLabel`, "잠재능력", TL(18, 98, 200, 34), { size: 20, align: 3 });
label(`${E}/AddLabel`, "에디셔널 잠재능력", TL(226, 98, 190, 34), { size: 20, align: 3 });
dropdown(`${E}/PotDrop`, TL(18, 138, 196, 34), "전체");
dropdown(`${E}/AddDrop`, TL(226, 138, 180, 34), "전체");
function dashed(p, x, y, w) {
  b.empty(p, TL(x, y, w, 2));
  for (let i = 0, k = 0; i < w; i += 10, k++) box(`${p}/D${k}`, TL(i, 0, Math.min(5, w - i), 2), "#5a5a5a");
}
dashed(`${E}/Sep1`, 18, 188, 388);
label(`${E}/NameLabel`, "아이템명", TL(18, 204, 110, 34), { size: 20, align: 3 });
input(`${E}/NameInput`, TL(124, 206, 282, 32));
glyph(`${E}/NameInput/Icon`, "search", 16, 16, 18, "#555555");
b.patchComponent(`${E}/NameInput`, "MOD.Core.TextGUIRendererComponent", { Padding: { left: 32, right: 6, top: 0, bottom: 0 } });
label(`${E}/LevelLabel`, "레벨범위", TL(18, 246, 110, 34), { size: 20, align: 3 });
input(`${E}/LevelMin`, TL(124, 248, 126, 32)); input(`${E}/LevelMax`, TL(280, 248, 126, 32));
label(`${E}/LevelDash`, "-", TL(250, 246, 30, 34), { size: 20, color: "#9a9a9a" });
label(`${E}/PriceLabel`, "가격", TL(18, 288, 110, 34), { size: 20, align: 3 });
input(`${E}/PriceMin`, TL(124, 290, 126, 32)); input(`${E}/PriceMax`, TL(280, 290, 126, 32));
label(`${E}/PriceDash`, "-", TL(250, 288, 30, 34), { size: 20, color: "#9a9a9a" });
dashed(`${E}/Sep2`, 18, 338, 388);
label(`${E}/DetailLabel`, "세부검색", TL(18, 352, 110, 34), { size: 20, align: 3 });
checkbox(`${E}/AndCheck`, TL(140, 357, 24, 24), true);
label(`${E}/AndLabel`, "AND", TL(168, 352, 50, 34), { size: 18, color: "#c8c8c8", align: 3 });
checkbox(`${E}/OrCheck`, TL(222, 357, 24, 24), false);
label(`${E}/OrLabel`, "OR", TL(250, 352, 40, 34), { size: 18, color: "#c8c8c8", align: 3 });
label(`${E}/MinLabel`, "최소 수치", TL(300, 352, 110, 34), { size: 20, align: 5 });
[0, 1, 2].forEach((i) => {
  dropdown(`${E}/StatDrop${i}`, TL(18, 396 + i * 46, 286, 34), "선택 안 함");
  input(`${E}/StatMin${i}`, TL(316, 397 + i * 46, 90, 32));
});
btn(`${E}/SearchBtn`, "검색시작", TL(266, 540, 140, 46), { bg: C.green, border: C.greenBorder, inset: 1, size: 22, shineA: 0.12 });

// 소비 아이템 필터
const K = `${F}/ConsumeBody`;
b.empty(K, TL(0, 0, 420, 250));
label(`${K}/CatLabel`, "아이템분류", TL(18, 12, 200, 34), { size: 20, align: 3 });
dropdown(`${K}/TypeDrop`, TL(18, 52, 388, 34), "전체");
dashed(`${K}/Sep1`, 18, 104, 388);
label(`${K}/NameLabel`, "아이템명", TL(18, 124, 110, 34), { size: 20, align: 3 });
input(`${K}/NameInput`, TL(124, 126, 282, 32));
glyph(`${K}/NameInput/Icon`, "search", 16, 16, 18, "#555555");
b.patchComponent(`${K}/NameInput`, "MOD.Core.TextGUIRendererComponent", { Padding: { left: 32, right: 6, top: 0, bottom: 0 } });
dashed(`${K}/Sep2`, 18, 176, 388);
btn(`${K}/SearchBtn`, "검색시작", TL(266, 192, 140, 46), { bg: C.green, border: C.greenBorder, inset: 1, size: 22, shineA: 0.12 });

// 결과 목록(찜목록 탭도 이 목록을 함께 쓴다)
const R = "Window/PageSearch/Results";
b.empty(R, { anchor: "stretch" });
fit(R, 452, 0, 14, 0);
label(`${R}/Title`, "| 검색결과", TL(0, 0, 220, 40), { size: 22, align: 3 });
const PAGER = [["First", "first", -150], ["Prev", "left", -110], ["Next", "right", 110], ["Last", "last", 150]];
PAGER.forEach(([name, kind, x]) => {
  btn(`${R}/${name}`, null, TC(x, 4, 34, 30), { bg: "#2f2f2f", border: "#4a4a4a", inset: 1 });
  glyph(`${R}/${name}/Icon`, kind, 17, 15, 18, "#bdbdbd");
});
label(`${R}/PageText`, "1 / 1", TC(0, 0, 140, 38), { size: 22 });
btn(`${R}/Refresh`, null, TR(204, 2, 38, 34), { bg: "#2f2f2f", border: "#5a5a5a", inset: 1 });
glyph(`${R}/Refresh/Icon`, "refresh", 19, 17, 24);
b.button(`${R}/SelToggle`, "", { ...TR(160, 10, 36, 18), bg_color: rgba("#1d1d1d") });
box(`${R}/SelToggle/Knob`, TL(3, 4, 30, 10), "#14a7b9");
label(`${R}/SelLabel`, "선택된 아이템", TR(0, 0, 156, 38), { size: 18, color: "#6f6f6f", bold: false, align: 3 });

box(`${R}/ColHeader`, { anchor: "stretch-top" }, "#151515");
fitTop(`${R}/ColHeader`, 0, 0, 46, 46);
fillBox(`${R}/ColHeader/Fill`, 1, "#383838");
shine(`${R}/ColHeader/Shine`, 0.05, 46);
label(`${R}/ColHeader/Name`, "아이템 이름", TL(90, 0, 260, 46), { size: 20 });
label(`${R}/ColHeader/Price`, "거래가", TC(-60, 0, 200, 46), { size: 20 });
label(`${R}/ColHeader/Qty`, "수량", TC(250, 0, 160, 46), { size: 20 });

for (let i = 0; i < 6; i++) {
  const p = `${R}/Row${i}`;
  b.button(p, "", { anchor: "stretch-top", bg_color: rgba(C.rowBorder) });
  fitTop(p, 0, 0, 100 + i * 90, 82);
  fillBox(`${p}/Fill`, 1, C.row);
  shine(`${p}/Shine`, 0.03, 82);
  box(`${p}/IconFrame`, TL(8, 8, 66, 66), "#9a9a9a");
  fillBox(`${p}/IconFrame/Bg`, 2, "#dedede");
  shine(`${p}/IconFrame/Shine`, 0.35, 66);
  b.sprite(`${p}/IconFrame/Icon`, { ...CTR(33, 33, 56, 56), color: rgba("#ffffff") });
  b.patchComponent(`${p}/IconFrame/Icon`, "MOD.Core.SpriteGUIRendererComponent", { Type: 0, PreserveSprite: 1 });
  label(`${p}/Name`, "", TL(100, 0, 430, 82), { size: 22, bold: false, align: 3, overflow: 1 });
  label(`${p}/Price`, "", TC(-60, 0, 260, 82), { size: 22, bold: false });
  label(`${p}/Qty`, "", TC(250, 0, 160, 82), { size: 22, bold: false });
  btn(`${p}/Star`, null, TR(20, 21, 42, 40), { bg: "#141414", border: "#0a0a0a", inset: 1 });
  glyph(`${p}/Star/Icon`, "star", 21, 20, 24);
}
label(`${R}/Empty`, "검색된 아이템이 없습니다.", { anchor: "top-center", pos: [0, -330], rect_size: [600, 60] }, { size: 22, color: "#9a9a9a", bold: false });

// 선택한 아이템
const D = `${R}/Detail`;
box(D, { anchor: "stretch-top" }, C.detailBorder);
fitTop(D, 0, 0, 650, 210);
fillBox(`${D}/Fill`, 1, C.detail);
shine(`${D}/Shine`, 0.05, 210);
b.empty(`${D}/EmptyState`, { anchor: "middle-center", pos: [0, 0], rect_size: [560, 90] });
glyph(`${D}/EmptyState/Icon`, "box", 40, 45, 54, "#e8eef0");
label(`${D}/EmptyState/Text`, "선택된 아이템이 없습니다.\n목록에서 아이템을 선택해 주세요.", TL(96, 0, 460, 90),
  { size: 22, align: 3 });
b.empty(`${D}/Info`, { anchor: "stretch" });
fit(`${D}/Info`, 0, 0, 0, 0);
box(`${D}/Info/IconFrame`, TL(24, 24, 100, 100), "#9a9a9a");
fillBox(`${D}/Info/IconFrame/Bg`, 2, "#dedede");
shine(`${D}/Info/IconFrame/Shine`, 0.35, 100);
b.sprite(`${D}/Info/IconFrame/Icon`, { ...CTR(50, 50, 84, 84), color: rgba("#ffffff") });
b.patchComponent(`${D}/Info/IconFrame/Icon`, "MOD.Core.SpriteGUIRendererComponent", { Type: 0, PreserveSprite: 1 });
label(`${D}/Info/Name`, "", TL(146, 18, 760, 40), { size: 26, align: 3, overflow: 1 });
label(`${D}/Info/Spec`, "", TL(146, 62, 760, 32), { size: 20, color: "#cfe3ea", bold: false, align: 3, overflow: 1 });
label(`${D}/Info/Options`, "", TL(146, 96, 760, 32), { size: 20, color: "#ffe9a6", bold: false, align: 3, overflow: 1 });
label(`${D}/Info/Desc`, "", TL(146, 130, 760, 64), { size: 18, color: "#b9cdd4", bold: false, align: 0, overflow: 1 });
label(`${D}/Info/Market`, "", TR(24, 18, 300, 120), { size: 20, color: "#ffffff", bold: false, align: 2 });

// 드롭다운을 열면 나오는 목록. 버튼 24개를 미리 만들어 두고 다시 쓴다.
const DL = `${F}/DropList`;
box(DL, TL(18, 100, 300, 300), "#0f0f0f");
b.scrollLayout(`${DL}/Scroll`, { anchor: "stretch", layout_type: 1, spacing: 0, padding: [1, 1, 1, 1], scroll_bar_visible: 1,
  scroll_bar_thickness: 8, v_scroll_dir: 3, scroll_bar_handle_color: rgba("#777777"), scroll_bar_bg_color: rgba("#1a1a1a") });
fit(`${DL}/Scroll`, 0, 0, 0, 0);
for (let i = 0; i < 24; i++) {
  const p = `${DL}/Scroll/Opt${i}`;
  b.button(p, "", { anchor: "top-left", pos: [0, 0], rect_size: [298, 34], bg_color: rgba("#2c2c2c") });
  label(`${p}/Label`, "", TL(10, 0, 270, 34), { size: 19, bold: false, align: 3, overflow: 1 });
}
b.patch(DL, { enable: false });

// ===== 판매 페이지 =====
page("PageSell");
const SELL_TABS = ["장비", "소비", "기타", "설치"];
SELL_TABS.forEach((t, i) => {
  btn(`Window/PageSell/Cat${i}`, t, TL(14, 24 + i * 62, 74, 52),
    { bg: i === 0 ? "#1b1b1b" : "#2c2c2c", border: "#454545", inset: 1, size: 20, color: i === 0 ? C.title : "#ffffff" });
});
const G = "Window/PageSell/Grid";
box(G, TL(98, 22, 740, 650), "#3c3c3c");
fillBox(`${G}/Fill`, 2, "#1d1d1d");
for (let r = 0; r < 7; r++) {
  for (let c = 0; c < 8; c++) {
    const p = `${G}/Slot${r * 8 + c}`;
    box(p, TL(14 + c * 90, 14 + r * 90, 82, 82), "#7c7c7c");
    fillBox(`${p}/Bg`, 2, C.slot);
    box(`${p}/Sheen`, TL(2, 2, 78, 38), "#dedede");
  }
}
const Z = "Window/PageSell/DropZone";
box(Z, TR(14, 22, 830, 700), "#3a3a3a");
fillBox(`${Z}/Fill`, 2, "#1f1f1f");
// 점선 테두리
const ZW = 790, ZH = 660;
b.empty(`${Z}/Dash`, TL(20, 20, ZW, ZH));
let k = 0;
for (let x = 24; x < ZW - 24; x += 28) {
  box(`${Z}/Dash/T${k}`, TL(x, 0, 16, 6), "#e6e6e6");
  box(`${Z}/Dash/B${k++}`, TL(x, ZH - 6, 16, 6), "#e6e6e6");
}
k = 0;
for (let y = 24; y < ZH - 24; y += 28) {
  box(`${Z}/Dash/L${k}`, TL(0, y, 6, 16), "#e6e6e6");
  box(`${Z}/Dash/R${k++}`, TL(ZW - 6, y, 6, 16), "#e6e6e6");
}
glyph(`${Z}/Icon`, "download", 415, 300, 60, "#e6e6e6");
label(`${Z}/Text`, "판매하실 아이템을\nDrag&Drop 해 주세요.", TL(215, 344, 400, 80), { size: 24, color: "#e6e6e6" });

// ===== 완료 페이지 =====
page("PageDone");
const DONE_TABS = [["SubDone", "완료"], ["SubSellRes", "판매예약"], ["SubBuyRes", "구매예약"]];
DONE_TABS.forEach(([name, t], i) => {
  btn(`Window/PageDone/${name}`, t, TL(14 + i * 128, 6, 122, 40),
    { bg: i === 0 ? "#1b1b1b" : "#3b3b3b", border: "#4a4a4a", inset: 1, size: 19, color: i === 0 ? "#ffffff" : "#8f8f8f" });
});
const DP = "Window/PageDone";
PAGER.forEach(([name, kind, x]) => {
  btn(`${DP}/${name}`, null, TC(x, 10, 34, 30), { bg: "#2f2f2f", border: "#4a4a4a", inset: 1 });
  glyph(`${DP}/${name}/Icon`, kind, 17, 15, 18, "#6f6f6f");
});
label(`${DP}/PageText`, "1 / 1", TC(0, 6, 140, 38), { size: 22 });
btn(`${DP}/TakeAll`, "모두받기", TR(62, 6, 140, 40), { bg: "#2b2b2b", border: "#555555", inset: 1, size: 19, pad: [26, 0, 0, 0] });
glyph(`${DP}/TakeAll/Icon`, "download", 24, 20, 20);
btn(`${DP}/Refresh`, null, TR(14, 6, 40, 40), { bg: "#2f2f2f", border: "#5a5a5a", inset: 1 });
glyph(`${DP}/Refresh/Icon`, "refresh", 20, 20, 24);
box(`${DP}/ColHeader`, { anchor: "stretch-top" }, "#151515");
fitTop(`${DP}/ColHeader`, 14, 14, 54, 46);
fillBox(`${DP}/ColHeader/Fill`, 1, "#383838");
shine(`${DP}/ColHeader/Shine`, 0.05, 46);
label(`${DP}/ColHeader/Date`, "거래날짜", TL(40, 0, 180, 46), { size: 20, bold: false });
label(`${DP}/ColHeader/Name`, "아이템이름", TL(300, 0, 260, 46), { size: 20, bold: false });
label(`${DP}/ColHeader/State`, "상태", TC(160, 0, 160, 46), { size: 20, bold: false });
label(`${DP}/ColHeader/Amount`, "금액", TR(260, 0, 160, 46), { size: 20, bold: false });
label(`${DP}/ColHeader/Action`, "처리", TR(40, 0, 140, 46), { size: 20, bold: false });
const N = `${DP}/Notice`;
box(N, { anchor: "stretch-bottom" }, "#5f8f9c");
fitBottom(N, 14, 14, 14, 104);
fillBox(`${N}/Fill`, 1, "#2f5a68");
shine(`${N}/Shine`, 0.07, 104);
b.empty(`${N}/Line1`, { anchor: "top-center", pos: [0, -12], rect_size: [700, 40] });
glyph(`${N}/Line1/WarnL`, "warn", 26, 20, 26, "#ffffff");
glyph(`${N}/Line1/WarnR`, "warn", 674, 20, 26, "#ffffff");
label(`${N}/Line1/Text`, "아이템의 <b>보관 기간</b>은 등록일 또는 완료일로부터 <b>30일</b>입니다.", TL(50, 0, 600, 40),
  { size: 20, color: "#dbe8ec", bold: false });
label(`${N}/Line2`, "판매/구매 완료된 아이템은 완료일 기준 <b>30일</b>, 미판매 / 미구매된 아이템은 등록일 기준 <b>30일</b> 동안 보관되며, 기간 내 수령하지 않을 경우 <b>자동으로 삭제</b>됩니다.",
  { anchor: "top-center", pos: [0, -54], rect_size: [1500, 40] }, { size: 19, color: "#dbe8ec", bold: false });
label(`${DP}/Empty`, "완료된 거래가 없습니다.", { anchor: "top-center", pos: [0, -330], rect_size: [600, 60] }, { size: 22, color: "#8a8a8a", bold: false });

// 컨트롤러 스크립트
b.script("Controller", "script.AuctionUI", { anchor: "stretch" });
// 컨트롤러가 맨 뒤에 그려지도록 순서를 앞으로 당긴다(렌더러가 없어 보이지는 않는다).

const out = "ui/AuctionGroup.ui";
b.write(out, { lint_verbose: process.argv.includes("-v") });
console.log("entities", b.listEntities().length);
