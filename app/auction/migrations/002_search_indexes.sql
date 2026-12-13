CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX item_names_lower_trgm ON item_names USING gin (lower(name) gin_trgm_ops);
CREATE INDEX listings_active_recent ON listings (created_at DESC, id DESC)
  INCLUDE (template_id, expires_at) WHERE status = 'active';
CREATE INDEX listings_active_template_recent ON listings (template_id, created_at DESC, id DESC)
  INCLUDE (expires_at) WHERE status = 'active';

-- Redis 주소가 같아도 DB마다 서로 다른 검색 버전을 사용한다.
CREATE TABLE market_search_revision (
  bucket integer PRIMARY KEY CHECK (bucket BETWEEN 0 AND 32),
  version uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO market_search_revision (bucket) SELECT generate_series(0, 32);

-- 매물별 잠금 경합을 분산하고 여러 버전을 갱신할 때 잠금 순서를 맞춘다.
CREATE FUNCTION bump_listing_search_revisions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  touched integer[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT (id % 32)::integer) INTO touched FROM new_listings;
  ELSE
    SELECT array_agg(DISTINCT (n.id % 32)::integer) INTO touched
    FROM new_listings n JOIN old_listings o USING (id)
    WHERE ROW(n.status, n.expires_at, n.template_id, n.instance_id, n.seller_id,
              n.unit_price, n.qty, n.grade, n.add_grade, n.created_at)
          IS DISTINCT FROM
          ROW(o.status, o.expires_at, o.template_id, o.instance_id, o.seller_id,
              o.unit_price, o.qty, o.grade, o.add_grade, o.created_at);
  END IF;
  IF touched IS NOT NULL THEN
    PERFORM bucket FROM market_search_revision WHERE bucket = ANY(touched) ORDER BY bucket FOR UPDATE;
    UPDATE market_search_revision SET version = gen_random_uuid() WHERE bucket = ANY(touched);
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION bump_catalog_search_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE market_search_revision SET version = gen_random_uuid() WHERE bucket = 32;
  RETURN NULL;
END;
$$;

CREATE TRIGGER market_search_listing_inserts
  AFTER INSERT ON listings REFERENCING NEW TABLE AS new_listings
  FOR EACH STATEMENT EXECUTE FUNCTION bump_listing_search_revisions();

CREATE TRIGGER market_search_listings_structure
  AFTER DELETE OR TRUNCATE ON listings
  FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_search_revision();

-- 완료 탭 수령은 검색 결과의 필드를 바꾸지 않는다.
CREATE TRIGGER market_search_listing_changes
  AFTER UPDATE ON listings REFERENCING NEW TABLE AS new_listings OLD TABLE AS old_listings
  FOR EACH STATEMENT EXECUTE FUNCTION bump_listing_search_revisions();

CREATE TRIGGER market_search_seller_names
  AFTER UPDATE OF name ON players
  FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name)
  EXECUTE FUNCTION bump_catalog_search_revision();

CREATE TRIGGER market_search_item_names
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON item_names
  FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_search_revision();

CREATE TRIGGER market_search_templates
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON item_templates
  FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_search_revision();
