-- 「今日」の計算はこの関数だけで行う（仕様書 2・5）。日本時間の午前3時で区切る。
CREATE FUNCTION sokusai_date(t timestamptz) RETURNS date
LANGUAGE sql STABLE AS
$$ SELECT ((t AT TIME ZONE 'Asia/Tokyo') - interval '3 hours')::date $$;
