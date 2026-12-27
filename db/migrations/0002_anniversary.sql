-- 記念日に当たる日か（仕様書 6.5）。2月29日は、平年なら2月28日に使える（Q4）。
CREATE FUNCTION is_anniversary(month smallint, day smallint, on_date date) RETURNS boolean
LANGUAGE sql IMMUTABLE AS
$$ SELECT (month, day) = (extract(month FROM on_date), extract(day FROM on_date))
       OR (month = 2 AND day = 29
           AND extract(month FROM on_date) = 2 AND extract(day FROM on_date) = 28
           AND extract(month FROM on_date + 1) = 3) $$;
