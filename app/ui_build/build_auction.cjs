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
  quickInput: ["00000001b4003300d88718f1b4e8dd16", 281, 23],
  hdrCheckOn: ["00000001b4003300f5668d374dc396ec", 15, 15],
  hdrCheckOff: ["00000001b4003300615cd2e7ef655ec7", 15, 15],
  mesoField: ["00000001b4003300ac817f9683d61ec4", 160, 27],
  coin: ["00000001b40033008441230736982c91", 21, 21],
  slot: ["00000001b4003300324e22f6da294bab", 69, 30],
  headerSep: ["00000001b4003300929feb196bf5c09d", 1264, 15], // 왼쪽 끝에 섞여 있던 필터 패널 윗선을 지운 그림
  bgTex: ["00000001b400330042574f5719dc361a", 260, 74],
  tabOn: ["00000001b5003300bf30b984a5d491b9", 244, 46],
  tabOff: ["00000001b5003300aaa7cdf5b64a0db6", 244, 46],
  catOn: ["00000001b400330076ca2f98107c2e4c", 306, 40],
  catOff: ["00000001b40033004418feb599f83d57", 306, 40],
  catArrow: ["00000001b40033005c39ba4d89d48743", 21, 18],
  filterTex: ["00000001b4003300ff94bdb1a85db058", 266, 232],
  ddMedium: ["00000001b50033007fe9b205af277ba5", 133, 26],
  ddDetail: ["00000001b5003300bb1d5ae79f882a98", 204, 26],
  ddWide: ["00000001b50033009a37abe8c1e23d0a", 284, 27],
  nameInput: ["00000001b400330032ec8b24297fa701", 214, 25],
  rangeInput: ["00000001b4003300dce50ddfe6397456", 99, 25],
  minInput: ["00000001b40033008cd85a4a24e8ed6a", 65, 24],
  rangeSep: ["00000001b400330013ffaf5d75b0d032", 10, 10],
  checkOn: ["00000001b4003300a77ce90afea73b2f", 18, 18],
  checkOff: ["00000001b400330072922fc33517ec08", 18, 18],
  dashed: ["00000001b4003300076deae28ce9dcd3", 283, 4],
  lblAnd: ["00000001b4003300333d3b21d3852ee5", 38, 18],
  lblOr: ["00000001b40033001db344fc03c8a9f1", 29, 18],
  pFirstOff: ["00000001b4003300323a87f9c8e56496", 26, 20],
  pPrevOff: ["00000001b40033002da1551e5973aa33", 26, 20],
  pNext: ["00000001b4003300de9ded93e37103df", 27, 20],
  pLast: ["00000001b4003300b7ed3b62ef52b267", 27, 20],
  refresh: ["00000001b4003300fb072072e6e227d8", 29, 27],
  selInd: ["00000001b4003300fc35f0144fe2f618", 27, 14],
  rcolBlank: ["00000001b4003300561bfae53fa500d7", 907, 34],
  row: ["00000001b4003300a447aed1b9a778cc", 906, 65],
  slotEmpty: ["00000001b4003300ef92855d4ded2127", 54, 54],
  star: ["00000001b4003300b3b13f0c798996a5", 25, 23],
  noticeBlank: ["00000001b40033002b2b06b558b339af", 906, 88],
  container: ["00000001b4003300aeea7896dbbf1d48", 933, 648],
  sellCatOn: ["00000001b40033004931726fe96f5ede", 54, 39],
  sellCatOff: ["00000001b4003300a05209900ab256e0", 54, 40],
  // 판매 탭 인벤토리: 원작 8열 7행 그림에서 칸을 지우고 10열 5행으로 다시 붙인 바탕(compose_sell_grid.py)과
  // 빈 칸 한 개. 바탕은 9-slice(왼·위 13, 오른 26, 아래 17)이고 둘 다 Bilinear다.
  sellGridBg: ["00000001b700330030f24b3976523503", 694, 355],
  sellSlot: ["00000001b70033000c0a595bb2aaf48e", 60, 60],
  // 판매 탭 등록 칸(1.6배)과 판매 목록(1.25배). 800x600 원작 화면 조각을 compose_sell_parts.py로 키웠다. 모두 Bilinear.
  sellPreviewSlot: ["00000001b7003300bd65c2c7b3598ad9", 131, 131],
  sellPriceBox: ["00000001b7003300f472f5b51b2589c9", 162, 27], // 9-slice 3
  sellNoticeBox: ["00000001b7003300e9f04053f588346d", 211, 53], // 9-slice 4
  sellRegisterBtn: ["00000001b700330024fa33c1358a4ec7", 165, 54], // 9-slice 6, 글자 없음
  sellingHeaderBar: ["00000001b700330077d92760c3ff056c", 961, 25], // 9-slice 좌우 8, 위아래 4
  sellingRow: ["00000001b70033008b924433b95d2afe", 961, 51], // 9-slice 좌우 8, 위아래 4
  sellingSlot: ["00000001b7003300c27459cd9bd453f9", 41, 41],
  sellingDelete: ["00000001b70033008eedc5e3f4a0a819", 24, 24],
  sellingTitleMarker: ["00000001b7003300a46874a9fee29d03", 5, 18],
  sellingSelectedBar: ["00000001b7003300fff5462e8214adab", 20, 9],
  sellingFirst: ["00000001b700330055bed28991627937", 21, 18],
  sellingPrev: ["00000001b70033005e8c1561744db775", 21, 18],
  sellingNext: ["00000001b700330001f0a1232211089e", 21, 18],
  sellingLast: ["00000001b700330033544fbfbad19555", 21, 18],
  dropBlank: ["00000001b4003300cc3de529d082028b", 608, 532],
  pNextOff: ["00000001b400330063ea00035632a877", 26, 19],
  pLastOff: ["00000001b4003300f14906685dbfe022", 26, 19],
  dcolBlank: ["00000001b40033007febc593086fa313", 1238, 36],
  storageBlank: ["00000001b400330063a1adcf208b6f0a", 1238, 59],
  doneContainer: ["00000001b400330090e3106928a6cf23", 1250, 597],
  // 다국어용: 글자를 지운 배경과 글자 옆 아이콘(원작 그림에서 글자만 지운 것)
  logoBlank: ["00000001b4003300c5e6a828eb13e8b4", 283, 28], // 왼쪽 x 0..129가 글자 자리, 오른쪽 MAPLE AUCTION은 그대로
  exitBlank: ["00000001b4003300446ba56522532198", 110, 45],
  quickIcon: ["00000001b4003300adee3dd84e019073", 22, 24],
  icoSearch: ["00000001b4003300befabceb1e7641eb", 20, 21],
  icoPrice: ["00000001b4003300ad52824bad1f5f73", 22, 20],
  icoWish: ["00000001b400330005d974cbfec2bd32", 19, 19],
  icoSell: ["00000001b40033009c9ada30ed46ce8a", 19, 20],
  icoDone: ["00000001b400330016445e6cc183e519", 20, 20],
  searchBtnBlank: ["00000001b40033000e1525538b157ae9", 111, 35],
  resultBar: ["00000001b40033009f7cdac76c2408b4", 7, 22],
  noticeIcon: ["00000001b400330032690928f30e47d9", 51, 46],
  dropIcon: ["00000001b400330054fb51ac92e45823", 56, 61],
  doneSubBlank: ["00000001b4003300b4b665e80c7402ce", 93, 29],
  subOffBlank: ["00000001b40033001873855e7c614565", 93, 29],
  receiveAllBlank: ["00000001b4003300000b7b94a2ca4ca6", 102, 29],
  receiveIcon: ["00000001b40033004f75cf30b919e6c4", 17, 19],
  flat: ["00000001b500330088f8eee5cea249e3", 8, 8], // 흰 사각형. 색을 입혀 모서리 없는 면·선으로 쓴다
  // 상세 칸 버튼: 원작 화면(약 0.82배로 찍힌 것)에서 글자를 지우고 그대로 자른 110x51 그림.
  // 칸은 원작 픽셀(134x62)이라 9-slice(네 변 4px)로 늘린다.
  btnWish: ["00000001b50033001e0eb3ffc6f22662", 110, 51],
  btnPriceSearch: ["00000001b5003300e9c64676b8618e38", 110, 51],
  btnBuy: ["00000001b5003300a12ca72e66d0deb2", 110, 51],
};
// tabOn·tabOff·ddMedium·ddDetail·ddWide와 상세 칸 버튼 셋은 filter_mode=Bilinear로 다시 올린 리소스다.
// 기본(Point)은 게임 화면이 1920x1080보다 작아 UI가 줄어들 때 픽셀 줄을 통째로 빼서
// 탭 왼쪽 모서리와 드롭다운 윗줄이 깨져 보였다.

let b = new UIBuilder("AuctionGroup", 1, true);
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
function pageText(p, opt) {
  b.text(p, "1 / 1", { ...opt, size: u(15), color: "#ffffff", bold: true, alignment: 4,
    overflow: 0, bestfit: true, min_size: u(12), max_size: u(15) });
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
// 다국어 글자. Text에 "@키"(뒤에 "|덧붙일 글자"를 둘 수 있다)를 적어 두면 AuctionUI.mlua가 UIText에서 찾아 바꾼다.
// 글꼴은 기본(Default, 모든 언어 지원). 크기·색은 원작 글자 그림에서 잰 값이고, 모두 굵게 쓴다.
// 칸보다 긴 번역은 BestFit으로 작게 줄인다(원작 크기보다 커지지는 않는다).
function tlabel(p, key, opt, o = {}) {
  const size = u(o.size ?? 14);
  b.text(p, "@" + key, { ...opt, size, color: o.color ?? "#f0f0f0", bold: true, alignment: o.align ?? 4,
    overflow: 0, bestfit: true, min_size: o.min ?? Math.max(9, Math.round(size * 0.6)), max_size: size });
  if (o.shadow !== false) shadow(p, o.shadow ?? "#000000");
}
// 원작 글자 아래쪽에 깔린 어두운 그림자
function shadow(p, hex, a = 0.8) {
  b.patchComponent(p, "MOD.Core.TextGUIRendererComponent", { Underlay: true, UnderlayColor: rgba(hex, a),
    UnderlayOffsetX: 0.6, UnderlayOffsetY: -0.6, UnderlayDilate: 0.1, UnderlaySoftness: 0.1 });
}
// 아이콘 + 글자 한 줄. 언어마다 글자 길이가 달라 AuctionUI.mlua가 둘을 묶어 (dx, dy) 가운데에 다시 놓는다.
function iconLabel(p, icon, key, dx, dy, o = {}) {
  const [, w, h] = RU[icon];
  img(p + "/Icon", icon, MC(dx - 30, dy, w, h));
  tlabel(p + "/Label", key, MC(dx + 30, dy, o.width ?? 200, o.height ?? 26), { ...o, align: 3 });
}

// 드롭다운: 글자 없는 그림 위에 고른 값(Value)을 글자로 쓴다. 화살표는 그림에 들어 있다.
function dropdown(p, key, x, y, text) {
  const [, w, h] = RU[key];
  imgBtn(p, key, TL(x, y, w, h));
  label(p + "/Value", text, TL(7, 0, w - 36, h), { size: u(13), bold: true, align: 3, overflow: 1 });
}

// ---------- 열기 버튼(창이 닫혀 있을 때만 보인다) ----------
imgBtn("OpenBtn", "tabOn", { anchor: "middle-right", pos: [-24, 160], rect_size: [200, 62] }, { sliced: true });
tlabel("OpenBtn/Label", "auction_title", { anchor: "stretch" }, { size: 24 });
fit("OpenBtn/Label", 8, 0, 8, 0);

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

// 창 옮기기: 탭 위쪽 머리 부분을 끌면 AuctionUI.mlua가 창을 옮긴다.
// 다른 칸보다 먼저 만들어 뒤에 깔리므로 로고·입력칸·버튼은 그대로 눌린다.
b.sprite("Window/DragBar", { ...TL(0, 0, WIN_W, 88), color: CLEAR, raycast: true });
b.addComponent("Window/DragBar", "MOD.Core.UITouchReceiveComponent");

// 위쪽 줄: 원작 화면 233728(25번) 기준
// 글자 크기·색: 로고 노랑 26, 나가기 16, 빠른검색 16, 정확히 일치 회색 13 (원작 글자 그림에서 잰 값)
imgAt("Window/Logo", "logoBlank", 16, 15);
tlabel("Window/Logo/Text", "auction_title", TL(0, 0, 129, 28), { size: 26, color: "#e8f514", align: 3, min: 11 });
imgBtn("Window/ExitBtn", "exitBlank", TL(315, 4, 110, 45));
tlabel("Window/ExitBtn/Label", "auction_exit| >", TL(8, 0, 94, 45), { size: 16, color: "#e0e0e0" });
imgAt("Window/QuickIcon", "quickIcon", 16, 56);
tlabel("Window/QuickLabel", "auction_quickSearch", TL(41, 56, 60, 24), { size: 16, align: 3 });
input("Window/QuickInput", "quickInput", TL(106, 56, 281, 23), 10);
checkbox("Window/ExactCheck", "hdrCheckOff", "hdrCheckOn", 397, 61, true);
tlabel("Window/ExactLabel", "auction_exactMatch", TL(417, 57, 220, 22), { size: 13, color: "#b8b8b8", align: 3 });
// 오른쪽: 닉네임, 메소, SLOT. 원작은 오른쪽 끝에 시스템 버튼 자리가 있지만, 여기는 창 모드라 그 자리를 두지 않고
// SLOT 오른쪽 끝을 완료 탭 오른쪽 끝(창 오른쪽에서 5)에 맞춘다. 세 요소 사이 간격은 원작 그대로다.
const HDR_R = 5;
label("Window/Nickname", "", TR(HDR_R + 254, 55, 200, 28), { size: u(15), color: "#f0c000", bold: true, align: 5, overflow: 1 });
img("Window/Meso", "mesoField", TR(HDR_R + 81, 56, 160, 27));
imgAt("Window/Meso/Coin", "coin", 3, 3);
label("Window/Meso/Value", "0", TL(28, 0, 127, 27), { size: u(13), bold: true, align: 5 });
imgBtn("Window/SlotBtn", "slot", TR(HDR_R, 55, 69, 30));

// 탭 다섯 개: 왼쪽 15, 너비 244, 간격 250(사이 6), 높이 46. 원작 25·26번 화면의 선택된 탭에서 잰 값.
// 아이콘+글자 묶음의 가운데는 원작에서 잰 탭 가운데와 글자 그림 가운데의 차이다. 글자는 흰색 17.
const TABS = [["TabSearch", "icoSearch", "auction_tabSearch", -4.5, -1.5], ["TabPrice", "icoPrice", "auction_tabPrice", -6, -2],
  ["TabWish", "icoWish", "auction_tabWish", 1, -1], ["TabSell", "icoSell", "auction_tabSell", -0.5, -1],
  ["TabDone", "icoDone", "auction_tabDone", 0, -1]];
TABS.forEach(([name, icon, key, dx, dy], i) => {
  const p = "Window/" + name;
  imgBtn(p, "tabOff", TL(15 + i * 250, 92, 244, 46), { sliced: true });
  img(p + "/Sel", "tabOn", { anchor: "stretch" }, { sliced: true });
  fit(p + "/Sel", 0, 0, 0, 0);
  b.patch(p + "/Sel", { enable: i === 0 });
  iconLabel(p, icon, key, dx, dy, { size: 17, width: 200 });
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
const HDRS = [["HdrArmor", "tab_armor"], ["HdrWeapon", "tab_weapon"], ["HdrConsume", "auction_catConsume"], ["HdrEtc", "auction_catEtc"]];
HDRS.forEach(([name, key], i) => {
  const p = `${F}/${name}`;
  imgBtn(p, "catOff", TL(0, i * 40, 306, 40), { sliced: true });
  img(p + "/Sel", "catOn", { anchor: "stretch" }, { sliced: true });
  fit(p + "/Sel", 0, 0, 0, 0);
  tlabel(p + "/Label", key, TL(14, 4, 250, 32), { size: 17, align: 3 });
  imgAt(p + "/Chevron", "catArrow", 274, 10);
});
// 필터 이름표: 흰색 14. 너비는 오른쪽 칸이 시작하기 전까지다.
const FL = (p, key, x, y, w) => tlabel(p, key, TL(x, y, w, 22), { size: 14, align: 3 });

// 장비(방어구, 무기) 필터. 원작 화면 233806에서 잰 몸통 기준 좌표.
const E = `${F}/EquipBody`;
b.empty(E, TL(0, 40, 306, 454));
FL(`${E}/CatLabel`, "auction_itemType", 12, 9, 280);
dropdown(`${E}/JobDrop`, "ddMedium", 13, 41, "@auction_all");
dropdown(`${E}/TypeDrop`, "ddMedium", 158, 41, "@auction_all");
FL(`${E}/PotLabel`, "auction_potential", 12, 76, 142);
FL(`${E}/AddLabel`, "auction_addPotential", 158, 76, 138);
dropdown(`${E}/PotDrop`, "ddMedium", 13, 103, "@auction_all");
dropdown(`${E}/AddDrop`, "ddMedium", 158, 103, "@auction_all");
imgAt(`${E}/Sep1`, "dashed", 11, 139);
FL(`${E}/NameLabel`, "auction_itemName", 12, 154, 66);
input(`${E}/NameInput`, "nameInput", TL(80, 153, 214, 25), 22);
FL(`${E}/LevelLabel`, "auction_levelRange", 12, 185, 66);
input(`${E}/LevelMin`, "rangeInput", TL(80, 184, 99, 25));
imgAt(`${E}/LevelDash`, "rangeSep", 182, 191);
input(`${E}/LevelMax`, "rangeInput", TL(195, 184, 99, 25));
FL(`${E}/PriceLabel`, "shop_price", 12, 213, 66);
input(`${E}/PriceMin`, "rangeInput", TL(80, 212, 99, 25));
imgAt(`${E}/PriceDash`, "rangeSep", 182, 219);
input(`${E}/PriceMax`, "rangeInput", TL(195, 212, 99, 25));
imgAt(`${E}/Sep2`, "dashed", 11, 246);
FL(`${E}/DetailLabel`, "auction_advSearch", 12, 260, 101);
checkbox(`${E}/AndCheck`, "checkOff", "checkOn", 115, 263, true);
imgAt(`${E}/AndLabel`, "lblAnd", 134, 262);
checkbox(`${E}/OrCheck`, "checkOff", "checkOn", 178, 263, false);
imgAt(`${E}/OrLabel`, "lblOr", 197, 262);
FL(`${E}/MinLabel`, "auction_minValue", 229, 260, 70);
[0, 1, 2].forEach((i) => {
  dropdown(`${E}/StatDrop${i}`, "ddDetail", 13, 288 + i * 37, "@auction_none");
  input(`${E}/StatMin${i}`, "minInput", TL(229, 289 + i * 37, 65, 24));
});
// 검색 시작: 연두 버튼 위 밝은 글자 16, 올리브색 그림자
function searchBtn(p, y) {
  imgBtn(p, "searchBtnBlank", TL(183, y, 111, 35));
  tlabel(p + "/Label", "auction_startSearch", TL(6, 0, 99, 35), { size: 16, color: "#f4fbe4", shadow: "#4a5a08" });
}
searchBtn(`${E}/SearchBtn`, 404);

// 소비 아이템 필터 (30번 화면에서 잰 몸통 기준 좌표)
const K = `${F}/ConsumeBody`;
b.empty(K, TL(0, 0, 306, 199));
FL(`${K}/CatLabel`, "auction_itemType", 12, 9, 280);
dropdown(`${K}/TypeDrop`, "ddWide", 13, 40, "@auction_all");
imgAt(`${K}/Sep1`, "dashed", 11, 69);
FL(`${K}/NameLabel`, "auction_itemName", 12, 98, 66);
input(`${K}/NameInput`, "nameInput", TL(80, 97, 214, 25), 22);
imgAt(`${K}/Sep2`, "dashed", 11, 145);
searchBtn(`${K}/SearchBtn`, 153);

// 결과 목록(찜목록 탭도 함께 쓴다). 왼쪽 345, 오른쪽 여백 12, 위 153.
const R = "Window/PageSearch/Results";
b.empty(R, { anchor: "stretch" });
fit(R, 345, 153, 12, 0);
img(`${R}/Container`, "container", { anchor: "stretch" }, { sliced: true });
fit(`${R}/Container`, -15, 0, -11, 1);
// 제목: 세로 막대 그림 + 흰색 16 글자. 검색 탭은 Title, 찜목록 탭은 WishTitle을 켠다.
[["Title", "auction_results"], ["WishTitle", "auction_tabWish"]].forEach(([name, key]) => {
  b.empty(`${R}/${name}`, TL(1, 7, 300, 24));
  imgAt(`${R}/${name}/Bar`, "resultBar", 0, 1);
  tlabel(`${R}/${name}/Label`, key, TL(11, 0, 280, 24), { size: 16, align: 3 });
});
b.patch(`${R}/WishTitle`, { enable: false });
// 쪽 넘기기: 결과 영역 가운데에서 잰 중심 위치
[["First", "pFirstOff", -80.5, 26], ["Prev", "pPrevOff", -50.5, 26], ["Next", "pNext", 47, 27], ["Last", "pLast", 77, 27]]
  .forEach(([name, key, cx, w]) => imgBtn(`${R}/${name}`, key, TC(cx, 9, w, 20)));
// 쪽 번호는 이전·다음 버튼 사이(70px)를 다 쓴다. "310 / 310"처럼 길면 두 줄로 꺾이지 않게 줄인다.
pageText(`${R}/PageText`, TC(-2, 7, 70, 24));
imgBtn(`${R}/Refresh`, "refresh", TR(122, 6, 29, 27));
imgBtn(`${R}/SelToggle`, "selInd", TR(89, 13, 27, 14));
tlabel(`${R}/SelLabel`, "auction_selectedItems", TR(2, 7, 300, 21), { size: 13, color: "#808080", align: 5 });

// 열 제목: 회색 14
img(`${R}/ColHeader`, "rcolBlank", { anchor: "stretch-top" }, { sliced: true });
fitTop(`${R}/ColHeader`, 0, 0, 35, 34);
const COL = { size: 14, color: "#a8a8a8" };
tlabel(`${R}/ColHeader/Name`, "auction_itemName", TL(140, 5, 240, 24), { ...COL, align: 3 });
tlabel(`${R}/ColHeader/Price`, "auction_colPrice", TC(0, 5, 160, 24), COL);
tlabel(`${R}/ColHeader/Qty`, "auction_colQty", TC(0, 5, 120, 24), COL);

for (let i = 0; i < 6; i++) {
  const p = `${R}/Row${i}`;
  imgBtn(p, "row", { anchor: "stretch-top" }, { sliced: true });
  fitTop(p, 0, 1, 74 + i * 66.6, 65);
  // 고른 줄은 Fill에 반투명 청록을 깐다(스크립트가 색을 바꾼다).
  b.sprite(`${p}/Fill`, { anchor: "stretch", color: CLEAR, raycast: false });
  fit(`${p}/Fill`, 1, 1, 1, 1);
  // 아이콘에 마우스를 올리면 AuctionUI.mlua가 아이템 설명(Tip)을 띄운다.
  imgAt(`${p}/IconFrame`, "slotEmpty", 6, 5, { raycast: true });
  b.addComponent(`${p}/IconFrame`, "MOD.Core.UITouchReceiveComponent");
  // 아이콘 그림이 터치를 가져가면 틀(IconFrame)에 마우스 올림·누름이 오지 않는다.
  b.sprite(`${p}/IconFrame/Icon`, { ...MC(0, 0, 44, 44), color: WHITE, sprite_type: 0, raycast: false });
  b.patchComponent(`${p}/IconFrame/Icon`, "MOD.Core.SpriteGUIRendererComponent", { PreserveSprite: 1 });
  label(`${p}/Name`, "", TL(77, 0, 360, 65), { size: u(14), align: 3, overflow: 1 });
  label(`${p}/Price`, "", TC(0, 0, 200, 65), { size: u(14) });
  label(`${p}/Qty`, "", TC(0, 0, 140, 65), { size: u(14) });
  imgBtn(`${p}/Star`, "star", TR(32, 20, 25, 23));
}
tlabel(`${R}/Empty`, "auction_noResult", TC(0, 230, 700, 40), { size: 15, color: "#ffffff" });

// 선택한 아이템 칸(원작 높이 88)
const D = `${R}/Detail`;
// 글자 칸 높이는 글자 크기의 1.6배 이상으로 둔다. 말줄임(overflow 1)은 한 줄이 칸에 다 안 들어가면 글자를 아예 그리지 않는다.
img(D, "noticeBlank", { anchor: "stretch-top" }, { sliced: true });
fitTop(D, 0, 1, 474, 88);
// 고른 아이템이 없을 때: 상자 아이콘 + 안내 두 줄(흰색 15). 묶음 가운데 맞춤은 AuctionUI.mlua가 한다.
b.empty(`${D}/EmptyState`, { anchor: "stretch" });
fit(`${D}/EmptyState`, 0, 0, 0, 0);
img(`${D}/EmptyState/Icon`, "noticeIcon", MC(-155, 1, 51, 46));
tlabel(`${D}/EmptyState/Line1`, "auction_noSelection", MC(0, -12, 600, 24), { size: 15, color: "#e8e8e8", align: 3 });
tlabel(`${D}/EmptyState/Line2`, "auction_selectHint", MC(0, 13, 600, 24), { size: 15, color: "#e8e8e8", align: 3 });
// 고른 아이템이 있을 때: 오른쪽에 찜하기·시세검색(청록), 구매하기(초록) 버튼. 원작 칸(높이 86)에서 위 12, 사이 8로 잰 위치.
// 아이템 이름과 설명은 줄의 아이콘에 마우스를 올리면 나오는 설명 창(Tip)에 보인다.
b.empty(`${D}/Actions`, { anchor: "stretch" });
fit(`${D}/Actions`, 0, 0, 0, 0);
const BUY_QTY = `${D}/Actions/Quantity`;
b.empty(BUY_QTY, TL(16, 12, 414, 62));
tlabel(`${BUY_QTY}/Label`, "auction_colQty", TL(0, 0, 66, 62), { size: 16, align: 3 });
input(`${BUY_QTY}/Input`, "rangeInput", TL(70, 16, 99, 29));
label(`${BUY_QTY}/Total`, "", TL(183, 0, 231, 62), { size: 16, align: 3, color: "#e8f43b", bold: true });
b.patch(BUY_QTY, { enable: false });
[["WishBtn", "btnWish", "auction_btnWish", 294], ["PriceBtn", "btnPriceSearch", "auction_btnPriceSearch", 152],
  ["BuyBtn", "btnBuy", "auction_btnBuy", 11]].forEach(([name, key, text, r]) => {
  const p = `${D}/Actions/${name}`;
  imgBtn(p, key, TR(r, 13, 134, 62), { sliced: true });
  tlabel(p + "/Label", text, { anchor: "stretch" }, { size: 20, color: "#ffffff", min: 11 });
  fit(p + "/Label", 10, 0, 10, 0);
});

// 드롭다운을 열면 나오는 목록. 버튼 24개를 미리 만들어 두고 다시 쓴다.
// 모서리 없는 면(flat)으로 그린다: 바깥 1px 테두리색 위에 항목이 목록 바탕과 같은 색으로 깔리고,
// 항목 사이는 아래쪽 1px 선으로만 나눈다.
const DL = `${F}/DropList`;
const DROP_BG = rgba("#1e1e1e"), DROP_LINE = rgba("#3a3a3a");
// 마우스를 올리면 경매장 청록빛이 도는 밝은 면, 누르면 조금 어둡게. 고른 뒤 남는 Selected는 평소색으로 둔다.
const DROP_COLORS = { NormalColor: DROP_BG, HighlightedColor: rgba("#2f5560"), PressedColor: rgba("#24434b"),
  SelectedColor: DROP_BG, DisabledColor: rgba("#1e1e1e", 0.5), ColorMultiplier: 1.0, FadeDuration: 0.08 };
const flat = (p, opt, color) => b.sprite(p, { ...opt, image_ruid: RU.flat[0], sprite_type: 0, color, raycast: false });
flat(DL, TL(13, 67, 204, 220), DROP_BG); // 스크롤 막대 자리까지 바탕색으로 채운다
b.scrollLayout(`${DL}/Scroll`, { anchor: "stretch", layout_type: 1, spacing: 0, padding: [1, 1, 1, 1], scroll_bar_visible: 1,
  scroll_bar_thickness: u(6), v_scroll_dir: 3, scroll_bar_handle_color: rgba("#777777"), scroll_bar_bg_color: DROP_BG,
  scroll_bar_bg_ruid: RU.flat[0], scroll_bar_handle_ruid: RU.flat[0] });
fit(`${DL}/Scroll`, 0, 0, 0, 0);
for (let i = 0; i < 24; i++) {
  const p = `${DL}/Scroll/Opt${i}`;
  // 흰 면에 버튼 상태색을 그대로 입힌다(바탕색에 곱하면 마우스를 올려도 거의 달라지지 않는다).
  b.button(p, "", { anchor: "top-left", pos: [0, 0], rect_size: [u(200), u(25)], bg_color: WHITE,
    image_ruid: RU.flat[0], sprite_type: 0 });
  b.patchComponent(p, "MOD.Core.ButtonComponent", { Colors: DROP_COLORS });
  b.text(`${p}/Label`, "", { anchor: "top-left", pos: [u(7), 0], rect_size: [u(186), u(25)], size: u(13), color: "#ffffff",
    alignment: 3, overflow: 1 });
  // 선 두께 1.4: 1배에서는 1px로 그려지고, 게임 화면이 줄어(약 0.8배) 1px 아래가 되어도 줄이 빠지지 않는다.
  flat(`${p}/Line`, { anchor: "stretch-bottom" }, DROP_LINE);
  fitBottom(`${p}/Line`, 0, 0, 0, 1.4);
}
// 바깥 테두리는 항목 위에 덧그린다(두께 1.4는 항목 사이 선과 같은 이유).
const EDGE = 1.4;
flat(`${DL}/Top`, { anchor: "stretch-top" }, DROP_LINE); fitTop(`${DL}/Top`, 0, 0, 0, EDGE);
flat(`${DL}/Bottom`, { anchor: "stretch-bottom" }, DROP_LINE); fitBottom(`${DL}/Bottom`, 0, 0, 0, EDGE);
flat(`${DL}/Left`, { anchor: "stretch-left" }, DROP_LINE); fitLeft(`${DL}/Left`, 0, EDGE, 0, 0, 220);
flat(`${DL}/Right`, { anchor: "stretch-right" }, DROP_LINE);
b.patchComponent(`${DL}/Right`, T, { AnchorsMin: { x: 1, y: 0 }, AnchorsMax: { x: 1, y: 1 }, Pivot: { x: 1, y: 0.5 },
  anchoredPosition: { x: 0, y: 0 }, RectSize: { x: EDGE, y: 220 }, OffsetMin: { x: -EDGE, y: 0 }, OffsetMax: { x: 0, y: 0 } });
b.patch(DL, { enable: false });

// ===== 판매 페이지 (26번 화면) =====
page("PageSell");
// 분류 글자 15(원작 글자 26x13px). 색은 AuctionUI.mlua가 고른 것은 연두, 나머지는 회색으로 바꾼다.
const SELL_TABS = [["auction_invEquip", 179, 39], ["tab_consume", 224, 40], ["auction_invEtc", 270, 40], ["auction_invSetup", 315, 41]];
SELL_TABS.forEach(([key, y, h], i) => {
  const p = `Window/PageSell/Cat${i}`;
  imgBtn(p, "sellCatOff", TL(14, y, 54, h), { sliced: true });
  img(p + "/Sel", "sellCatOn", { anchor: "stretch" }, { sliced: true });
  fit(p + "/Sel", 0, 0, 0, 0);
  tlabel(p + "/Label", key, { anchor: "stretch" }, { size: 15, min: 8 });
  fit(p + "/Label", 3, 0, 3, 0);
});
// 위: 인벤토리(10열 5행) | 드래그 앤 드롭 구간(같은 높이). 아래: 판매 중인 아이템 목록(창 너비, 3줄씩).
// 인벤토리 칸은 원작 칸 간격 66, 칸 60, 바탕 여백 14에 맞춘다. 아이콘(40)은 칸 가운데에 둔다.
// 아이템을 드롭 구간에 끌어 놓거나 두 번 누르면 드롭 구간이 등록 칸(PriceForm)으로 바뀐다.
const SP = "Window/PageSell";
const BAG = `${SP}/Grid`;
const Z = `${SP}/DropZone`;
const SELLING = `${SP}/Selling`;
const PRICE = `${Z}/PriceForm`;
const SELL_COLS = 10, SELL_ROWS = 5, PITCH = 66;
const [, BAG_W, BAG_H] = RU.sellGridBg;
const SELL_TOP = 165, BAG_X = 78, PAGE_R = 3; // PAGE_R: 창 오른쪽 여백(원래 드롭 구간과 같다)
img(BAG, "sellGridBg", TL(BAG_X, SELL_TOP, BAG_W, BAG_H), { sliced: true });
for (let i = 0; i < SELL_COLS * SELL_ROWS; i++) {
  img(`${BAG}/Slot${i}`, "sellSlot", TL(14 + (i % SELL_COLS) * PITCH, 14 + Math.floor(i / SELL_COLS) * PITCH, 60, 60));
}
for (let i = 0; i < SELL_COLS * SELL_ROWS; i++) {
  const slot = `${BAG}/Item${i}`;
  b.sprite(slot, { ...TL(24 + (i % SELL_COLS) * PITCH, 24 + Math.floor(i / SELL_COLS) * PITCH, 40, 40),
    color: WHITE, preserve_sprite: 1, raycast: false });
  flat(`${slot}/Fill`, { anchor: "stretch" }, rgba("#3dc8ce", 0.25));
  b.patch(slot, { enable: false });
}
imgBtn(`${BAG}/Prev`, "pPrevOff", TC(-63, BAG_H + 10, 26, 20));
pageText(`${BAG}/PageText`, TC(0, BAG_H + 8, 84, 24));
imgBtn(`${BAG}/Next`, "pNextOff", TC(63, BAG_H + 10, 26, 20));
// 드롭 구간: 인벤토리 오른쪽 13 떨어진 곳부터 창 오른쪽까지, 높이는 인벤토리와 같다.
const DROP_X = BAG_X + BAG_W + 13;
const DROP_W = WIN_W - DROP_X - PAGE_R;
img(Z, "dropBlank", { anchor: "stretch-top" }, { sliced: true });
fitTop(Z, DROP_X, PAGE_R, SELL_TOP, BAG_H);
b.empty(`${Z}/Text`, MC(0, -1.5, 300, 123));
img(`${Z}/Text/Icon`, "dropIcon", TC(0, 0, 56, 61));
tlabel(`${Z}/Text/Label`, "auction_dropHint", TC(0, 66, 215, 60), { size: 17, color: "#c4c4c4" });

// 등록 칸: 원작 등록 화면(800x600 화면의 257x173 칸)의 위치를 1.6배 해서 드롭 구간 가운데에 둔다.
// 원작의 등록시간(24/48시간)과 보증금은 넣지 않는다(등록 기간 7일, 보증금 없음. docs/auction-trade-rules.md).
// 그 자리에 소비 아이템만 수량 줄을 보인다.
const FK = 1.6;
const FX = (DROP_W - 246 * FK) / 2 - 6 * FK, FY = (BAG_H - 165 * FK) / 2 - 7 * FK;
const FR = (x, y, w, h) => TL(FX + x * FK, FY + y * FK, w * FK, h * FK);
img(PRICE, "doneContainer", { anchor: "stretch" }, { sliced: true, raycast: true }); // 점선 드롭 그림을 가린다
fit(PRICE, 0, 0, 0, 0);
img(`${PRICE}/Slot`, "sellPreviewSlot", FR(6, 7, 82, 82));
b.sprite(`${PRICE}/Slot/Icon`, { ...MC(0, 0, 80, 80), color: WHITE, preserve_sprite: 1, raycast: false });
label(`${PRICE}/ItemName`, "", FR(99, 8, 153, 18), { size: 19, color: "#f5c518", bold: true, align: 3 });
b.patchComponent(`${PRICE}/ItemName`, "MOD.Core.TextGUIRendererComponent", { BestFit: true, MinSize: 11, MaxSize: 19 });
shadow(`${PRICE}/ItemName`, "#000000");
// "( 가격 19억 9999만 9999 메소 )". 소비 아이템은 총액. AuctionUI.mlua의 RenderTotal이 채운다.
label(`${PRICE}/Total`, "", FR(92, 33, 160, 14), { size: 14, color: "#b4b4b4", bold: true, align: 5 });
b.patchComponent(`${PRICE}/Total`, "MOD.Core.TextGUIRendererComponent", { BestFit: true, MinSize: 9, MaxSize: 14 });
tlabel(`${PRICE}/PriceLabel`, "auction_price", FR(99, 57, 48, 17), { size: 16, align: 3, min: 9 });
input(`${PRICE}/Price`, "sellPriceBox", FR(148, 57, 101, 17));
tlabel(`${PRICE}/QtyLabel`, "auction_colQty", FR(99, 79, 48, 17), { size: 16, align: 3, min: 9 });
input(`${PRICE}/Qty`, "sellPriceBox", FR(148, 79, 101, 17));
img(`${PRICE}/Notice`, "sellNoticeBox", FR(6, 138, 132, 33), { sliced: true });
tlabel(`${PRICE}/Notice/Line1`, "auction_listPeriod", TL(9, 4, 132 * FK - 14, 22), { size: 13, color: "#a8a8a8", align: 3, min: 8 });
tlabel(`${PRICE}/Notice/Line2`, "auction_feeInfo", TL(9, 27, 132 * FK - 14, 22), { size: 13, color: "#a8a8a8", align: 3, min: 8 });
imgBtn(`${PRICE}/Submit`, "sellRegisterBtn", FR(144, 138, 103, 34), { sliced: true });
tlabel(`${PRICE}/Submit/Label`, "auction_listItem", { anchor: "stretch" }, { size: 20, min: 9, shadow: "#3d5200" });
fit(`${PRICE}/Submit/Label`, 6, 0, 6, 0);
b.patch(PRICE, { enable: false });

// 판매 중인 아이템: 원작 목록 화면을 세로 1.25배로 키우고 가로는 창 너비(왼쪽 14, 오른쪽 5)로 늘린다.
// 열 가운데는 원작 줄 너비(769) 기준 비율이다: 이름 140, 가격 465, 남은 시간 645.
const LIST_X = 14, LIST_TOP = SELL_TOP + BAG_H + 38, LIST_W = WIN_W - LIST_X - 5;
const LCOL = (rx) => Math.round(rx * LIST_W / 769);
b.empty(SELLING, TL(LIST_X, LIST_TOP, LIST_W, 225));
img(`${SELLING}/Marker`, "sellingTitleMarker", TL(0, 7, 5, 18));
tlabel(`${SELLING}/Title`, "auction_activeListings", TL(12, 0, 400, 32), { size: 16, align: 3 });
[["First", "sellingFirst", -88], ["Prev", "sellingPrev", -64], ["Next", "sellingNext", 64], ["Last", "sellingLast", 88]]
  .forEach(([name, key, cx]) => imgBtn(`${SELLING}/${name}`, key, TC(cx, 7, 21, 18)));
pageText(`${SELLING}/PageText`, TC(0, 4, 84, 24));
img(`${SELLING}/SelectedBar`, "sellingSelectedBar", TR(194, 12, 20, 9));
tlabel(`${SELLING}/SelectedLabel`, "auction_selectedItems", TR(40, 0, 148, 32), { size: 13, color: "#a8a8a8", align: 3, min: 8 });
imgBtn(`${SELLING}/Refresh`, "refresh", TR(0, 3, 29, 27));
img(`${SELLING}/Header`, "sellingHeaderBar", TL(0, 32, LIST_W, 25), { sliced: true });
[["auction_itemName", 140, 300], ["auction_price", 465, 300], ["auction_colTimeLeft", 645, 220]].forEach(([key, rx, w], i) => {
  tlabel(`${SELLING}/Header/Col${i}`, key, TL(LCOL(rx) - w / 2, 0, w, 25), { size: 14, color: "#c8c8c8", min: 8 });
});
for (let i = 0; i < 3; i++) {
  const row = `${SELLING}/Listing${i}`;
  img(row, "sellingRow", TL(0, 62 + i * 55, LIST_W, 51), { sliced: true });
  img(`${row}/Slot`, "sellingSlot", TL(5, 5, 41, 41));
  b.sprite(`${row}/Slot/Icon`, { ...MC(0, 0, 32, 32), color: WHITE, preserve_sprite: 1, raycast: false });
  label(`${row}/Name`, "", TL(LCOL(72), 0, LCOL(330) - LCOL(72), 51), { size: 15, align: 3 });
  // 가격 두 줄: 숫자와 (단위 표기). 단위 표기가 없는 언어는 AuctionUI.mlua가 숫자를 가운데로 내린다.
  label(`${row}/Price`, "", TL(LCOL(465) - 150, 4, 300, 24), { size: 15 });
  label(`${row}/PriceUnit`, "", TL(LCOL(465) - 150, 26, 300, 20), { size: 13, color: "#b4b4b4" });
  label(`${row}/Time`, "", TL(LCOL(645) - 110, 0, 220, 51), { size: 15 });
  imgBtn(`${row}/Cancel`, "sellingDelete", TR(23, 13.5, 24, 24));
  b.patch(row, { enable: false });
}
tlabel(`${SELLING}/Empty`, "auction_noResult", TC(0, 120, 430, 40), { size: 15 });

// ===== 완료 페이지 (27번 화면). 페이지 왼쪽 18, 오른쪽 여백 8 =====
page("PageDone", 18, 8);
const DP = "Window/PageDone";
img(`${DP}/Container`, "doneContainer", { anchor: "stretch" }, { sliced: true });
fit(`${DP}/Container`, -7, 154, -5, 0);
// 완료/판매 예약/구매 예약: 원작처럼 완료만 켜진 그림(글자 #c8c8c8), 나머지는 흐린 그림(글자 #686868)
[["SubDone", "doneSubBlank", "auction_tabDone", "#c8c8c8"], ["SubSellRes", "subOffBlank", "auction_sellReserve", "#686868"],
  ["SubBuyRes", "subOffBlank", "auction_buyReserve", "#686868"]].forEach(([name, key, text, color], i) => {
  imgBtn(`${DP}/${name}`, key, TL(i * 96, 162, 93, 29));
  tlabel(`${DP}/${name}/Label`, text, TL(4, 0, 85, 29), { size: 14, color, min: 8 });
});
[["First", "pFirstOff", -82], ["Prev", "pPrevOff", -52], ["Next", "pNextOff", 48], ["Last", "pLastOff", 79]]
  .forEach(([name, key, cx]) => imgBtn(`${DP}/${name}`, key, TC(cx, 167, 26, 19)));
pageText(`${DP}/PageText`, TC(-2, 164, 72, 24));
imgBtn(`${DP}/TakeAll`, "receiveAllBlank", TR(37, 162, 102, 29));
iconLabel(`${DP}/TakeAll`, "receiveIcon", "auction_receiveAll", 0, 0, { size: 14, width: 70, height: 29, min: 8 });
imgBtn(`${DP}/Refresh`, "refresh", TR(3, 163, 29, 27));
img(`${DP}/ColHeader`, "dcolBlank", { anchor: "stretch-top" }, { sliced: true });
fitTop(`${DP}/ColHeader`, 0, 0, 195, 36);
["auction_colDate", "auction_itemName", "auction_colStatus", "auction_colAmount", "auction_colAction"].forEach((key, i) => {
  tlabel(`${DP}/ColHeader/Col${i}`, key, TC(0, 6, 170, 24), { size: 14, color: "#b0b0b0" });
});
for (let i = 0; i < 6; i++) {
  const row = `${DP}/Record${i}`;
  flat(row, { anchor: "stretch-top" }, rgba("#123237", i % 2 === 0 ? 0.5 : 0.25));
  fitTop(row, 0, 0, 233 + i * 51, 48);
  label(`${row}/Date`, "", TC(0, 0, 175, 48));
  label(`${row}/Name`, "", TC(0, 0, 340, 48));
  label(`${row}/Status`, "", TC(0, 0, 155, 48));
  label(`${row}/Amount`, "", TC(0, 0, 170, 48));
  imgBtn(`${row}/Claim`, "receiveAllBlank", TC(0, 9, 102, 29));
  tlabel(`${row}/Claim/Label`, "auction_receive", TL(3, 0, 96, 29), { size: 14, min: 8 });
  b.patch(row, { enable: false });
}
tlabel(`${DP}/Empty`, "auction_noResult", TC(0, 285, 700, 48), { size: 15 });
// 보관 안내 두 줄: 청회색 14·13
const N = `${DP}/Notice`;
img(N, "storageBlank", { anchor: "stretch-bottom" }, { sliced: true });
fitBottom(N, 0, 0, 40, 59);
tlabel(`${N}/Line1`, "auction_storageTitle", MC(0, -10, 1200, 22), { size: 14, color: "#a8cccc" });
tlabel(`${N}/Line2`, "auction_storageDetail", MC(0, 13, 1200, 22), { size: 13, color: "#94b8b8" });

// ===== 창 맨 위에 뜨는 것 (다른 칸보다 나중에 만들어 위에 그려진다) =====
// 아직 없는 기능(시세 탭, 시세검색, 구매하기)을 누르면 잠깐 보이는 안내
const TOAST = "Window/Toast";
flat(TOAST, MC(0, 0, 420, 60), rgba("#000000", 0.78));
tlabel(`${TOAST}/Text`, "auction_preparing", { anchor: "stretch" }, { size: 18, color: "#ffffff" });
fit(`${TOAST}/Text`, 12, 0, 12, 0);
b.patch(TOAST, { enable: false });

// 컨트롤러 스크립트
b.script("Controller", "script.AuctionUI", { anchor: "stretch" });

const out = "ui/AuctionGroup.ui";
// 기존 경로의 식별자를 유지해 Maker 참조와 불필요한 변경을 보존한다.
if (require("node:fs").existsSync(out)) {
  const previous = UIBuilder.read(out);
  const ids = new Map(previous.entities.map(({ path, id }) => [path, id]));
  b.root_uuid = previous.root_uuid;
  for (const entity of b.entities) entity.id = ids.get(entity.path) ?? entity.id;
}
b.write(out, { lint_verbose: process.argv.includes("-v") });
console.log("entities", b.listEntities().length);
if (process.argv.includes("--auction-only")) return;

// ===== 아이템 설명 창 (따로 그룹) =====
// 위의 도우미(flat, label 등)는 b를 쓰므로 b를 새 그룹으로 바꿔 같은 도우미로 만든다.
b = new UIBuilder("ItemTipGroup", 1, true);
b.patchComponent("ItemTipGroup", "MOD.Core.UIGroupComponent", { GroupOrder: 20 });
// 아이템 설명 창: 결과 줄의 아이콘에 마우스를 올리면 나온다(원작 화면 너비 350).
// 남색 반투명 바탕에 이름띠 없이 이름을 가운데 위에 둔다. 줄 간격·색은 원작 화면에서 잰 값이다.
//   장비: 이름 / 회색 아이콘 상자 + REQ 8줄 / 직업 줄 / 흰 선 / • 분류·공격속도·능력치·업그레이드 가능 횟수 / (설명이 있으면) 흰 선 + 설명
//   소비: 이름 / 아이콘 상자 + 오른쪽 설명(흰 글씨, 원작 #c…# 부분은 주황)
// 칸을 쓸지와 위치, 높이는 AuctionUI.mlua의 ShowTip이 아이템에 맞춰 정한다.
// 인벤토리 칸에도 같은 창을 띄우므로 경매장과 따로 ItemTipGroup.ui에 둔다(경매장을 닫아도 보이고,
// 그룹 순서 20은 경매장 10, 인벤토리 12보다 높다. Maker가 불러온 순서로 순서를 다시 매기므로
// AuctionUI.mlua가 설명 창을 띄울 때마다 이 그룹을 맨 위로 올린다).
const TIP = "Tip";
const TIP_W = 350;
const TIP_LINE = rgba("#99bbcc");
flat(TIP, TL(0, 0, TIP_W, 200), rgba("#1b3653", 0.93));
label(`${TIP}/Name`, "", TL(8, 6, TIP_W - 16, 20), { size: u(15), bold: true });
b.patchComponent(`${TIP}/Name`, "MOD.Core.TextGUIRendererComponent", { BestFit: true, MinSize: 10, MaxSize: u(15) });
shadow(`${TIP}/Name`, "#000000");
flat(`${TIP}/IconBox`, TL(8, 30, 80, 80), rgba("#a5abb3"));
b.sprite(`${TIP}/IconBox/Icon`, { ...MC(0, 0, 64, 64), color: WHITE, sprite_type: 0, raycast: false });
b.patchComponent(`${TIP}/IconBox/Icon`, "MOD.Core.SpriteGUIRendererComponent", { PreserveSprite: 1 });
// REQ 8줄: 원작은 언어와 관계없이 영문 그림 글자. 줄 간격 15.5
b.empty(`${TIP}/Req`, TL(99, 30, 240, 124));
for (let i = 0; i < 8; i++) {
  // 줄 칸이 글자 줄 높이보다 낮으면 말줄임(Ellipsis) 설정에서 줄 전체가 사라져, 높이 18에 넘침 허용으로 둔다.
  label(`${TIP}/Req/L${i + 1}`, "", TL(0, i * 15.5, 240, 18), { size: u(12), bold: true, align: 3, overflow: 0 });
}
// 직업 줄: 착용할 수 있는 직업은 흰색, 아닌 직업은 빨강(AuctionUI.mlua가 칠한다). 가운데 위치는 원작 화면에서 잰 값
b.empty(`${TIP}/Jobs`, TL(0, 156, TIP_W, 18));
[["beginner", 46], ["warrior", 90], ["magician", 138], ["bowman", 188], ["thief", 236], ["pirate", 286]].forEach(([job, cx], i) => {
  b.text(`${TIP}/Jobs/J${i + 1}`, "@job_" + job, { ...TL(cx - 25, 0, 50, 18), size: u(13), color: "#ffffff", bold: false,
    alignment: 4, overflow: 0, bestfit: true, min_size: 8, max_size: u(13) });
});
// 구역을 나누는 흰 선(두께 1.4는 드롭다운 선과 같은 이유)
["Line1", "Line2"].forEach((name) => flat(`${TIP}/${name}`, TL(8, 180, TIP_W - 16, 1.4), WHITE));
// 글머리표 목록과 설명. 둘 다 높이는 글자 길이만큼 AuctionUI.mlua가 늘린다.
label(`${TIP}/Stats`, "", TL(10, 186, TIP_W - 20, 16), { size: u(13), align: 0, overflow: 0 });
label(`${TIP}/Desc`, "", TL(84, 30, TIP_W - 92, 68), { size: u(13), align: 0, overflow: 0 });
// 잠재능력 등급이 있는 매물: 이름 아래 "(레어 아이템)" 줄과, 바깥에서 4px 안쪽에 등급색 선(원작 화면에서 잰 위치).
// 레어 #55aaff, 에픽 #f066ff, 유니크 #ffcc00, 레전드리 #00ff00은 AuctionUI.mlua가 칠한다.
label(`${TIP}/Grade`, "", TL(8, 25, TIP_W - 16, 18), { size: u(13) });
const GRADE_IN = 4;
flat(`${TIP}/GradeTop`, { anchor: "stretch-top" }, WHITE); fitTop(`${TIP}/GradeTop`, GRADE_IN, GRADE_IN, GRADE_IN, EDGE);
flat(`${TIP}/GradeBottom`, { anchor: "stretch-bottom" }, WHITE); fitBottom(`${TIP}/GradeBottom`, GRADE_IN, GRADE_IN, GRADE_IN, EDGE);
flat(`${TIP}/GradeLeft`, { anchor: "stretch-left" }, WHITE); fitLeft(`${TIP}/GradeLeft`, GRADE_IN, EDGE, GRADE_IN, GRADE_IN, 200);
flat(`${TIP}/GradeRight`, { anchor: "stretch-left" }, WHITE);
fitLeft(`${TIP}/GradeRight`, TIP_W - GRADE_IN - EDGE, EDGE, GRADE_IN, GRADE_IN, 200);
// 잠재옵션·에디셔널 잠재옵션 구역: 흰 선, 등급 아이콘(R·E·U·L), 등급색 제목, 글머리표 옵션 줄.
// 구역의 세로 위치와 옵션 줄 높이는 AuctionUI.mlua가 정한다. 아이콘 그림이 없으면 아이콘은 꺼 둔다.
["Pot", "AddPot"].forEach((name) => {
  const q = `${TIP}/${name}`;
  b.empty(q, TL(0, 0, TIP_W, 60));
  flat(`${q}/Line`, TL(8, 0, TIP_W - 16, 1.4), WHITE);
  b.sprite(`${q}/Icon`, { ...TL(8, 5, 17, 18), color: WHITE, sprite_type: 0, raycast: false });
  b.patch(`${q}/Icon`, { enable: false });
  label(`${q}/Title`, "", TL(29, 5, 300, 19), { size: u(13), bold: true, align: 3 });
  label(`${q}/Lines`, "", TL(10, 26, TIP_W - 20, 16), { size: u(13), align: 0, overflow: 0 });
});
flat(`${TIP}/Top`, { anchor: "stretch-top" }, TIP_LINE); fitTop(`${TIP}/Top`, 0, 0, 0, EDGE);
flat(`${TIP}/Bottom`, { anchor: "stretch-bottom" }, TIP_LINE); fitBottom(`${TIP}/Bottom`, 0, 0, 0, EDGE);
flat(`${TIP}/Left`, { anchor: "stretch-left" }, TIP_LINE); fitLeft(`${TIP}/Left`, 0, EDGE, 0, 0, 200);
flat(`${TIP}/Right`, { anchor: "stretch-left" }, TIP_LINE); fitLeft(`${TIP}/Right`, TIP_W - EDGE, EDGE, 0, 0, 200);
b.patch(TIP, { enable: false });

b.write("ui/ItemTipGroup.ui", { lint_verbose: process.argv.includes("-v") });
console.log("tip entities", b.listEntities().length);
