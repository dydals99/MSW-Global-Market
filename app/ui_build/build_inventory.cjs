// 원작 옛 인벤토리 창(ITEM INVENTORY)을 content/ui/InventoryGroup.ui로 만든다.
// 실행: node app/ui_build/build_inventory.cjs [-v]   (어느 폴더에서 실행해도 된다. -v는 lint 경고를 모두 보인다)
// 이 스크립트는 .ui 파일 전체를 새로 쓴다. Maker에서 직접 고친 내용은 다시 실행하면 사라진다.
// 엔티티 이름과 계층은 content/RootDesk/MyDesk/Inventory/InventoryUI.mlua가 경로로 찾으므로 함께 맞춰야 한다.
//
// 그림은 원작 창(198x374)에서 잘라 compose_inventory.py로 합친 것을 그룹 리소스(inv_*_x2)로 올렸다.
// 좌표는 원작 창 픽셀이다. 아래 상태 막대와 같은 크기로 보이도록 InventoryUI.mlua가 창 전체를 상태 막대 배율로 키운다.
const path = require("path");
process.chdir(path.resolve(__dirname, "../../content"));
const { UIBuilder } = require(path.resolve(".claude/skills/msw-ui-system/scripts/msw_ui_builder.cjs"));

const WIN_W = 198, WIN_H = 374;

// key: [RUID, 너비, 높이]. 너비·높이는 원작 창 픽셀이다.
// 그림은 선명도를 보완한 조각(크기·투명도는 원래 조각과 같음)을 compose_inventory.py가 가장 가까운 픽셀로 2배 키워 올린 것이다. 칸은 원작 크기로 두므로 게임은 2배 그림을
// 조금 줄여 그린다(창 배율 약 1.875). 1배 그림을 키워 그리면 Bilinear가 픽셀 사이를 섞어 뿌옇게 보였다.
const RU = {
  bg: ["00000001b500330043618b752b98afe3", 198, 374], // 테두리·판·화폐 칸·아래 버튼까지 합친 배경(메소 이름 칸은 56px로 넓힘)
  slot: ["00000001b5003300605fc012e2fd0bab", 33, 33],
  tabOff: ["00000001b5003300a68400963711db9d", 30, 22],
  tabOn: ["00000001b5003300ca4a5f44b1c59736", 30, 22],
  thumb: ["00000001b500330022608d9bc415cc19", 9, 25],
  flat: ["00000001b500330088f8eee5cea249e3", 8, 8], // 경매장과 같은 흰 사각형
};

const b = new UIBuilder("InventoryGroup", 1, true);
// 경매장(10)보다 위(경매장 열기 버튼이 창을 가리지 않게), 아이템 설명 창(20)보다 아래
// (Maker가 불러온 순서로 순서를 다시 매기므로 InventoryUI.mlua가 창을 열 때 경매장보다 위로 올린다)
b.patchComponent("InventoryGroup", "MOD.Core.UIGroupComponent", { GroupOrder: 12 });

const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const CLEAR = { r: 1, g: 1, b: 1, a: 0 };
const TL = (x, y, w, h) => ({ anchor: "top-left", pos: [x, -y], rect_size: [w, h] });
const MC = (dx, dy, w, h) => ({ anchor: "middle-center", pos: [dx, -dy], rect_size: [w, h] });
const T = "MOD.Core.UITransformComponent";
function fit(p, l, t, r, btm) {
  b.patchComponent(p, T, { OffsetMin: { x: l, y: btm }, OffsetMax: { x: -r, y: -t } });
}
function img(p, key, opt, o = {}) {
  b.sprite(p, { ...opt, image_ruid: RU[key][0], color: o.color ?? WHITE, sprite_type: 0, raycast: o.raycast ?? false });
}
function imgBtn(p, key, opt) {
  b.button(p, "", { ...opt, image_ruid: RU[key][0], bg_color: WHITE, sprite_type: 0 });
}
// 배경 그림에 그려진 버튼 위에 얹는 보이지 않는 버튼
function hit(p, opt) {
  b.button(p, "", { ...opt, image_ruid: RU.flat[0], bg_color: CLEAR, sprite_type: 0 });
}
// 다국어 글자: "@키"를 적어 두면 InventoryUI.mlua가 UIText에서 찾아 바꾼다. 원작 탭·화폐 이름은 흰 글자에 어두운 테두리다.
// 탭과 화폐 이름은 BestFit을 쓰지 않는다. 칸마다 따로 줄이면 영어에서 탭마다 글자 크기가 달라지므로,
// InventoryUI.mlua가 묶음(탭 여섯, 화폐 이름 둘)에서 가장 긴 말이 들어가는 크기 하나로 맞춘다.
function tlabel(p, key, opt, o = {}) {
  const size = o.size ?? 11;
  b.text(p, "@" + key, { ...opt, size, color: o.color ?? "#ffffff", bold: true, alignment: o.align ?? 4, overflow: 0,
    bestfit: o.bestfit ?? false, min_size: 6, max_size: size,
    outline: true, outline_color: o.outline ?? "#3a3a3a", outline_width: 0.25 });
}
function value(p, opt) {
  b.text(p, "0", { ...opt, size: 11, color: "#000000", bold: false, alignment: 5, overflow: 0,
    bestfit: true, min_size: 7, max_size: 11 });
}

// ---------- 창 ----------
// 화면 오른쪽 가운데쯤에서 연다. 위치는 InventoryUI.mlua가 배율에 맞춰 다시 정하고, 머리 부분을 끌어 옮긴다.
img("Window", "bg", MC(0, 0, WIN_W, WIN_H), { raycast: true });
b.sprite("Window/DragBar", { ...TL(0, 0, 172, 22), color: CLEAR, raycast: true });
b.addComponent("Window/DragBar", "MOD.Core.UITouchReceiveComponent");
hit("Window/CloseBtn", TL(174, 3, 17, 17));

// 탭 여섯 개: 왼쪽 7, 너비 30, 위 25, 높이 22 (원작 창에서 잰 값). 선택된 탭은 Sel 그림을 켠다.
const TABS = ["inv_tabEquip", "inv_tabUse", "inv_tabEtc", "inv_tabSetup", "inv_tabCash", "inv_tabDeco"];
TABS.forEach((key, i) => {
  const p = `Window/Tab${i}`;
  imgBtn(p, "tabOff", TL(7 + i * 30, 25, 30, 22));
  img(p + "/Sel", "tabOn", { anchor: "stretch" });
  fit(p + "/Sel", 0, 0, 0, 0);
  b.patch(p + "/Sel", { enable: i === 0 });
  tlabel(p + "/Label", key, { anchor: "stretch" });
  fit(p + "/Label", 1, 1, 1, 1);
});

// 칸 4x6: 왼쪽 10, 위 54, 간격 42 (원작 창에서 잰 값). 스크롤하면 InventoryUI.mlua가 칸 내용만 바꾼다.
// 개수는 원작처럼 아이콘 왼쪽 아래에 작게 쓴다.
b.empty("Window/Slots", TL(0, 0, WIN_W, WIN_H));
for (let r = 0; r < 6; r++) {
  for (let c = 0; c < 4; c++) {
    const p = `Window/Slots/S${r * 4 + c}`;
    img(p, "slot", TL(10 + c * 42, 54 + r * 42, 33, 33), { raycast: true });
    // 마우스를 올리면 InventoryUI.mlua가 경매장과 같은 설명 창(ItemTipGroup/Tip)을 칸 옆에 띄운다.
    b.addComponent(p, "MOD.Core.UITouchReceiveComponent");
    b.sprite(p + "/Icon", { ...MC(0, 0, 32, 32), color: WHITE, sprite_type: 0, raycast: false });
    b.patch(p + "/Icon", { enable: false });
    b.text(p + "/Count", "", { ...TL(0, 19, 31, 14), size: 10, color: "#ffffff", bold: true, alignment: 6, overflow: 0,
      outline: true, outline_color: "#000000", outline_width: 0.3 });
  }
}

// 스크롤 막대: 화살표(위 54, 아래 286), 막대 칸(65~286), 손잡이(9x25). 손잡이 위치는 InventoryUI.mlua가 정한다.
hit("Window/ScrollUp", TL(175, 54, 9, 11));
hit("Window/ScrollDown", TL(175, 286, 9, 10));
b.sprite("Window/Track", { ...TL(175, 65, 9, 221), color: CLEAR, raycast: true });
b.addComponent("Window/Track", "MOD.Core.UITouchReceiveComponent");
img("Window/Track/Thumb", "thumb", TL(0, 0, 9, 25), { raycast: true });
b.addComponent("Window/Track/Thumb", "MOD.Core.UITouchReceiveComponent");

// 메소·메이플포인트: 이름은 아이콘 오른쪽에 왼쪽 맞춤(원작 글로벌 화면과 같다), 값은 흰 칸에 오른쪽 맞춤
// 메소 이름 칸은 6~62, 값 칸은 64~147이다(compose_inventory.py에서 넓힘).
tlabel("Window/MesoLabel", "common_meso", TL(24, 307, 36, 16), { align: 3 });
value("Window/MesoValue", TL(66, 307, 79, 16));
tlabel("Window/PointLabel", "inv_maplePoint", TL(24, 325, 62, 16), { align: 3 });
value("Window/PointValue", TL(92, 325, 89, 16));

// 아직 없는 기능 버튼: 작은 버튼 둘(151·169, 307)과 아래 버튼 일곱(7+26i, 343)
hit("Window/SmallBtn0", TL(151, 307, 16, 16));
hit("Window/SmallBtn1", TL(169, 307, 16, 16));
for (let i = 0; i < 7; i++) hit(`Window/ActionBtn${i}`, TL(7 + i * 26, 343, 23, 24));

// "준비중입니다." 안내
b.sprite("Window/Toast", { ...MC(0, 0, 150, 30), image_ruid: RU.flat[0], color: { r: 0, g: 0, b: 0, a: 0.78 }, raycast: false });
tlabel("Window/Toast/Text", "auction_preparing", { anchor: "stretch" }, { size: 12, outline: "#000000", bestfit: true });
fit("Window/Toast/Text", 6, 0, 6, 0);
b.patch("Window/Toast", { enable: false });

b.script("Controller", "script.InventoryUI", { anchor: "stretch" });

b.write("ui/InventoryGroup.ui", { lint_verbose: process.argv.includes("-v") });
console.log("entities", b.listEntities().length);
