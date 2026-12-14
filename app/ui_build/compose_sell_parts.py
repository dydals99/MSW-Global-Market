"""판매 탭 등록 칸과 판매 목록 조각 그림을 경매장 창 크기에 맞게 키운다.

python compose_sell_parts.py <sell_ui_assets_final 폴더> <출력 폴더>

조각은 800x600으로 찍힌 원작 화면에서 잘랐고, 경매장 창(build_auction.cjs)은 그보다 약 1.6배 크다
(탭 높이 28→46, 빠른 검색 입력칸 173→281). 등록 칸과 쪽 넘김 버튼은 1.6배로 키운다.
판매 목록은 창 아래에 남은 높이가 모자라 1.25배로 키우고, 줄과 머리띠는 9-slice로 옆으로 늘린다.
9-slice 그림은 테두리가 그림 픽셀 그대로 그려지므로 그릴 크기로 미리 키워 올린다.
"""

import sys
from pathlib import Path

from PIL import Image

FORM, LIST = 1.6, 1.25
# 출력 이름: (원본 경로, 배율)
PARTS = {
    "sell_preview_slot.png": ("01_sell_register/sell_preview_slot_empty.png", FORM),
    "sell_price_box.png": ("01_sell_register/price_input_box.png", FORM),
    "sell_notice_box.png": ("01_sell_register/sell_notice_box.png", FORM),
    "sell_register_button.png": ("01_sell_register/sell_register_button.png", FORM),
    "selling_header_bar.png": ("02_selling_list/selling_header_bar.png", LIST),
    "selling_row.png": ("02_selling_list/selling_list_row_empty.png", LIST),
    "selling_slot.png": ("02_selling_list/list_item_slot_empty.png", LIST),
    "selling_delete.png": ("02_selling_list/list_delete_button.png", LIST),
    "selling_title_marker.png": ("02_selling_list/selling_title_marker.png", LIST),
    "selling_selected_bar.png": ("02_selling_list/selected_item_indicator_bar.png", LIST),
    "selling_first.png": ("02_selling_list/page_nav_prev_double.png", FORM),
    "selling_prev.png": ("02_selling_list/page_nav_prev_single.png", FORM),
    "selling_next.png": ("02_selling_list/page_nav_next_single.png", FORM),
    "selling_last.png": ("02_selling_list/page_nav_next_double.png", FORM),
}


def main(src_dir: str, out_dir: str) -> None:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for name, (src, scale) in PARTS.items():
        im = Image.open(Path(src_dir) / src).convert("RGBA")
        size = (round(im.width * scale), round(im.height * scale))
        im.resize(size, Image.LANCZOS).save(out / name)
        print(name, size)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
