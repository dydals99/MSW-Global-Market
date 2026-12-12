"""번역 중계 서버. MSW 서버가 채팅 한 줄과 받는 언어를 보내면 번역문을 돌려준다.

uvicorn server:app --host 127.0.0.1 --port 8790

POST /translate
  헤더  X-Relay-Key: app/.env의 RELAY_KEY
  본문  {"text": "...", "lang": "ko", "targets": ["en", "zhTw"]}
  응답  {"translations": {"en": "...", "zhTw": "..."}, "ms": 812}

번역하지 못한 언어는 translations에서 빠진다. MSW는 빠진 언어에 원문을 보여 준다.
MSW는 16초 안에 응답이 없으면 같은 요청을 다시 보내므로(08-public-http), 10초가 넘으면 빈 결과를 돌려준다.
"""

import asyncio
import hmac
import logging
import os
import threading
import time
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from glossary import LANGS, Glossary
from translator import Llm, detect_src, translate

ENV_PATH = Path(__file__).resolve().parents[1] / ".env"
TIMEOUT_SECONDS = 10
MAX_TEXT = 200
KEEP_WARM_SECONDS = 240

log = logging.getLogger("relay")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")


def read_env():
    values = {}
    if ENV_PATH.exists():
        for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
            name, _, value = line.partition("=")
            if name.strip() and not name.startswith("#"):
                values[name.strip()] = value.strip()
    return values | {k: v for k, v in os.environ.items() if k in ("RELAY_KEY", "LLM_SERVER")}


ENV = read_env()
RELAY_KEY = ENV.get("RELAY_KEY", "")
if not RELAY_KEY:
    raise SystemExit(f"{ENV_PATH}에 RELAY_KEY가 없다")

glossary = Glossary()
engine = Llm(ENV.get("LLM_SERVER", "ollama"))
# 첫 요청은 모델을 올리느라 9초 가까이 걸렸다(Ollama). 켜질 때 한 번 번역해 두어 10초 제한에 걸리지 않게 한다.
started = time.perf_counter()
translate(engine, glossary, "안녕하세요", "ko", ["en"])
log.info("warmup %dms", (time.perf_counter() - started) * 1000)


def keep_warm():
    """Ollama는 5분 동안 요청이 없으면 모델을 내린다. 그 뒤 첫 채팅이 3초 가까이 걸려 4분마다 한 번 번역해 둔다."""
    while True:
        time.sleep(KEEP_WARM_SECONDS)
        try:
            translate(engine, glossary, "안녕하세요", "ko", ["en"])
        except Exception as error:  # 모델 서버가 잠깐 꺼져 있어도 중계 서버는 계속 돈다
            log.warning("keep warm failed: %r", error)


if ENV.get("LLM_SERVER", "ollama") == "ollama":
    threading.Thread(target=keep_warm, daemon=True).start()
app = FastAPI()


class TranslateRequest(BaseModel):
    text: str = Field(max_length=MAX_TEXT)
    lang: str
    targets: list[str] = Field(max_length=len(LANGS))


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/translate")
async def translate_chat(request: TranslateRequest, x_relay_key: str = Header(default="")):
    if not hmac.compare_digest(x_relay_key, RELAY_KEY):
        raise HTTPException(401)
    if request.lang not in LANGS:
        raise HTTPException(400, "unknown lang")
    started = time.perf_counter()
    src = detect_src(request.text, request.lang)
    try:
        outputs, routes, calls = await asyncio.wait_for(
            run_in_threadpool(translate, engine, glossary, request.text, src, request.targets),
            TIMEOUT_SECONDS)
    except asyncio.TimeoutError:
        outputs, routes, calls = {}, {"all": "timeout"}, []
    except Exception as error:  # 모델 서버가 꺼져 있는 경우 등. MSW는 원문을 보여 준다.
        log.warning("translate failed: %r", error)
        outputs, routes, calls = {}, {"all": "error"}, []
    ms = round((time.perf_counter() - started) * 1000)
    # 채팅 내용은 남기지 않는다. calls는 모델 호출마다 걸린 ms다(두 번이면 사전 용어를 처음에 지키지 못한 줄).
    log.info("translate %s(set %s) -> %s calls=%s %dms chars=%d", src, request.lang, routes, calls, ms, len(request.text))
    return {"translations": outputs, "ms": ms}
