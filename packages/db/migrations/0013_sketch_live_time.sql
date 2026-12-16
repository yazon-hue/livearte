-- Sketch now promises a live site in about five days (owner's decision, 16 Dec 2026).
-- Only replaces the line while it still says "two weeks", so an owner edit is never overwritten.
UPDATE price_book
SET inclusions = (
      SELECT jsonb_agg(CASE WHEN item = '"Live in about two weeks"'::jsonb THEN '"Live in about five days"'::jsonb ELSE item END ORDER BY pos)
      FROM jsonb_array_elements(price_book.inclusions) WITH ORDINALITY AS t(item, pos)
    ),
    updated_at = now()
WHERE code = 'sketch' AND inclusions @> '["Live in about two weeks"]'::jsonb;
