-- 기존 거래와 수령 번호를 보존한다. 부분 체결은 별도의 sold 행, 마지막 체결/취소는 원래 행이다.
ALTER TABLE listings
  ADD COLUMN source_listing_id bigint REFERENCES listings(id),
  ADD COLUMN split_qty integer NOT NULL DEFAULT 0 CHECK (split_qty >= 0),
  ADD CONSTRAINT split_sale CHECK (source_listing_id IS NULL OR
    (status = 'sold' AND source_listing_id <> id AND split_qty = 0));

-- 합쳐진 묶음의 과거 거래는 남기고 현재 수량에서는 뺀다.
ALTER TABLE item_instances
  DROP CONSTRAINT item_instances_location_check,
  DROP CONSTRAINT item_instances_qty_check,
  ADD CHECK ((location = 'merged' AND qty = 0) OR
             (location IN ('inventory','listed','pending') AND qty > 0));

-- 프로젝트의 칸당 상한. 등록/구매 시에도 같은 값을 사용한다.
ALTER TABLE item_templates
  ADD CHECK (stackable = (tab = 'consume')),
  ADD COLUMN max_stack int GENERATED ALWAYS AS
    (CASE WHEN NOT stackable THEN 1 WHEN type = 'potion' THEN 300
          WHEN type = 'cube' THEN 30 WHEN type = 'hammer' THEN 5 ELSE 10 END) STORED;
CREATE FUNCTION validate_stack() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  capacity integer;
  units integer := NEW.qty;
BEGIN
  IF TG_TABLE_NAME = 'listings' THEN
    units := units + NEW.split_qty;
  END IF;
  IF units <> 1 THEN
    SELECT max_stack INTO STRICT capacity FROM item_templates WHERE id = NEW.template_id;
    IF capacity = 1 OR units > capacity THEN
      RAISE EXCEPTION 'Invalid item quantity for %', NEW.template_id USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER instance_capacity BEFORE INSERT OR UPDATE OF template_id, qty ON item_instances
  FOR EACH ROW EXECUTE FUNCTION validate_stack();
CREATE TRIGGER listing_capacity BEFORE INSERT OR UPDATE OF template_id, qty, split_qty ON listings
  FOR EACH ROW EXECUTE FUNCTION validate_stack();

-- 최초 이전 시점의 총량과 이후 지급량만 기록한다. 거래·분할·합산은 지급이 아니다.
CREATE TABLE item_supply (
  template_id text NOT NULL REFERENCES item_templates(id),
  qty bigint NOT NULL CHECK (qty > 0)
);
INSERT INTO item_supply SELECT template_id, sum(qty) FROM item_instances GROUP BY template_id;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM item_instances i JOIN item_templates t ON t.id=i.template_id WHERE i.qty>t.max_stack)
     OR EXISTS (SELECT 1 FROM listings l JOIN item_templates t ON t.id=l.template_id WHERE l.qty>t.max_stack)
  THEN RAISE EXCEPTION 'Existing stack exceeds capacity'; END IF;
END;
$$;

-- 부분 체결 기록 추가는 검색 대상이 아니다. 원본 잔량을 갱신할 때만 버전 버킷을 잠근다.
CREATE FUNCTION bump_active_listing_inserts() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  touched integer[];
BEGIN
  SELECT array_agg(DISTINCT (id % 32)::integer) INTO touched FROM new_listings WHERE status='active';
  IF touched IS NOT NULL THEN
    PERFORM bucket FROM market_search_revision WHERE bucket = ANY(touched) ORDER BY bucket FOR UPDATE;
    UPDATE market_search_revision SET version = gen_random_uuid() WHERE bucket = ANY(touched);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER market_search_listing_inserts ON listings;
CREATE TRIGGER market_search_listing_inserts AFTER INSERT ON listings
  REFERENCING NEW TABLE AS new_listings FOR EACH STATEMENT EXECUTE FUNCTION bump_active_listing_inserts();
