# relay: 번역 중계 서버

MSW 서버가 채팅 한 줄과 받는 사람들의 언어를 보내면, 용어 사전을 거쳐 Gemma 4 E2B로 번역해 한 번에 돌려준다.

```
MSW 클라이언트 → MSW 서버(ChatLogic) → 터널(HTTPS) → relay → Ollama 또는 vLLM
```

| 파일 | 역할 |
| --- | --- |
| `server.py` | FastAPI 서버. 키 확인, 10초 제한 시간, 요청 기록(채팅 내용은 남기지 않는다) |
| `translator.py` | 용어 사전 처리와 모델 호출. 05-vllm 검증 코드를 옮겨 와 받는 언어만 묻게 했다 |
| `glossary.py` | 용어 사전(`content/RootDesk/MyDesk/Glossary/*.csv`) 처리. 05-vllm, 07-ko-slang 검증 코드를 옮겨 왔다 |
| `write_msw_config.py` | 중계 서버 주소와 키를 MSW 서버 전용 데이터셋 `RelayConfig`에 쓴다 |

MSW 쪽 코드는 `content/RootDesk/MyDesk/UI/Chat/ChatLogic.mlua`와 `content/RootDesk/MyDesk/Relay/RelayConfig.userdataset`이다.

## API

```
POST /translate
X-Relay-Key: <RELAY_KEY>
{"text": "ㅎㅇ 자쿰 가실 분?", "lang": "ko", "targets": ["en", "zhTw"]}

{"translations": {"en": "Hi, anyone going to Zakum?", "zhTw": "嗨，有誰要去殘暴炎魔嗎？"}, "ms": 812}
```

- 언어 코드는 `ko`, `en`, `zhTw`, `zhCn`이다. 일본어와 스페인어 클라이언트는 영어를 받는다.
- `lang`은 보낸 사람의 언어 설정이다. 실제로 쓴 글자로 원문 언어를 다시 정한다(한글이면 `ko`, 한자만 있으면 중국어, 로마자만 있으면 `en`). 설정과 쓴 글이 달라도 용어 사전이 맞게 적용된다.
- 용어 사전의 고정 번역을 두 번 모두 지키지 못하면 두 번째 번역을 그대로 보낸다(서버 기록의 경로 `loose`). 예를 들어 "파티하실?"은 "要組隊嗎？"로 옮겨져 사전의 "隊伍"가 없지만, 원문보다 읽을 수 있는 번역이 낫다고 보았다.
- 모델이 빈 답을 내는 등 번역하지 못한 언어는 `translations`에서 빠지고, MSW는 그 사람에게 원문을 보여 준다.
- MSW는 말한 사람과 같은 언어를 쓰는 유저에게 원문을 먼저 보내고, 번역을 기다리는 것은 다른 언어 유저뿐이다.
- 서버 기록 한 줄에는 원문 언어, 언어별 경로, 모델 호출마다 걸린 시간, 전체 시간, 글자 수가 남는다. 예: `translate ko(set ko) -> {'zhCn': 'loose'} calls=[212, 208] <전체 ms>ms chars=5`. 호출이 두 번이면 처음 번역이 사전 용어를 지키지 못해 다시 물은 줄이다.
- 10초 안에 끝나지 않으면 빈 결과를 돌려준다. MSW는 16초가 지나면 같은 요청을 다시 보내기 때문이다([08-public-http](../../docs/validation.md#08-public-http-공개-월드에서-내-pc-중계-서버까지-http-왕복)).

## 실행

1. 환경을 만든다.

   ```
   py -3.12 -m venv .venv
   .venv\Scripts\python -m pip install -r requirements.txt
   ```

2. `app/.env`에 `RELAY_KEY=<임의의 긴 문자열>`을 넣는다. 모델 서버를 vLLM으로 바꾸려면 `LLM_SERVER=vllm`도 넣는다. 기본은 Ollama(`gemma4:e2b-it-qat`)다.
3. 서버를 켠다. 켤 때 한 번 번역해 모델을 올려 둔다. Ollama는 5분 동안 요청이 없으면 모델을 내리므로, 4분마다 한 번씩 번역해 모델을 올려 둔 채로 둔다.

   ```
   .venv\Scripts\python -m uvicorn server:app --host 127.0.0.1 --port 8790
   ```

4. 터널을 열고, 나온 주소를 MSW 데이터셋에 쓴다.

   ```
   cloudflared tunnel --url http://127.0.0.1:8790
   .venv\Scripts\python write_msw_config.py https://....trycloudflare.com
   ```

5. Maker에서 Refresh한다. 공개 월드라면 다시 출시한다.

- `RelayConfig.csv`에는 키가 들어가므로 Git에 올리지 않는다(`.gitignore`).
- `RelayConfig`는 서버 전용(`serveronly`) 데이터셋이라 클라이언트에 내려가지 않는다.
- 임시 터널은 켤 때마다 주소가 바뀌므로, 그때마다 4~5를 다시 한다.
