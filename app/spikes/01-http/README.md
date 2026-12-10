# 01-http: MSW에서 외부 서버로 HTTP POST

MSW 스크립트가 외부 서버와 통신할 수 있는지, 왕복에 얼마나 걸리는지 확인한다. 결과는 [docs/validation.md](../../../docs/validation.md)에 기록한다.

| 위치 | 역할 |
| --- | --- |
| `app/spikes/01-http/echo_server.py` | 받은 JSON을 그대로 돌려주는 서버 |
| `content/RootDesk/MyDesk/HttpSpike/HttpSpikeLogic.mlua` | POST를 보내고 시간을 재는 스크립트 |

## 실행

1. 저장소 루트에서 echo 서버를 켠다. Python 표준 라이브러리만 쓰므로 설치할 것은 없다.

   ```
   python app/spikes/01-http/echo_server.py
   ```

2. `HttpSpikeLogic.mlua`의 `EchoUrl`에 `http://127.0.0.1:8787/echo`를 넣는다. 비어 있으면 스크립트는 아무것도 하지 않는다(평소에는 비워 둔다).
3. Maker에서 월드를 열고 Refresh한 뒤 Play한다. 약 2초 뒤 검증이 자동으로 시작된다.
4. Maker 콘솔에서 `[VRF]`로 검색한다. 측정이 끝나면 `EchoUrl`을 다시 비운다.

## 로그 읽기

| 로그 | 의미 |
| --- | --- |
| `server-post RESULT` | MSW 서버 → echo 서버 왕복. 첫 요청은 `warmup`으로 따로 남기고 통계에서 뺀다 |
| `client-rpc RESULT` | 클라이언트 → MSW 서버 → echo 서버 → 클라이언트 전체 시간. 실제 채팅과 같은 흐름 |
| `client-direct RESULT` | 클라이언트에서 직접 호출한 결과 |

- `start` 뒤에 `RESULT`가 없으면 중간에 오류로 멈춘 것이다. 바로 아래의 오류 로그를 본다.
- 클라이언트 직접 호출이 실제로 나갔는지는 echo 서버 로그에 `source='client-direct'`가 있는지로 판단한다.

## echo 서버에 닿지 않을 때

MSW 서버 스크립트가 이 PC 밖에서 실행되면 `127.0.0.1`로는 닿지 않는다. 그때는 HTTPS 터널로 8787 포트를 열고 `HttpSpikeLogic.mlua`의 `EchoUrl`을 터널 주소(`https://.../echo`)로 바꾼다.

- 터널 주소는 커밋하지 않는다. 측정이 끝나면 `EchoUrl`을 다시 비운다.
- 터널을 열어 둔 동안에는 누구나 echo 서버에 접속할 수 있으므로 측정 후 바로 닫는다.
