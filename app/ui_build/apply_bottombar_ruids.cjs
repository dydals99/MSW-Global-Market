// 하단 상태바 이미지 RUID를 bottombar_images.csv의 ruid 열로 바꾼다.
// 실행: node app/ui_build/apply_bottombar_ruids.cjs [--check]
//   --check: .ui는 고치지 않고, 표의 oldRuid가 지금 .ui와 맞는지와 비어 있는 ruid만 보여 준다.
// 이미지 원본은 개인 PC의 "빅뱅전UI템플릿" 폴더에 있고, file 열은 그 폴더 기준 경로다.
// 월드를 옮겨 이미지를 다시 올리면 ruid 열을 채우고 이 스크립트를 다시 실행한다.
// ruid가 빈 줄은 건너뛴다. 버튼은 오버·눌림 ruid가 둘 다 있을 때만 이미지 교체(SpriteSwap)로 되돌린다.
const fs = require("fs");
const path = require("path");
process.chdir(path.resolve(__dirname, "../../content"));
const { UIBuilder } = require(path.resolve(".claude/skills/msw-ui-system/scripts/msw_ui_builder.cjs"));

const UI = "ui/DefaultGroup.ui";
const BAR = "/ui/DefaultGroup/BottomBar/Bar";
const at = (e) => (e === "Bar" ? BAR : BAR + "/" + e);
const SPR = "MOD.Core.SpriteGUIRendererComponent";
const BTN = "MOD.Core.ButtonComponent";
const RUID = /^[0-9a-f]{32}$/;
const check = process.argv.includes("--check");

const rows = fs.readFileSync(path.join(__dirname, "bottombar_images.csv"), "utf8")
  .replace(/^\uFEFF/, "").trim().split(/\r?\n/).slice(1)
  .map((line) => {
    const [file, entity, slot, oldRuid, ruid] = line.split(",").map((s) => (s || "").trim());
    return { file, entities: entity ? entity.split(" ") : [], slot, oldRuid, ruid };
  });

const bad = rows.filter((r) => r.ruid && !RUID.test(r.ruid));
if (bad.length) {
  for (const r of bad) console.error(`ruid 형식 오류: ${r.file} "${r.ruid}"`);
  process.exit(1);
}

const b = UIBuilder.read(UI);
let mismatch = 0;
for (const r of rows.filter((r) => r.slot === "image")) {
  for (const e of r.entities) {
    const s = b.getComponent(at(e), SPR);
    const now = s && s.ImageRUID && s.ImageRUID.DataId;
    if (now !== r.oldRuid && now !== r.ruid) {
      console.error(`.ui와 다름: ${e} 지금=${now} 표=${r.oldRuid}`);
      mismatch++;
    }
  }
}
const empty = rows.filter((r) => !r.ruid);
console.log(`표 ${rows.length}줄, ruid 채움 ${rows.length - empty.length}, 비어 있음 ${empty.length}, .ui와 다름 ${mismatch}`);
if (check) {
  for (const r of empty) console.log(`  비어 있음: ${r.file}`);
  process.exit(mismatch ? 1 : 0);
}

// 1) 기존 RUID → 새 RUID (레벨 숫자처럼 여러 곳에 쓰인 이미지도 함께 바뀐다)
const map = new Map(rows.filter((r) => r.ruid).map((r) => [r.oldRuid, r.ruid]));
let images = 0;
for (const e of b.listEntities()) {
  const s = b.getComponent(e.path, SPR);
  const id = s && s.ImageRUID && s.ImageRUID.DataId;
  if (id && map.has(id)) {
    b.patchComponent(e.path, SPR, { ImageRUID: { DataId: map.get(id) } });
    images++;
  }
}

// 2) 버튼 오버·눌림 이미지
let buttons = 0;
const byButton = {};
for (const r of rows.filter((r) => r.slot === "hover" || r.slot === "pressed")) {
  (byButton[r.entities[0]] ||= {})[r.slot] = r.ruid;
}
for (const [name, s] of Object.entries(byButton)) {
  if (!s.hover || !s.pressed) continue;
  b.patchComponent(at(name), BTN, {
    Transition: 2,
    Selectable: false,
    ImageRUIDs: { HighlightedSprite: { DataId: s.hover }, PressedSprite: { DataId: s.pressed }, SelectedSprite: null, DisabledSprite: null },
  });
  buttons++;
}

b.write(UI);
console.log(`이미지 ${images}곳, 버튼 ${buttons}개를 바꿨다`);
