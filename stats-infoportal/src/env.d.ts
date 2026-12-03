// A secret that is only set if the CMS's Delivery API asks for a key, so it is not in wrangler.jsonc's required list.
interface Env {
	CMS_API_KEY?: string;
}
