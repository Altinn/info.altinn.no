export type ReferrerCategory = 'internal' | 'direct' | 'search' | 'ai' | 'altinn' | 'other';

const AI_ASSISTANTS = [
	'chatgpt.com',
	'chat.openai.com',
	'perplexity.ai',
	'copilot.microsoft.com',
	'gemini.google.com',
	'claude.ai',
	'chat.mistral.ai',
	'you.com',
	'meta.ai',
	'grok.com',
];
const SEARCH_ENGINES = [
	'bing.com',
	'duckduckgo.com',
	'ecosia.org',
	'kvasir.no',
	'startpage.com',
	'qwant.com',
	'search.brave.com',
	'baidu.com',
	// The Google app on Android sends its package name as the referrer.
	'com.google.android.googlequicksearchbox',
];
const ALTINN = ['altinn.no', 'altinn.cloud', 'idporten.no'];

function matches(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

// `site` is the site's own host: a link from one of its pages to another is no way in from outside.
export function referrerCategory(host: string, site: string): ReferrerCategory {
	if (host === '') return 'direct';
	if (host === site) return 'internal';
	// gemini.google.com is an assistant, so assistants are matched before Google search.
	if (AI_ASSISTANTS.some((d) => matches(host, d))) return 'ai';
	if (/^(www\.)?(google|yandex)\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host) || /(^|\.)search\.yahoo\.com$/.test(host)) return 'search';
	if (SEARCH_ENGINES.some((d) => matches(host, d))) return 'search';
	if (ALTINN.some((d) => matches(host, d))) return 'altinn';
	return 'other';
}
