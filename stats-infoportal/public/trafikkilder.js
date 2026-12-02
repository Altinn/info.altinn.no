import {
	$,
	bodyRow,
	el,
	getJson,
	headRow,
	numberFormat,
	percentFormat,
	readPeriod,
	replaceUrl,
	setError,
	startPeriod,
	writePeriod,
} from './common.js';

const CATEGORIES = [
	{ key: 'search', name: 'Søkemotor', color: 'var(--series-1)', darkText: false },
	{ key: 'ai', name: 'KI-assistent', color: 'var(--series-2)', darkText: false },
	{ key: 'altinn', name: 'Altinn og ID-porten', color: 'var(--series-3)', darkText: false },
	{ key: 'direct', name: 'Direkte eller ukjent', color: 'var(--series-4)', darkText: true },
	{ key: 'other', name: 'Andre', color: 'var(--series-5)', darkText: false },
];
const HOST_LIMIT = 50;

const state = { coverage: null, from: '', to: '', bots: false, category: '', allHosts: false };
let loadToken = 0;
let lastRows = null;

const value = (r) => (state.bots ? r.views : r.human_views);
// AI assistants are a small share for now, and "0 %" would read as none at all.
const share = (part, whole) => (!whole ? '' : part > 0 && part / whole < 0.0005 ? 'under 0,1 %' : percentFormat.format(part / whole));

function readUrl() {
	const params = new URLSearchParams(location.search);
	readPeriod(params);
	const category = params.get('kategori');
	state.category = CATEGORIES.some((c) => c.key === category) ? category : '';
	$('category').value = state.category;
}

function writeUrl() {
	const params = new URLSearchParams();
	writePeriod(params, state);
	if (state.category) params.set('kategori', state.category);
	replaceUrl(params);
}

async function load() {
	const token = ++loadToken;
	writeUrl();
	setError('');
	if (!state.from || !state.to || state.from > state.to) {
		setError('Velg en fra-dato som er før til-datoen.');
		return;
	}
	for (const card of document.querySelectorAll('.card')) card.classList.add('loading');
	try {
		const body = await getJson('/api/referrers', { from: state.from, to: state.to });
		if (token !== loadToken) return;
		lastRows = body.rows;
		render();
	} catch (error) {
		if (token === loadToken) setError(`Kunne ikke hente tallene. ${error.message}`);
	} finally {
		if (token === loadToken) for (const card of document.querySelectorAll('.card')) card.classList.remove('loading');
	}
}

function render() {
	// Links from one page on the site to another are not a way in, so they are counted apart from the rest.
	const rows = lastRows.filter((r) => r.category !== 'internal');
	const internal = lastRows.filter((r) => r.category === 'internal').reduce((t, r) => t + value(r), 0);
	const total = rows.reduce((t, r) => t + value(r), 0);
	renderCategories(rows, total, internal);
	renderHosts(rows, total);
	const csv = { from: state.from, to: state.to, format: 'csv' };
	if (state.category) csv.category = state.category;
	$('referrers-csv').href = `/api/referrers?${new URLSearchParams(csv)}`;
}

function renderCategories(rows, total, internal) {
	$('referrers-internal').hidden = internal === 0;
	$('referrers-internal').textContent =
		`I tillegg kom ${numberFormat.format(internal)} sidevisninger (${share(internal, total + internal)} av alle) fra lenker på info.altinn.no selv. De er ikke med her.`;
	const byCategory = CATEGORIES.map((c) => ({ ...c, value: rows.filter((r) => r.category === c.key).reduce((t, r) => t + value(r), 0) }));

	const container = $('referrer-bar');
	container.replaceChildren();
	if (total === 0) {
		container.append(el('p', 'empty', 'Ingen tall for denne perioden.'));
		return;
	}
	const bar = el('div', 'segbar');
	bar.setAttribute('role', 'img');
	bar.setAttribute(
		'aria-label',
		`Fordeling av sidevisninger utenfra etter hvor de kom fra: ${byCategory.map((c) => `${c.name} ${share(c.value, total)}`).join(', ')}`,
	);
	container.append(bar);
	const barWidth = container.clientWidth || 600;
	for (const c of byCategory) {
		if (c.value === 0) continue;
		const part = c.value / total;
		const block = el('div', c.darkText ? 'dark-text' : '');
		block.style.flex = `${part} 1 0`;
		block.style.background = c.color;
		block.title = `${c.name}: ${numberFormat.format(c.value)} (${share(c.value, total)})`;
		const text = percentFormat.format(part);
		// A block too narrow for its label shows none; the legend carries the number.
		if (part * barWidth > text.length * 8 + 14) block.textContent = text;
		bar.append(block);
	}
	// Each category in the legend shows its sites in the list below.
	const legend = el('ul', 'legend');
	for (const c of byCategory) {
		const item = el('li');
		const key = el('span', 'key-box');
		key.style.background = c.color;
		const button = el('button', 'link-button', `${c.name}: ${numberFormat.format(c.value)}`);
		button.type = 'button';
		button.title = `Vis nettstedene i kategorien ${c.name}`;
		button.addEventListener('click', () => {
			setCategory(c.key);
			$('hosts-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
		});
		item.append(key, button);
		legend.append(item);
	}
	container.append(legend);
}

function renderHosts(rows, total) {
	const names = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.name]));
	const matching = rows
		.filter((r) => value(r) > 0 && (!state.category || r.category === state.category))
		.sort((a, b) => value(b) - value(a));
	const shown = state.allHosts ? matching : matching.slice(0, HOST_LIMIT);
	const inCategory = state.category ? ` i kategorien ${names[state.category]}` : '';
	$('hosts-summary').textContent =
		matching.length === 0
			? `Ingen nettsteder${inCategory} i denne perioden.`
			: `Viser ${numberFormat.format(shown.length)} av ${numberFormat.format(matching.length)} nettsteder${inCategory}, de med flest sidevisninger først. Andelen er av alle sidevisninger utenfra.`;
	$('referrers-table').replaceChildren(
		headRow(['Nettsted', 'Kategori', 'Sidevisninger', 'Andel'], [false, false, true, true]),
		...shown.map((r) =>
			bodyRow([
				[r.host || '(ingen lenke)', 'path'],
				[names[r.category], '', 'Kategori'],
				[numberFormat.format(value(r)), 'num', 'Sidevisninger'],
				[share(value(r), total), 'num', 'Andel'],
			]),
		),
	);
	$('hosts-more').hidden = shown.length >= matching.length;
	$('hosts-more').textContent = `Vis alle ${numberFormat.format(matching.length)}`;
}

function setCategory(category) {
	state.category = category;
	state.allHosts = false;
	$('category').value = category;
	writeUrl();
	if (lastRows) render();
}

async function start() {
	for (const c of CATEGORIES) {
		const option = el('option', '', c.name);
		option.value = c.key;
		$('category').append(option);
	}
	readUrl();
	const started = await startPeriod(state, () => {
		state.allHosts = false;
		load();
	});
	if (!started) return;
	$('category').addEventListener('change', () => setCategory($('category').value));
	$('hosts-more').addEventListener('click', () => {
		state.allHosts = true;
		render();
	});
	let resizeTimer;
	window.addEventListener('resize', () => {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(() => lastRows && render(), 150);
	});
	await load();
}

start();
