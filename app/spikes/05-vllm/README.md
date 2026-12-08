# 05-vllm: 실제 사전과 새 문장으로 번역 모델 정하기

MADLAD-400 3B, Gemma 4 E2B(Ollama), Gemma 4 E2B(vLLM)를 한국어·번체·간체·영어로 비교한다. 결과와 결론은 [docs/validation.md](../../../docs/validation.md)에 있다.

| 파일 | 역할 |
| --- | --- |
| `glossary.py` | 실제 용어 사전(CSV)을 읽어 용어와 금액을 기호로 바꾸고 되돌린다. 번체와 간체를 서로 바꾼다 |
| `check_glossary.py` | `dev` 문장이 사전 처리를 어떻게 거치는지 모델 없이 보여 준다 |
| `bench.py` | 번역문, 지연, 동시 요청별 처리량을 잰다 |
| `sentences.json` | `dev`는 규칙을 다듬을 때 쓴 18문장, `test`는 번역 결과를 보기 전에 정한 28문장 |
| `judgments.json` | `test` 번역문의 통과 기준과 실패 목록 |
| `install.sh`, `serve.sh` | WSL2에 vLLM을 설치하고 켠다 |
| `results/` | 측정값과 번역문 전체 |

## 실행

Python 환경과 MADLAD 모델은 [03-glossary](../03-glossary/README.md)와 같다. GPU를 함께 쓰면 수치가 달라지므로 한 번에 하나만 켠다.

MADLAD:

```
..\03-glossary\.venv\Scripts\python bench.py madlad
```

Ollama는 [04-gemma4](../04-gemma4/README.md)처럼 동시 요청 16개로 켠 뒤 `bench.py ollama`를 실행한다.

vLLM은 Windows에서 바로 돌지 않아 WSL2가 필요하다. 설치에 약 12GB가 든다.

```
wsl --install -d Ubuntu-24.04
wsl -d Ubuntu-24.04 -- bash /mnt/c/Dev/MSW_PJ/app/spikes/05-vllm/install.sh
wsl -d Ubuntu-24.04 -- bash /mnt/c/Dev/MSW_PJ/app/spikes/05-vllm/serve.sh
```

켜지는 데 2\~3분 걸린다. 다른 터미널에서 `bench.py vllm`을 실행한다.
