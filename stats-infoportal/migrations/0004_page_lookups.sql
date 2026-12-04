-- For all languages together, which looks up a page or section's addresses before reading their page views.
CREATE INDEX pages_by_nb_path ON pages (nb_path);
CREATE INDEX page_addresses_by_page ON page_addresses (page_id);

-- Pages and sections are read by the primary key, one day at a time, so this index only made writing slower.
DROP INDEX page_views_by_path;
