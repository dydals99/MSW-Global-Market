#!/usr/bin/env bash
# Ubuntu(WSL2)에서 실행한다.
set -euo pipefail
export HF_HUB_OFFLINE=1 VLLM_NO_USAGE_STATS=1
# 압축 모델용 GPU 커널을 컴파일할 때 libnvrtc-builtins를 찾지 못해 경로를 알려 준다.
export LD_LIBRARY_PATH=~/vllm-env/lib/python3.12/site-packages/nvidia/cu13/lib
# gcc와 python3-dev를 설치했다면 이 줄은 필요 없다.
export CC=~/vllm-env/bin/zig-cc CPATH=~/vllm-env/python-headers
exec ~/vllm-env/bin/vllm serve google/gemma-4-E2B-it-qat-mobile-ct \
  --revision 594b1c7919e98f8275aefdc844c306d709e61727 \
  --host 127.0.0.1 --port 8001 \
  --max-model-len 1024 --max-num-seqs 64 --gpu-memory-utilization "${GPU_SHARE:-0.8}" \
  --limit-mm-per-prompt '{"image": 0, "audio": 0}' \
  --no-enable-prefix-caching
