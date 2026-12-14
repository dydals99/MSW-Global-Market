"""원작 판매 탭 인벤토리 그림(8열 7행)에서 칸을 지운 10열 5행 바탕 그림을 만든다.

python compose_sell_grid.py <06_inventory 폴더> <출력 PNG>

원작 inventory_grid_empty.png(562x487)의 칸은 60x60 크기로 (14+66c, 14+66r)에 있다.
칸 자리만 바탕색으로 지우고(칸 둘레의 그림자 선은 남긴다), 가운데 두 열을 한 번 더 붙이고 가운데 두 행을 뺀다.
결과는 694x355이고, 칸은 build_auction.cjs가 inventory_slot_empty.png를 같은 위치에 하나씩 올려 그린다.
테두리는 왼쪽·위 13, 오른쪽 26, 아래 17이라 9-slice 경계로 올리면 크기를 바꿔도 테두리가 그대로 남는다.
"""

import sys
from pathlib import Path

from PIL import Image

PITCH, SLOT, ORIGIN = 66, 60, 14
COLS, ROWS = 8, 7
FILL = (37, 37, 37, 255)


def main(src_dir: str, out_path: str) -> None:
    grid = Image.open(Path(src_dir) / "inventory_grid_empty.png").convert("RGBA")
    for r in range(ROWS):
        for c in range(COLS):
            x, y = ORIGIN + c * PITCH, ORIGIN + r * PITCH
            grid.paste(FILL, (x, y, x + SLOT, y + SLOT))
    w, h = grid.size
    # 열: 0~3열까지, 2~3열을 한 번 더, 4열부터 끝까지 → 10열
    cut_a, cut_b = ORIGIN + 2 * PITCH, ORIGIN + 4 * PITCH
    wide = Image.new("RGBA", (w + 2 * PITCH, h))
    wide.paste(grid.crop((0, 0, cut_b, h)), (0, 0))
    wide.paste(grid.crop((cut_a, 0, cut_b, h)), (cut_b, 0))
    wide.paste(grid.crop((cut_b, 0, w, h)), (cut_b + 2 * PITCH, 0))
    # 행: 0~3행까지, 6행부터 끝까지 → 5행
    keep, skip = ORIGIN + 4 * PITCH, ORIGIN + 6 * PITCH
    out = Image.new("RGBA", (wide.width, h - 2 * PITCH))
    out.paste(wide.crop((0, 0, wide.width, keep)), (0, 0))
    out.paste(wide.crop((0, skip, wide.width, h)), (0, keep))
    out.save(out_path)
    print(out_path, out.size)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
