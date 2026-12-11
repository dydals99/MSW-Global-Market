// 원작 경매장 화면(검색/찜목록/판매/완료)을 content/ui/AuctionGroup.ui로 만든다.
// 실행: node app/ui_build/build_auction.cjs [-v]   (어느 폴더에서 실행해도 된다. -v는 lint 경고를 모두 보인다)
// 이 스크립트는 .ui 파일 전체를 새로 쓴다. Maker에서 직접 고친 내용은 다시 실행하면 사라진다.
// 엔티티 이름과 계층은 content/RootDesk/MyDesk/Auction/AuctionUI.mlua가 경로로 찾으므로 함께 맞춰야 한다.
//
// 그림은 원작 화면에서 잘라 그룹 리소스(auction_*)로 올린 것이다. 늘리면 흐려지므로 원래 크기(1배)로 그린다.
// 창은 원작 게임 영역과 같은 1264x802 크기로 화면 가운데에 띄운다. 좌표는 원작 게임 영역 픽셀(제목 표시줄 제외)이다.
const path = require("path");
process.chdir(path.resolve(__dirname, "../../content"));
const { UIBuilder } = require(path.resolve(".claude/skills/msw-ui-system/scripts/msw_ui_builder.cjs"));

const S = 1; // 원작 픽셀 = UI 픽셀
const WIN_W = 1264, WIN_H = 802;
const u = (v) => Math.round(v * S * 10) / 10;

// key: [RUID, 너비, 높이] (너비·높이는 원작 화면 픽셀)
const RU = {
  logo: ["00000001b40033008ac76489b4432876", 283, 28],
  exit: ["00000001b400330006b138b20407bc23", 110, 45],
  quickLabel: ["00000001b40033006113543661623e1d", 87, 24],
  quickInput: ["00000001b4003300d88718f1b4e8dd16", 281, 23],
  hdrCheckOn: ["00000001b4003300f5668d374dc396ec", 15, 15],
  hdrCheckOff: ["00000001b4003300615cd2e7ef655ec7", 15, 15],
  exactLabel: ["00000001b4003300d4b63c7bbb4a5d27", 67, 19],
  mesoField: ["00000001b4003300ac817f9683d61ec4", 160, 27],
  coin: ["00000001b40033008441230736982c91", 21, 21],
  slot: ["00000001b4003300324e22f6da294bab", 69, 30],
  headerSep: ["00000001b4003300929feb196bf5c09d", 1264, 15], // 왼쪽 끝에 섞여 있던 필터 패널 윗선을 지운 그림
  bgTex: ["00000001b400330042574f5719dc361a", 260, 74],
  tabOn: ["00000001b40033009ffb3f8afe7a20fa", 244, 46],
  tabOff: ["00000001b4003300272500fb05fb9170", 244, 46],
  tabSearch: ["00000001b4003300edf664096c1ccd46", 59, 23],
  tabPrice: ["00000001b40033003cfd2f0db94ae8a7", 64, 22],
  tabWish: ["00000001b4003300053fb237c5d91b93", 84, 24],
  tabSell: ["00000001b4003300740d3a870426f61f", 67, 24],
  tabDone: ["00000001b4003300638b4534fc54b425", 74, 24],
  catOn: ["00000001b400330076ca2f98107c2e4c", 306, 40],
  catOff: ["00000001b40033004418feb599f83d57", 306, 40],
  catArrow: ["00000001b40033005c39ba4d89d48743", 21, 18],
  lblArmor: ["00000001b4003300bbfc67967c002e60", 51, 22],
  lblWeapon: ["00000001b40033001fee7b748ec735f8", 48, 22],
  lblConsume: ["00000001b4003300d33e7fe54dcda9f9", 90, 23],
  lblEtc: ["00000001b40033003f4902bef5838ba9", 91, 24],
  filterTex: ["00000001b4003300ff94bdb1a85db058", 266, 232],
  ddMedium: ["00000001b40033002ba24ecf7854640e", 133, 26],
  ddDetail: ["00000001b4003300a6290307dc83b800", 204, 26],
  ddWide: ["00000001b400330055edee4deb556d76", 284, 27],
  nameInput: ["00000001b400330032ec8b24297fa701", 214, 25],
  rangeInput: ["00000001b4003300dce50ddfe6397456", 99, 25],
  minInput: ["00000001b40033008cd85a4a24e8ed6a", 65, 24],
  rangeSep: ["00000001b400330013ffaf5d75b0d032", 10, 10],
  checkOn: ["00000001b4003300a77ce90afea73b2f", 18, 18],
  checkOff: ["00000001b400330072922fc33517ec08", 18, 18],
  searchBtn: ["00000001b4003300eaac3533322d70ba", 111, 35],
  dashed: ["00000001b4003300076deae28ce9dcd3", 283, 4],
  lblCategory: ["00000001b40033005c69b82ec0851c08", 74, 20],
  lblPotential: ["00000001b40033008978a7fc1d62469c", 61, 21],
  lblAddPotential: ["00000001b40033007bdb0e29b4a481f2", 127, 21],
  lblItemName: ["00000001b4003300848617bc45b23c99", 61, 21],
  lblLevel: ["00000001b4003300ba62b54066a851ed", 62, 18],
  lblPrice: ["00000001b40033000e37f036c79fcbd8", 37, 19],
  lblDetail: ["00000001b400330013b3743da7f504c7", 65, 21],
  lblAnd: ["00000001b4003300333d3b21d3852ee5", 38, 18],
  lblOr: ["00000001b40033001db344fc03c8a9f1", 29, 18],
  lblMinimum: ["00000001b4003300efff546f2bcd164f", 66, 21],
  resultTitle: ["00000001b4003300fbfd0b54985e01cb", 74, 24],
  pFirstOff: ["00000001b4003300323a87f9c8e56496", 26, 20],
  pPrevOff: ["00000001b40033002da1551e5973aa33", 26, 20],
  pNext: ["00000001b4003300de9ded93e37103df", 27, 20],
  pLast: ["00000001b4003300b7ed3b62ef52b267", 27, 20],
  refresh: ["00000001b4003300fb072072e6e227d8", 29, 27],
  selInd: ["00000001b4003300fc35f0144fe2f618", 27, 14],
  selLabel: ["00000001b40033002e2ffaa1107b9fe4", 84, 19],
  rcolBlank: ["00000001b4003300561bfae53fa500d7", 907, 34],
  row: ["00000001b4003300a447aed1b9a778cc", 906, 65],
  slotEmpty: ["00000001b4003300ef92855d4ded2127", 54, 54],
  star: ["00000001b4003300b3b13f0c798996a5", 25, 23],
  noticeBlank: ["00000001b40033002b2b06b558b339af", 906, 88],
  container: ["00000001b4003300aeea7896dbbf1d48", 933, 648],
  rcol0: ["00000001b40033001cbe3a0f9cfad8a3", 80, 21],
  rcol1: ["00000001b4003300cdce5315f3238eb9", 50, 21],
  rcol2: ["00000001b4003300e1c5b11dde49adcc", 37, 24],
  nosel: ["00000001b40033002c6ccbd4e08df332", 320, 50],
  sellCatOn: ["00000001b40033004931726fe96f5ede", 54, 39],
  sellCatOff: ["00000001b4003300a05209900ab256e0", 54, 40],
  invGrid: ["00000001b4003300fe9d90cadb4ef79d", 562, 487],
  dropBlank: ["00000001b4003300cc3de529d082028b", 608, 532],
  dropText: ["00000001b40033008107dcbdb07ef99c", 213, 123],
  doneSub: ["00000001b4003300a11b4d58a726aa7f", 93, 29],
  sellRes: ["00000001b400330023dba5e5f47e17ad", 93, 29],
  buyRes: ["00000001b400330016e1cb1485de4b0f", 93, 29],
  receiveAll: ["00000001b4003300a04d28882b435980", 102, 29],
  pNextOff: ["00000001b400330063ea00035632a877", 26, 19],
  pLastOff: ["00000001b4003300f14906685dbfe022", 26, 19],
  dcolBlank: ["00000001b40033007febc593086fa313", 1238, 36],
  storageBlank: ["00000001b400330063a1adcf208b6f0a", 1238, 59],
  storageText: ["00000001b40033005ed531be70ba119e", 950, 48],
  doneContainer: ["00000001b400330090e3106928a6cf23", 1250, 597],
  dcol0: ["00000001b4003300b75dbfe7e8db796a", 62, 20],
  dcol1: ["00000001b4003300e1dd515d7b8c07c8", 76, 21],
  dcol2: ["00000001b400330035001a8a65dbbbfb", 34, 20],
  dcol3: ["00000001b40033006a61d7713149681a", 33, 21],
  dcol4: ["00000001b40033008ca70b5fa45ef2de", 33, 20],
};

const b = new UIBuilder("AuctionGroup", 1, true);
b.patchComponent("AuctionGroup", "MOD.Core.UIGroupComponent", { GroupOrder: 10 });

const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const CLEAR = { r: 1, g: 1, b: 1, a: 0 };
function rgba(hex, a = 1) {
  const n = parseInt(hex.slice(1), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a };
}

// ---------- 배치 도우미 (값은 원작 픽셀) ----------
// 부모의 왼쪽 위 모서리를 (0,0)으로 보고 x는 오른쪽, y는 아래로 잰다.
const TL = (x, y, w, h) => ({ anchor: "top-left", pos: [u(x), -u(y)], rect_size: [u(w), u(h)] });
const TR = (r, y, w, h) => ({ anchor: "top-right", pos: [-u(r), -u(y)], rect_size: [u(w), u(h)] }); // r: 오른쪽 끝에서 잰 거리
const TC = (cx, y, w, h) => ({ anchor: "top-center", pos: [u(cx), -u(y)], rect_size: [u(w), u(h)] }); // cx: 가운데에서 잰 중심
const MC = (dx, dy, w, h) => ({ anchor: "middle-center", pos: [u(dx), -u(dy)], rect_size: [u(w), u(h)] });

const T = "MOD.Core.UITransformComponent";
// 부모 안쪽 여백(왼, 위, 오른, 아래)으로 늘린다.
function fit(p, l, t, r, btm) {
  b.patchComponent(p, T, { OffsetMin: { x: u(l), y: u(btm) }, OffsetMax: { x: -u(r), y: -u(t) } });
}
// stretch-top: 가로는 부모에 맞추고 세로 위치와 높이는 anchoredPosition·RectSize로 정한다
// (엔진이 늘어나지 않는 축은 OffsetMin/Max가 아니라 이 두 값으로 다시 계산한다).
function fitTop(p, l, r, y, h) {
  const t = b.getComponent(p, T);
  const parentW = t.RectSize.x + (t.OffsetMin.x - t.OffsetMax.x);
  const [L, R, Y, H] = [u(l), u(r), u(y), u(h)];
  b.patchComponent(p, T, {
    Pivot: { x: 0.5, y: 1 }, anchoredPosition: { x: (L - R) / 2, y: -Y }, RectSize: { x: parentW - L - R, y: H },
    OffsetMin: { x: L, y: -(Y + H) }, OffsetMax: { x: -R, y: -Y } });
}
function fitBottom(p, l, r, y, h) {
  const t = b.getComponent(p, T);
  const parentW = t.RectSize.x + (t.OffsetMin.x - t.OffsetMax.x);
  const [L, R, Y, H] = [u(l), u(r), u(y), u(h)];
  b.patchComponent(p, T, {
    Pivot: { x: 0.5, y: 0 }, anchoredPosition: { x: (L - R) / 2, y: Y }, RectSize: { x: parentW - L - R, y: H },
    OffsetMin: { x: L, y: Y }, OffsetMax: { x: -R, y: Y + H } });
}
// stretch-left: 너비는 고정, 세로는 부모 위·아래 여백에 맞춘다(부모 높이 parentH는 UI 픽셀).
function fitLeft(p, x, w, top, btm, parentH) {
  const [X, W, Tp, Bt] = [u(x), u(w), u(top), u(btm)];
  b.patchComponent(p, T, {
    AnchorsMin: { x: 0, y: 0 }, AnchorsMax: { x: 0, y: 1 }, AlignmentOption: 12, Pivot: { x: 0, y: 0.5 },
    anchoredPosition: { x: X, y: (Bt - Tp) / 2 }, RectSize: { x: W, y: parentH - Tp - Bt },
    OffsetMin: { x: X, y: Bt }, OffsetMax: { x: X + W, y: -Tp } });
}
// 가로로 늘어나는 띠 안의 칸(가격·수량, 완료 탭 열 제목)은 가운데(TC)에 두기만 한다.
// 엔진이 불러올 때 앵커를 정렬 프리셋으로 되돌리므로, 원작 비율 위치는 AuctionUI.mlua의 PlaceColumns가 정한다.

// 그림 한 장. sliced는 9-slice로 늘린다(경계는 리소스에 적어 두었다). tiled는 원래 크기로 반복한다.
function img(p, key, opt, o = {}) {
  const type = o.tiled ? 2 : o.sliced ? 1 : 0;
  b.sprite(p, { ...opt, image_ruid: RU[key][0], color: o.color ?? WHITE, sprite_type: type, raycast: o.raycast ?? false });
}
// 그림을 원래 크기로 (x, y)에 둔다.
function imgAt(p, key, x, y, o = {}) {
  const [, w, h] = RU[key];
  img(p, key, TL(x, y, w, h), o);
}
function imgBtn(p, key, opt, o = {}) {
  const type = o.sliced ? 1 : 0;
  b.button(p, "", { ...opt, image_ruid: RU[key][0], bg_color: WHITE, sprite_type: type });
}
function label(p, s, opt, o = {}) {
  b.text(p, s, { ...opt, size: o.size ?? u(14), color: o.color ?? "#ffffff", bold: o.bold ?? false,
    alignment: o.align ?? 4, overflow: o.overflow ?? 0 });
}
function input(p, key, opt, padLeft = 6) {
  b.textInput(p, { ...opt, placeholder: "", font_size: u(13), color: "#111111", bg_color: WHITE,
    image_ruid: RU[key][0], sprite_type: 0, content_type: 0 });
  b.patchComponent(p, "MOD.Core.TextGUIRendererComponent", { Padding: { left: u(padLeft), right: u(4), top: 0, bottom: 0 } });
}
// 체크박스: 빈 상자 그림 위에 체크된 그림(Mark)을 겹쳐 두고 Mark를 켜고 끈다.
function checkbox(p, off, on, x, y, checked) {
  const [, w, h] = RU[off];
  imgBtn(p, off, TL(x, y, w, h));
  img(p + "/Mark", on, TL(0, 0, w, h));
  b.patch(p + "/Mark", { enable: checked });
}
// 드롭다운: 글자 없는 그림 위에 고른 값(Value)을 글자로 쓴다. 화살표는 그림에 들어 있다.
function dropdown(p, key, x, y, text) {
  const [, w, h] = RU[key];
  imgBtn(p, key, TL(x, y, w, h));
  label(p + "/Value", text, TL(7, 0, w - 36, h), { size: u(13), bold: true, align: 3, overflow: 1 });
}

// ---------- 열기 버튼(창이 닫혀 있을 때만 보인다) ----------
imgBtn("OpenBtn", "tabOn", { anchor: "middle-right", pos: [-24, 160], rect_size: [200, 62] }, { sliced: true });
label("OpenBtn/Label", "메이플옥션", { anchor: "stretch" }, { size: 24, bold: true });
fit("OpenBtn/Label", 0, 0, 0, 0);

// ---------- 창 ----------
img("Window", "bgTex", MC(0, 0, WIN_W, WIN_H), { tiled: true, raycast: true });
// 얇은 테두리: 창 바로 바깥에 밝은 선 1px(Edge), 그 바깥에 검은 선 1px(Outline). 창 안쪽은 가리지 않는다.
[["Edge", 1, rgba("#8a8a8a")], ["Outline", 2, rgba("#000000")]].forEach(([name, d, color]) => {
  const p = "Window/" + name;
  b.empty(p, { anchor: "stretch" });
  fit(p, 0, 0, 0, 0);
  const line = (side, anchor) => b.sprite(`${p}/${side}`, { anchor, color, raycast: false });
  line("Top", "stretch-top"); fitTop(`${p}/Top`, -d, -d, -d, 1);
  line("Bottom", "stretch-bottom"); fitBottom(`${p}/Bottom`, -d, -d, -d, 1);
  line("Left", "stretch-left"); fitLeft(`${p}/Left`, -d, 1, -d, -d, WIN_H);
  line("Right", "stretch-left"); fitLeft(`${p}/Right`, WIN_W + d - 1, 1, -d, -d, WIN_H);
});

// 위쪽 줄: 원작 화면 233728(25번) 기준
imgAt("Window/Logo", "logo", 16, 15);
imgBtn("Window/ExitBtn", "exit", TL(315, 4, 110, 45));
imgAt("Window/QuickLabel", "quickLabel", 16, 56);
input("Window/QuickInput", "quickInput", TL(106, 56, 281, 23), 10);
checkbox("Window/ExactCheck", "hdrCheckOff", "hdrCheckOn", 397, 61, true);
imgAt("Window/ExactLabel", "exactLabel", 417, 59);
// 오른쪽: 닉네임, 메소, SLOT (오른쪽 끝 시스템 버튼 자리는 비워 둔다)
label("Window/Nickname", "", TR(389, 55, 200, 28), { size: u(15), color: "#f0c000", bold: true, align: 5, overflow: 1 });
img("Window/Meso", "mesoField", TR(216, 56, 160, 27));
imgAt("Window/Meso/Coin", "coin", 3, 3);
label("Window/Meso/Value", "0", TL(28, 0, 127, 27), { size: u(13), bold: true, align: 5 });
imgBtn("Window/SlotBtn", "slot", TR(135, 55, 69, 30));

// 탭 다섯 개: 왼쪽 15, 너비 244, 간격 250(사이 6), 높이 46. 원작 25·26번 화면의 선택된 탭에서 잰 값.
// Label 위치는 원작에서 잰 탭 가운데와 글자 그림 가운데의 차이다.
const TABS = [["TabSearch", "tabSearch", -4.5, -1.5], ["TabPrice", "tabPrice", -6, -2], ["TabWish", "tabWish", 1, -1],
  ["TabSell", "tabSell", -0.5, -1], ["TabDone", "tabDone", 0, -1]];
TABS.forEach(([name, key, dx, dy], i) => {
  const p = "Window/" + name;
  imgBtn(p, "tabOff", TL(15 + i * 250, 92, 244, 46), { sliced: true });
  img(p + "/Sel", "tabOn", { anchor: "stretch" }, { sliced: true });
  fit(p + "/Sel", 0, 0, 0, 0);
  b.patch(p + "/Sel", { enable: i === 0 });
  const [, w, h] = RU[key];
  img(p + "/Label", key, MC(dx, dy, w, h));
});
img("Window/HeaderSep", "headerSep", { anchor: "stretch-top" }, { sliced: true });
fitTop("Window/HeaderSep", 0, 0, 139, 15);

// ---------- 페이지 ----------
function page(name, l = 0, r = 0) {
  b.empty("Window/" + name, { anchor: "stretch" });
  fit("Window/" + name, l, 0, r, 0);
}

// ===== 검색 페이지 (25번 화면) =====
page("PageSearch");
const F = "Window/PageSearch/Filter";
img(F, "filterTex", { anchor: "stretch-left" }, { tiled: true });
fitLeft(F, 14, 306, 157, 0, u(WIN_H));
const HDRS = [["HdrArmor", "lblArmor"], ["HdrWeapon", "lblWeapon"], ["HdrConsume", "lblConsume"], ["HdrEtc", "lblEtc"]];
HDRS.forEach(([name, key], i) => {
  const p = `${F}/${name}`;
  imgBtn(p, "catOff", TL(0, i * 40, 306, 40), { sliced: true });
  img(p + "/Sel", "catOn", { anchor: "stretch" }, { sliced: true });
  fit(p + "/Sel", 0, 0, 0, 0);
  imgAt(p + "/Label", key, 11, 7);
  imgAt(p + "/Chevron", "catArrow", 274, 10);
});

// 장비(방어구, 무기) 필터. 원작 화면 233806에서 잰 몸통 기준 좌표.
const E = `${F}/EquipBody`;
b.empty(E, TL(0, 40, 306, 454));
imgAt(`${E}/CatLabel`, "lblCategory", 12, 11);
dropdown(`${E}/JobDrop`, "ddMedium", 13, 41, "전체");
dropdown(`${E}/TypeDrop`, "ddMedium", 158, 41, "전체");
imgAt(`${E}/PotLabel`, "lblPotential", 12, 78);
imgAt(`${E}/AddLabel`, "lblAddPotential", 162, 78);
dropdown(`${E}/PotDrop`, "ddMedium", 13, 103, "전체");
dropdown(`${E}/AddDrop`, "ddMedium", 158, 103, "전체");
imgAt(`${E}/Sep1`, "dashed", 11, 139);
imgAt(`${E}/NameLabel`, "lblItemName", 12, 154);
input(`${E}/NameInput`, "nameInput", TL(80, 153, 214, 25), 22);
imgAt(`${E}/LevelLabel`, "lblLevel", 12, 187);
input(`${E}/LevelMin`, "rangeInput", TL(80, 184, 99, 25));
imgAt(`${E}/LevelDash`, "rangeSep", 182, 191);
input(`${E}/LevelMax`, "rangeInput", TL(195, 184, 99, 25));
imgAt(`${E}/PriceLabel`, "lblPrice", 12, 215);
input(`${E}/PriceMin`, "rangeInput", TL(80, 212, 99, 25));
imgAt(`${E}/PriceDash`, "rangeSep", 182, 219);
input(`${E}/PriceMax`, "rangeInput", TL(195, 212, 99, 25));
imgAt(`${E}/Sep2`, "dashed", 11, 246);
imgAt(`${E}/DetailLabel`, "lblDetail", 12, 261);
checkbox(`${E}/AndCheck`, "checkOff", "checkOn", 115, 263, true);
imgAt(`${E}/AndLabel`, "lblAnd", 134, 262);
checkbox(`${E}/OrCheck`, "checkOff", "checkOn", 178, 263, false);
imgAt(`${E}/OrLabel`, "lblOr", 197, 262);
imgAt(`${E}/MinLabel`, "lblMinimum", 229, 261);
[0, 1, 2].forEach((i) => {
  dropdown(`${E}/StatDrop${i}`, "ddDetail", 13, 288 + i * 37, "선택 안 함");
  input(`${E}/StatMin${i}`, "minInput", TL(229, 289 + i * 37, 65, 24));
});
imgBtn(`${E}/SearchBtn`, "searchBtn", TL(183, 404, 111, 35));

// 소비 아이템 필터 (30번 화면에서 잰 몸통 기준 좌표)
const K = `${F}/ConsumeBody`;
b.empty(K, TL(0, 0, 306, 199));
imgAt(`${K}/CatLabel`, "lblCategory", 12, 11);
dropdown(`${K}/TypeDrop`, "ddWide", 13, 40, "전체");
imgAt(`${K}/Sep1`, "dashed", 11, 69);
imgAt(`${K}/NameLabel`, "lblItemName", 12, 98);
input(`${K}/NameInput`, "nameInput", TL(80, 97, 214, 25), 22);
imgAt(`${K}/Sep2`, "dashed", 11, 145);
imgBtn(`${K}/SearchBtn`, "searchBtn", TL(183, 153, 111, 35));

// 결과 목록(찜목록 탭도 함께 쓴다). 왼쪽 345, 오른쪽 여백 12, 위 153.
const R = "Window/PageSearch/Results";
b.empty(R, { anchor: "stretch" });
fit(R, 345, 153, 12, 0);
img(`${R}/Container`, "container", { anchor: "stretch" }, { sliced: true });
fit(`${R}/Container`, -15, 0, -11, 1);
imgAt(`${R}/Title`, "resultTitle", 1, 7);
label(`${R}/WishTitle`, "| 찜목록", TL(1, 7, 160, 24), { size: u(15), bold: true, align: 3 });
b.patch(`${R}/WishTitle`, { enable: false });
// 쪽 넘기기: 결과 영역 가운데에서 잰 중심 위치
[["First", "pFirstOff", -80.5, 26], ["Prev", "pPrevOff", -50.5, 26], ["Next", "pNext", 47, 27], ["Last", "pLast", 77, 27]]
  .forEach(([name, key, cx, w]) => imgBtn(`${R}/${name}`, key, TC(cx, 9, w, 20)));
label(`${R}/PageText`, "1 / 1", TC(0, 7, 60, 24), { size: u(15), bold: true });
imgBtn(`${R}/Refresh`, "refresh", TR(122, 6, 29, 27));
imgBtn(`${R}/SelToggle`, "selInd", TR(89, 13, 27, 14));
img(`${R}/SelLabel`, "selLabel", TR(2, 8, 84, 19));

img(`${R}/ColHeader`, "rcolBlank", { anchor: "stretch-top" }, { sliced: true });
fitTop(`${R}/ColHeader`, 0, 0, 35, 34);
imgAt(`${R}/ColHeader/Name`, "rcol0", 140, 5);
img(`${R}/ColHeader/Price`, "rcol1", TC(0, 5, 50, 21));
img(`${R}/ColHeader/Qty`, "rcol2", TC(0, 5, 37, 24));

for (let i = 0; i < 6; i++) {
  const p = `${R}/Row${i}`;
  imgBtn(p, "row", { anchor: "stretch-top" }, { sliced: true });
  fitTop(p, 0, 1, 74 + i * 66.6, 65);
  // 고른 줄은 Fill에 반투명 청록을 깐다(스크립트가 색을 바꾼다).
  b.sprite(`${p}/Fill`, { anchor: "stretch", color: CLEAR, raycast: false });
  fit(`${p}/Fill`, 1, 1, 1, 1);
  imgAt(`${p}/IconFrame`, "slotEmpty", 6, 5);
  b.sprite(`${p}/IconFrame/Icon`, { ...MC(0, 0, 44, 44), color: WHITE, sprite_type: 0 });
  b.patchComponent(`${p}/IconFrame/Icon`, "MOD.Core.SpriteGUIRendererComponent", { PreserveSprite: 1 });
  label(`${p}/Name`, "", TL(77, 0, 360, 65), { size: u(14), align: 3, overflow: 1 });
  label(`${p}/Price`, "", TC(0, 0, 200, 65), { size: u(14) });
  label(`${p}/Qty`, "", TC(0, 0, 140, 65), { size: u(14) });
  imgBtn(`${p}/Star`, "star", TR(32, 20, 25, 23));
}
label(`${R}/Empty`, "검색된 아이템이 없습니다.", TC(0, 230, 500, 40), { size: u(15) });

// 선택한 아이템 칸(원작 높이 88)
const D = `${R}/Detail`;
img(D, "noticeBlank", { anchor: "stretch-top" }, { sliced: true });
fitTop(D, 0, 1, 474, 88);
img(`${D}/EmptyState`, "nosel", MC(0, 0, 320, 50));
b.empty(`${D}/Info`, { anchor: "stretch" });
fit(`${D}/Info`, 0, 0, 0, 0);
imgAt(`${D}/Info/IconFrame`, "slotEmpty", 14, 17);
b.sprite(`${D}/Info/IconFrame/Icon`, { ...MC(0, 0, 44, 44), color: WHITE, sprite_type: 0 });
b.patchComponent(`${D}/Info/IconFrame/Icon`, "MOD.Core.SpriteGUIRendererComponent", { PreserveSprite: 1 });
label(`${D}/Info/Name`, "", TL(84, 8, 520, 22), { size: u(15), bold: true, align: 3, overflow: 1 });
label(`${D}/Info/Spec`, "", TL(84, 31, 520, 17), { size: u(11.5), color: "#cfe3ea", align: 3, overflow: 1 });
label(`${D}/Info/Options`, "", TL(84, 48, 520, 17), { size: u(11.5), color: "#ffe9a6", align: 3, overflow: 1 });
label(`${D}/Info/Desc`, "", TL(84, 65, 560, 17), { size: u(11), color: "#b9cdd4", align: 3, overflow: 1 });
label(`${D}/Info/Market`, "", TR(16, 8, 260, 72), { size: u(13), align: 5 });

// 드롭다운을 열면 나오는 목록. 버튼 24개를 미리 만들어 두고 다시 쓴다.
const DL = `${F}/DropList`;
b.sprite(DL, { ...TL(13, 67, 204, 220), color: rgba("#0f0f0f") });
b.scrollLayout(`${DL}/Scroll`, { anchor: "stretch", layout_type: 1, spacing: 0, padding: [1, 1, 1, 1], scroll_bar_visible: 1,
  scroll_bar_thickness: u(6), v_scroll_dir: 3, scroll_bar_handle_color: rgba("#777777"), scroll_bar_bg_color: rgba("#1a1a1a") });
fit(`${DL}/Scroll`, 0, 0, 0, 0);
for (let i = 0; i < 24; i++) {
  const p = `${DL}/Scroll/Opt${i}`;
  b.button(p, "", { anchor: "top-left", pos: [0, 0], rect_size: [u(200), u(25)], bg_color: rgba("#2c2c2c") });
  b.text(`${p}/Label`, "", { anchor: "top-left", pos: [u(7), 0], rect_size: [u(186), u(25)], size: u(13), color: "#ffffff",
    alignment: 3, overflow: 1 });
}
b.patch(DL, { enable: false });

// ===== 판매 페이지 (26번 화면) =====
page("PageSell");
const SELL_TABS = [["장비", 179, 39], ["소비", 224, 40], ["기타", 270, 40], ["설치", 315, 41]];
SELL_TABS.forEach(([t, y, h], i) => {
  const p = `Window/PageSell/Cat${i}`;
  imgBtn(p, "sellCatOff", TL(14, y, 54, h), { sliced: true });
  img(p + "/Sel", "sellCatOn", { anchor: "stretch" }, { sliced: true });
  fit(p + "/Sel", 0, 0, 0, 0);
  label(p + "/Label", t, { anchor: "stretch" }, { size: u(15), bold: true }); // 원작 글자 26x13px에 맞춘 크기
  fit(p + "/Label", 0, 0, 0, 0);
});
imgAt("Window/PageSell/Grid", "invGrid", 78, 165);
const Z = "Window/PageSell/DropZone";
img(Z, "dropBlank", { anchor: "stretch-top" }, { sliced: true });
fitTop(Z, 653, 3, 165, 532);
img(`${Z}/Text`, "dropText", MC(0, -1.5, 213, 123));

// ===== 완료 페이지 (27번 화면). 페이지 왼쪽 18, 오른쪽 여백 8 =====
page("PageDone", 18, 8);
const DP = "Window/PageDone";
img(`${DP}/Container`, "doneContainer", { anchor: "stretch" }, { sliced: true });
fit(`${DP}/Container`, -7, 154, -5, 0);
imgBtn(`${DP}/SubDone`, "doneSub", TL(0, 162, 93, 29));
imgBtn(`${DP}/SubSellRes`, "sellRes", TL(96, 162, 93, 29));
imgBtn(`${DP}/SubBuyRes`, "buyRes", TL(192, 162, 93, 29));
[["First", "pFirstOff", -82], ["Prev", "pPrevOff", -52], ["Next", "pNextOff", 48], ["Last", "pLastOff", 79]]
  .forEach(([name, key, cx]) => imgBtn(`${DP}/${name}`, key, TC(cx, 167, 26, 19)));
label(`${DP}/PageText`, "1 / 1", TC(0, 164, 60, 24), { size: u(15), bold: true });
imgBtn(`${DP}/TakeAll`, "receiveAll", TR(37, 162, 102, 29));
imgBtn(`${DP}/Refresh`, "refresh", TR(3, 163, 29, 27));
img(`${DP}/ColHeader`, "dcolBlank", { anchor: "stretch-top" }, { sliced: true });
fitTop(`${DP}/ColHeader`, 0, 0, 195, 36);
[7, 6, 7, 6, 7].forEach((y, i) => {
  const [, w, h] = RU["dcol" + i];
  img(`${DP}/ColHeader/Col${i}`, "dcol" + i, TC(0, y, w, h));
});
const N = `${DP}/Notice`;
img(N, "storageBlank", { anchor: "stretch-bottom" }, { sliced: true });
fitBottom(N, 0, 0, 40, 59);
img(`${N}/Text`, "storageText", MC(0, 2.5, 950, 48));

// 컨트롤러 스크립트
b.script("Controller", "script.AuctionUI", { anchor: "stretch" });

const out = "ui/AuctionGroup.ui";
b.write(out, { lint_verbose: process.argv.includes("-v") });
console.log("entities", b.listEntities().length);
