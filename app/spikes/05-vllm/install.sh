#!/usr/bin/env bash
# Ubuntu 24.04(WSL2)에서 한 번 실행한다. 관리자 권한 없이 홈 폴더에만 설치한다.
set -euo pipefail
export UV_NO_MODIFY_PATH=1 HF_HUB_DISABLE_TELEMETRY=1
uv=~/.local/bin/uv env=~/vllm-env
[ -x $uv ] || curl -LsSf https://astral.sh/uv/install.sh | sh
[ -d $env ] || $uv venv --python 3.12 $env
$uv pip install --python $env/bin/python vllm==0.34.0 ziglang==0.17.1

# vLLM이 실행 중에 C 코드를 컴파일한다. gcc와 python3-dev 대신 zig와 uv용 Python의 헤더를 쓴다.
$uv python install 3.12 --no-bin
ln -sfn "$(dirname "$(find ~/.local/share/uv/python -name Python.h -path '*3.12*' | head -1)")" $env/python-headers
cat > $env/bin/zig-cc <<'W'
#!/usr/bin/env bash
# zig는 -l:파일이름 형식을 몰라 libcuda의 전체 경로로 바꾼다.
args=()
for a in "$@"; do [ "$a" = "-l:libcuda.so.1" ] && a=/usr/lib/wsl/lib/libcuda.so.1; args+=("$a"); done
exec ~/vllm-env/bin/python -m ziglang cc "${args[@]}"
W
chmod +x $env/bin/zig-cc

$env/bin/hf download google/gemma-4-E2B-it-qat-mobile-ct --revision 594b1c7919e98f8275aefdc844c306d709e61727
