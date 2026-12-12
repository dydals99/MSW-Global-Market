"""원작 인벤토리 창 조각 그림을 합쳐 그룹 리소스로 올릴 그림을 만든다.

python compose_inventory.py <조각 폴더> <출력 폴더> [배율]

조각 폴더에는 원작 창(198x374)에서 잘라 낸 PNG와 각 조각의 위치를 적은 manifest.csv가 있다.
움직이지 않는 부분(테두리, 판, 화폐 칸(메소 이름 칸은 넓힘), 작은 버튼, 아래 버튼 일곱 개, 닫기 X)은 inv_bg.png 한 장으로 합친다.
상태가 바뀌거나 반복하는 탭, 빈 칸, 스크롤 손잡이는 따로 저장한다. 결과는 build_inventory.cjs의 RU에 적은 리소스다.

배율(기본 2)만큼 가장 가까운 픽셀로 키워 저장한다. 게임은 창을 상태 막대와 같이 약 1.875배로 키우는데,
1배 그림을 Bilinear로 키우면 픽셀 사이가 섞여 뿌옇게 보인다. 2배 그림을 조금 줄여 그리면 선이 거의 그대로 남는다.
"""

import csv
import json
import sys
from pathlib import Path

from PIL import Image

SIZE = (198, 374)
# 아래에 깔리는 것부터 순서대로
LAYERS = [
    "01_frame/inventory_content_bg.png",
    "01_frame/inventory_footer_bg.png",
    "02_tabs/tab_bar_bg.png",
    "01_frame/inventory_frame.png",
    "01_frame/close_button.png",
    "04_scrollbar/scrollbar_track.png",
    "04_scrollbar/scrollbar_arrow_up.png",
    "04_scrollbar/scrollbar_arrow_down.png",
    "05_currency/point_label_bg.png",
    "05_currency/point_icon.png",
    "05_currency/point_value_bg.png",
]
# 메소 이름 칸(6~62)과 값 칸(64~147)의 너비. 값 칸 오른쪽 끝은 원작 그대로다.
MESO_LABEL_W = 56
MESO_VALUE_W = 83
SEPARATE = {
    "02_tabs/tab_active.png": "inv_tab_on",
    "02_tabs/tab_inactive.png": "inv_tab_off",
    "03_item_slots/item_slot_empty.png": "inv_slot",
    "04_scrollbar/scrollbar_thumb.png": "inv_thumb",
}


def shorten(im, width, cap):
    """가로 막대 그림을 오른쪽 끝 cap픽셀은 남기고 가운데를 잘라 width로 줄인다."""
    out = Image.new("RGBA", (width, im.height), (0, 0, 0, 0))
    out.paste(im.crop((0, 0, width - cap, im.height)), (0, 0))
    out.paste(im.crop((im.width - cap, 0, im.width, im.height)), (width - cap, 0))
    return out


def enlarge(im, scale):
    """가장 가까운 픽셀로 scale배 키운다(픽셀 한 개가 scale x scale 칸이 된다)."""
    return im.resize((im.width * scale, im.height * scale), Image.NEAREST)


def main(src: Path, out: Path, scale: int = 2):
    with open(src / "manifest.csv", encoding="utf-8-sig") as f:
        places = {row["file"]: json.loads(row["placement_xy"]) for row in csv.DictReader(f)}

    def load(name):
        return Image.open(src / name).convert("RGBA")

    bg = Image.new("RGBA", SIZE, (0, 0, 0, 0))

    def put(name, xy):
        bg.alpha_composite(load(name), tuple(xy))

    for name in LAYERS:
        put(name, places[name])
    # 메소 이름 칸은 원작(40px)보다 넓혀 영어 MESOS도 메이플포인트와 같은 크기로 들어가게 한다.
    # 메이플포인트 이름 칸과 메소 값 칸을 가운데만 잘라 내 줄인다(두 그림 모두 가로로 고른 막대다).
    bg.alpha_composite(shorten(load("05_currency/point_label_bg.png"), MESO_LABEL_W, 6), (6, 307))
    put("05_currency/meso_icon.png", places["05_currency/meso_icon.png"])
    bg.alpha_composite(shorten(load("05_currency/meso_value_bg.png"), MESO_VALUE_W, 3), (8 + MESO_LABEL_W, 307))
    # 작은 회색 버튼 두 개(목록, 화살표). 두 번째 버튼 바탕은 첫 번째 그림을 18px 옆에 다시 쓴다.
    put("06_small_buttons/small_gray_button_bg.png", (151, 307))
    put("06_small_buttons/small_list_icon.png", (154, 310))
    put("06_small_buttons/small_gray_button_bg.png", (169, 307))
    put("06_small_buttons/small_arrow_icon.png", (172, 310))
    # 아래 버튼 일곱 개: 간격 26, 앞의 다섯은 파랑, 뒤의 둘은 분홍. 아이콘은 버튼 안쪽 (3, 3)
    icons = sorted(name for name in places if "action_icon_" in name)
    for i, name in enumerate(icons):
        x = 7 + 26 * i
        put(f"07_action_buttons/action_button_{'blue' if i < 5 else 'pink'}.png", (x, 343))
        put(name, (x + 3, 346))

    out.mkdir(parents=True, exist_ok=True)
    enlarge(bg, scale).save(out / "inv_bg.png")
    for name, target in SEPARATE.items():
        enlarge(load(name), scale).save(out / f"{target}.png")
    print("saved", out)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 2)
