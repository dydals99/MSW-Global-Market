# 08-public-http: 공개 월드에서 내 PC 중계 서버까지 HTTP 왕복

공개 월드의 MSW 서버가 터널을 거쳐 내 PC의 서버를 부를 수 있는지 확인하고, 지연 시간과 HTTP 제한(분당 호출 수, 타임아웃, 실패 응답)을 잰다. 결과와 결론은 [검증 기록](../../../docs/validation/08-public-http.md)에 있다.

| 위치 | 역할 |
| --- | --- |
| `app/spikes/08-public-http/echo_server.py` | 키를 확인하고 받은 JSON을 돌려주는 서버. `?delayMs=`로 응답을 늦추고, `/report`로 MSW가 보낸 측정 결과를 저장한다 |
| `content/RootDesk/MyDesk/HttpSpike/PublicHttpSpikeLogic.mlua` | 요청을 보내고 시간을 재서 `/report`로 보내는 스크립트 |
| `results/` | `maker-*`는 Maker Play, `published-*`는 공개 월드. `requests.jsonl`은 echo 서버에 도착한 요청, `reports.jsonl`은 MSW가 보낸 측정 결과 |

공개 월드의 로그는 볼 수 없어서, MSW 서버가 측정 결과를 echo 서버로 보낸다.

## 실행

1. `app/.env`에 이번 측정에만 쓸 임시 키를 `SPIKE_HTTP_KEY=...`로 넣는다.
2. echo 서버와 터널을 켠다. 터널 주소(`https://....trycloudflare.com`)는 cloudflared 출력에 나온다.

   ```
   python app/spikes/08-public-http/echo_server.py
   cloudflared tunnel --url http://127.0.0.1:8787
   ```

3. `PublicHttpSpikeLogic.mlua`의 `BaseUrl`에 터널 주소를, `RelayKey`에 임시 키를 넣는다. 둘이 비어 있으면 스크립트는 아무것도 하지 않는다.
4. Maker에서 Refresh → Play로 먼저 돌려 본 뒤, 월드를 출시하고 클라이언트로 들어가 4분 머문다. 클라이언트가 들어오고 3초 뒤에 시작해 약 3분 걸린다.
5. 끝나면 `BaseUrl`과 `RelayKey`를 비우고, `app/.env`의 임시 키를 지우고, 터널을 닫는다.

- 출시한 월드의 스크립트는 클라이언트에서 보일 수 있으므로, 측정 동안 키와 터널 주소는 노출될 수 있다고 본다.
- 01-http의 `HttpSpikeLogic`은 `EchoUrl`을 넣었을 때만 Maker Play에서 같은 포트(8787)로 보낸다. 키가 없어 401로 막히며, 결과에는 섞이지 않는다.

## 측정 순서

1. 키를 `X-Relay-Key` 헤더로 보낸다. 안 되면 본문의 `relayKey`로 바꾼다.
2. 틀린 키로 보내 무엇이 돌아오는지 본다.
3. 서버 왕복 10회
4. 클라이언트 → 서버 → echo → 클라이언트 왕복 10회
5. 5초 늦은 응답, 35초 늦은 응답
6. 65초 기다린 뒤 130회 연속 요청. 막히면 2초마다 다시 보내 풀리는 시점을 잰다.
