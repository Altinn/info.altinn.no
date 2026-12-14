-- Every page the CMS sync has seen, with its address in each language as the last sync that saw it had it. A page
-- removed from the CMS stays, so its earlier page views still count under its bokmål address.
CREATE TABLE pages (
	page_id TEXT PRIMARY KEY,
	content_type TEXT NOT NULL,
	nb_path TEXT,
	nn_path TEXT,
	en_path TEXT
) WITHOUT ROWID;

-- Every address a page has had, kept after a page moves, so earlier page views still find their page.
CREATE TABLE page_addresses (
	path TEXT PRIMARY KEY,
	page_id TEXT NOT NULL,
	language TEXT NOT NULL,
	first_seen TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE cms_syncs (
	synced_at TEXT PRIMARY KEY,
	pages INTEGER NOT NULL,
	pages_changed INTEGER NOT NULL,
	addresses_changed INTEGER NOT NULL
) WITHOUT ROWID;
