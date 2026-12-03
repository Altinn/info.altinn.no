-- For the daily numbers of a single page, which would otherwise read every page of every day in the period.
CREATE INDEX page_views_by_path ON page_views (path, date);
