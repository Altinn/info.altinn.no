-- Addresses with page views that no page had, and what the CMS's redirect endpoint answered for them. An answer that
-- leads to a page also adds the address to page_addresses, as an earlier address of that page.
-- next_ask is the day to ask again, or NULL once the answer is settled.
CREATE TABLE redirect_lookups (
	path TEXT PRIMARY KEY,
	first_asked TEXT NOT NULL,
	last_asked TEXT NOT NULL,
	answer TEXT,
	first_answered TEXT,
	page_id TEXT,
	next_ask TEXT
) WITHOUT ROWID;
