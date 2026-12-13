-- 경매장 거래 서버의 첫 스키마.
-- 메소와 아이템의 원본은 이 DB다. MSW는 받아서 보여 주기만 한다.
-- 검색용 인덱스는 11-auction-search에서 전후를 재려고 아직 넣지 않는다. 여기 있는 인덱스는 거래의 정확성에 필요한 것만이다.

CREATE TABLE players (
  id          text PRIMARY KEY,                -- MSW UserId. 시드 판매자는 'seed:번호'
  name        text NOT NULL,
  meso        bigint NOT NULL DEFAULT 0 CHECK (meso >= 0),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 아이템 종류. ShopItems.csv와 GameTerms.csv에서 시드가 채운다.
CREATE TABLE item_templates (
  id          text PRIMARY KEY,                -- item.1302012
  tab         text NOT NULL CHECK (tab IN ('weapon', 'armor', 'consume')),
  type        text NOT NULL,
  job         text NOT NULL,                   -- 'warrior', 'common', 'warrior|thief'
  req_level   integer NOT NULL,
  stackable   boolean NOT NULL,
  options     jsonb NOT NULL DEFAULT '[]'      -- [{"name": "attack", "value": 83}]
);

-- 언어별 공식 이름. 어느 언어로 검색해도 같은 아이템을 찾는다.
CREATE TABLE item_names (
  item_id     text NOT NULL REFERENCES item_templates (id),
  lang        text NOT NULL CHECK (lang IN ('ko', 'en', 'zhTw', 'zhCn', 'ja')),
  name        text NOT NULL,
  PRIMARY KEY (item_id, lang)
);

-- 실제 아이템 한 개(소비 아이템은 한 묶음). 아이템마다 고유 id가 있어 복사·분실을 추적할 수 있다.
-- location: inventory(가방) → listed(경매장에 올림) → pending(거래가 끝나 수령 대기) → inventory
CREATE TABLE item_instances (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  template_id    text NOT NULL REFERENCES item_templates (id),
  owner_id       text NOT NULL REFERENCES players (id),
  qty            integer NOT NULL CHECK (qty > 0),
  grade          smallint NOT NULL DEFAULT 0 CHECK (grade BETWEEN 0 AND 4),       -- 잠재능력 0 없음, 1 레어 … 4 레전드리
  add_grade      smallint NOT NULL DEFAULT 0 CHECK (add_grade BETWEEN 0 AND 4),   -- 에디셔널 잠재능력
  potential      jsonb NOT NULL DEFAULT '[]',
  add_potential  jsonb NOT NULL DEFAULT '[]',
  location       text NOT NULL CHECK (location IN ('inventory', 'listed', 'pending')),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX item_instances_owner ON item_instances (owner_id, location);

-- 매물. 완료 탭의 거래 기록도 이 표에서 읽는다.
-- 수령: 팔린 매물은 판매자가 대금을, 구매자가 아이템을 받는다. 취소·만료된 매물은 판매자가 아이템을 돌려받는다.
CREATE TABLE listings (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  instance_id        bigint NOT NULL REFERENCES item_instances (id),
  seller_id          text NOT NULL REFERENCES players (id),
  template_id        text NOT NULL REFERENCES item_templates (id),
  unit_price         bigint NOT NULL CHECK (unit_price > 0),
  qty                integer NOT NULL CHECK (qty > 0),
  grade              smallint NOT NULL DEFAULT 0,
  add_grade          smallint NOT NULL DEFAULT 0,
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sold', 'cancelled', 'expired')),
  buyer_id           text REFERENCES players (id),
  fee                bigint CHECK (fee >= 0),    -- 팔렸을 때 뗀 수수료
  created_at         timestamptz NOT NULL DEFAULT now(),
  expires_at         timestamptz NOT NULL,
  closed_at          timestamptz,
  seller_claimed_at  timestamptz,
  buyer_claimed_at   timestamptz,
  CHECK ((status = 'sold') = (buyer_id IS NOT NULL)),
  CHECK ((status = 'sold') = (fee IS NOT NULL)),
  CHECK ((status = 'active') = (closed_at IS NULL)),
  CHECK (buyer_id IS NULL OR buyer_id <> seller_id)
);
-- 같은 아이템을 두 번 올릴 수 없다
CREATE UNIQUE INDEX listings_one_active_per_instance ON listings (instance_id) WHERE status = 'active';
CREATE INDEX listings_seller ON listings (seller_id, status);
CREATE INDEX listings_buyer ON listings (buyer_id) WHERE buyer_id IS NOT NULL;

-- 메소가 움직일 때마다 한 줄. 총량 검사(10-auction-consistency)가 이 표로 메소의 출처를 따진다.
CREATE TABLE meso_ledger (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player_id      text NOT NULL REFERENCES players (id),
  delta          bigint NOT NULL,
  balance_after  bigint NOT NULL CHECK (balance_after >= 0),
  reason         text NOT NULL CHECK (reason IN ('grant', 'buy', 'proceeds')),
  listing_id     bigint REFERENCES listings (id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meso_ledger_player ON meso_ledger (player_id);

CREATE TABLE wishlist (
  player_id   text NOT NULL REFERENCES players (id),
  listing_id  bigint NOT NULL REFERENCES listings (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, listing_id)
);

-- 같은 요청이 두 번 와도 한 번만 처리한다. MSW는 16초 안에 응답이 없으면 같은 요청을 다시 보낸다(08-public-http).
-- 거래와 같은 트랜잭션에서 저장해, 거래가 되면 기록도 반드시 남고 거래가 안 되면 기록도 남지 않는다.
CREATE TABLE processed_requests (
  request_id  text PRIMARY KEY,
  player_id   text NOT NULL,
  operation   text NOT NULL,
  response    jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
