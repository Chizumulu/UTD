CREATE TABLE IF NOT EXISTS news_reader (article_id TEXT NOT NULL, reader_hash TEXT NOT NULL, counted_at INTEGER NOT NULL, PRIMARY KEY(article_id,reader_hash));
CREATE TABLE IF NOT EXISTS news_daily (article_id TEXT NOT NULL, day TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(article_id,day));
CREATE TRIGGER IF NOT EXISTS news_first_read AFTER INSERT ON news_reader BEGIN
 INSERT INTO news_daily(article_id,day,views) VALUES(NEW.article_id,date(NEW.counted_at,'unixepoch','+9 hours'),1) ON CONFLICT(article_id,day) DO UPDATE SET views=views+1;
END;
CREATE TRIGGER IF NOT EXISTS news_repeat_read AFTER UPDATE OF counted_at ON news_reader WHEN NEW.counted_at>OLD.counted_at BEGIN
 INSERT INTO news_daily(article_id,day,views) VALUES(NEW.article_id,date(NEW.counted_at,'unixepoch','+9 hours'),1) ON CONFLICT(article_id,day) DO UPDATE SET views=views+1;
END;
