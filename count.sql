-- everything the count keeps: npx wrangler@4 d1 execute opentv-wrapped-count --remote --file count.sql
CREATE TABLE IF NOT EXISTS made (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
