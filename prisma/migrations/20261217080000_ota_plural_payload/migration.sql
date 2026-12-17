-- Existing publications did not capture plural forms. NULL preserves that
-- distinction without trying to reconstruct past forms from live data.
ALTER TABLE "ota_publications" ADD COLUMN "plural_payload" JSONB;
