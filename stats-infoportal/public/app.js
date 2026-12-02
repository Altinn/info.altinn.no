const SVG_NS = 'http://www.w3.org/2000/svg';
const numberFormat = new Intl.NumberFormat('nb-NO');
const compactFormat = new Intl.NumberFormat('nb-NO', { notation: 'compact', maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat('nb-NO', { style: 'percent', maximumFractionDigits: 1 });
const dayFormat = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDayFormat = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fullDayFormat = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const CATEGORIES = [
	{ key: 'search', name: 'Søkemotor', color: 'var(--series-1)', darkText: false },
	{ key: 'ai', name: 'KI-assistent', color: 'var(--series-2)', darkText: false },
	{ key: 'altinn', name: 'Altinn og ID-porten', color: 'var(--series-3)', darkText: false },
	{ key: 'direct', name: 'Direkte eller ukjent', color: 'var(--series-4)', darkText: true },
	{ key: 'other', name: 'Andre', color: 'var(--series-5)', darkText: false },
];
const PAGE_LIMIT = 100;
// Where the sections start for each language choice; all languages together follow the bokmål addresses.
const ROOTS = { alle: '/', nb: '/', nn: '/nn/', en: '/en/' };
const LANGUAGE_NAMES = { alle: '', nb: ' på bokmål', nn: ' på nynorsk', en: ' på engelsk' };
// Under all languages, what is left under /nn/ and /en/ are the addresses that could not be linked to a bokmål page.
const UNLINKED = [
	{ path: '/nn/', lang: 'nn', name: 'Nynorsk som ikke er koblet til en bokmålsside', short: 'Nynorsk uten bokmålsside', all: 'Vis alle sider på nynorsk' },
	{ path: '/en/', lang: 'en', name: 'Engelsk som ikke er koblet til en bokmålsside', short: 'Engelsk uten bokmålsside', all: 'Vis alle sider på engelsk' },
];
const unlinkedAt = (lang, path) => (lang === 'alle' ? UNLINKED.find((u) => path.startsWith(u.path)) : undefined);
const SECTION_LIMIT = 50;

const $ = (id) => document.getElementById(id);
const state = { coverage: null, from: '', to: '', bots: false, lang: 'alle', search: '', limit: PAGE_LIMIT, page: null, section: '/', allSections: false };
// The whole page, the explorer and the pages list each count their requests, so an answer that arrives after a newer
// request for the same part is dropped instead of drawn over it.
let loadToken = 0;
let explorerToken = 0;
let pagesToken = 0;
let lastDaily = [];
let lastExplorer = null;

// ---------- dates ----------

function addDays(date, days) {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}
function daysBetween(from, to) {
	return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}
function datesIn(from, to) {
	const dates = [];
	for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
	return dates;
}
const asDate = (date) => new Date(`${date}T00:00:00Z`);

// ---------- data ----------

async function getJson(path, params) {
	const response = await fetch(`${path}?${new URLSearchParams(params)}`);
	if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
	return response.json();
}
const views = (row) => (state.bots ? row.views : row.human_views);
const visits = (row) => (state.bots ? row.visits : row.human_visits);

// ---------- filters ----------

function applyPreset() {
	const preset = $('preset').value;
	const custom = preset === 'custom';
	$('from-field').hidden = !custom;
	$('to-field').hidden = !custom;
	const { first, last } = state.coverage;
	if (custom) {
		state.from = $('from').value || state.from;
		state.to = $('to').value || state.to;
		return;
	}
	state.to = last;
	if (preset === 'all') state.from = first;
	else if (preset === 'ytd') state.from = `${last.slice(0, 4)}-01-01`;
	else state.from = addDays(last, -(Number(preset) - 1));
	if (state.from < first) state.from = first;
	$('from').value = state.from;
	$('to').value = state.to;
}

function readUrl() {
	const params = new URLSearchParams(location.search);
	const from = params.get('from');
	const to = params.get('to');
	if (from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
		$('preset').value = 'custom';
		$('from').value = from;
		$('to').value = to;
	} else if (params.get('periode')) {
		$('preset').value = params.get('periode');
		if (!$('preset').value) $('preset').value = '30';
	}
	$('bots').checked = params.get('roboter') === 'ja';
	const lang = params.get('sprak');
	state.lang = lang && Object.hasOwn(ROOTS, lang) ? lang : 'alle';
	document.querySelector(`input[name="lang"][value="${state.lang}"]`).checked = true;
	const page = params.get('side');
	const section = params.get('seksjon');
	state.page = page?.startsWith('/') ? page : null;
	state.section = state.page ? parentSection(state.page) : section?.startsWith(ROOTS[state.lang]) && section.endsWith('/') ? section : ROOTS[state.lang];
	$('search').value = params.get('sok') ?? '';
	state.search = $('search').value.trim();
}

function writeUrl() {
	const params = new URLSearchParams();
	if ($('preset').value === 'custom') {
		params.set('from', state.from);
		params.set('to', state.to);
	} else if ($('preset').value !== '30') params.set('periode', $('preset').value);
	if (state.bots) params.set('roboter', 'ja');
	if (state.lang !== 'alle') params.set('sprak', state.lang);
	if (state.search) params.set('sok', state.search);
	if (state.page) params.set('side', state.page);
	else if (state.section !== ROOTS[state.lang]) params.set('seksjon', state.section);
	const query = params.toString();
	history.replaceState(null, '', query ? `?${query}` : location.pathname);
}

// ---------- loading ----------

async function loadAll() {
	const token = ++loadToken;
	const explorerAt = ++explorerToken;
	const pagesAt = ++pagesToken;
	writeUrl();
	setError('');
	if (!state.from || !state.to || state.from > state.to) {
		setError('Velg en fra-dato som er før til-datoen.');
		return;
	}
	for (const el of document.querySelectorAll('.tiles, .card')) el.classList.add('loading');
	const period = { from: state.from, to: state.to, lang: state.lang };
	const length = daysBetween(state.from, state.to);
	const previous = { from: addDays(state.from, -length), to: addDays(state.from, -1), lang: state.lang };
	try {
		const [daily, prev, pages, referrers, explorer] = await Promise.all([
			getJson('/api/daily', period),
			previous.from >= state.coverage.first ? getJson('/api/daily', previous) : null,
			getJson('/api/pages', pageParams()),
			getJson('/api/referrers', period),
			explorerData(currentView()),
		]);
		if (token !== loadToken) return;
		renderTiles(daily.rows, prev && prev.rows.length === length ? prev.rows : null, length);
		renderDaily(daily.rows);
		if (pagesAt === pagesToken) renderPages(pages);
		renderReferrers(referrers.rows);
		if (explorerAt === explorerToken) renderExplorer(explorer);
		setDownloads();
	} catch (error) {
		if (token === loadToken) setError(`Kunne ikke hente tallene. ${error.message}`);
	} finally {
		if (token === loadToken) {
			for (const el of document.querySelectorAll('.loading')) {
				if (el === $('explorer-card') && explorerAt !== explorerToken) continue;
				el.classList.remove('loading');
			}
		}
	}
}

function pageParams(extra = {}) {
	return { from: state.from, to: state.to, lang: state.lang, q: state.search, sort: state.bots ? 'all' : 'human', limit: state.limit, ...extra };
}

async function loadPages(failure) {
	const token = ++pagesToken;
	writeUrl();
	try {
		const pages = await getJson('/api/pages', pageParams());
		if (token !== pagesToken) return;
		renderPages(pages);
		setDownloads();
	} catch (error) {
		if (token === pagesToken) setError(`${failure} ${error.message}`);
	}
}

// The section a page sits in: /a/b/ is in /a/, and /a/b.pdf too.
function parentSection(path) {
	const trimmed = path.endsWith('/') ? path.slice(0, -1) : path;
	return trimmed.slice(0, trimmed.lastIndexOf('/') + 1) || '/';
}

const currentView = () => ({
	from: state.from,
	to: state.to,
	lang: state.lang,
	bots: state.bots,
	page: state.page,
	section: state.section,
});

// The answer keeps the view it was asked for, so drawing it again later, as on a resize, cannot mix it with a newer
// choice of page or section.
async function explorerData(view) {
	const { from, to, lang, bots, page, section } = view;
	if (page) {
		const [daily, parts] = await Promise.all([
			getJson('/api/daily', { from, to, lang, path: page }),
			page.endsWith('/') ? getJson('/api/sections', { from, to, lang, prefix: page }) : null,
		]);
		return { view, daily: daily.rows, list: null, hasParts: Boolean(parts?.rows.some((r) => r.path !== page)) };
	}
	const [list, daily] = await Promise.all([
		getJson('/api/sections', { from, to, lang, prefix: section, sort: bots ? 'all' : 'human' }),
		section === ROOTS[lang] ? null : getJson('/api/daily', { from, to, lang, section }),
	]);
	return { view, daily: daily?.rows ?? null, list: list.rows, hasParts: false };
}

async function select(section, page) {
	state.section = section;
	state.page = page;
	state.allSections = false;
	writeUrl();
	const token = ++explorerToken;
	const card = $('explorer-card');
	card.classList.add('loading');
	try {
		const data = await explorerData(currentView());
		if (token !== explorerToken) return;
		renderExplorer(data);
		setDownloads();
		// Choosing a page further down, in this list or in the pages list, brings its chart into view.
		if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
	} catch (error) {
		if (token === explorerToken) setError(`Kunne ikke hente tallene. ${error.message}`);
	} finally {
		if (token === explorerToken) card.classList.remove('loading');
	}
}
const openSection = (prefix) => select(prefix, null);
const openPage = (path) => select(parentSection(path), path);

function setError(message) {
	$('error').textContent = message;
	$('error').hidden = !message;
}

function setDownloads() {
	const params = (extra = {}) => new URLSearchParams({ from: state.from, to: state.to, lang: state.lang, format: 'csv', ...extra });
	$('daily-csv').href = `/api/daily?${params()}`;
	$('pages-csv').href = `/api/pages?${params({ q: state.search, sort: state.bots ? 'all' : 'human' })}`;
	$('referrers-csv').href = `/api/referrers?${new URLSearchParams({ from: state.from, to: state.to, format: 'csv' })}`;
	$('explorer-csv').href = state.page
		? `/api/daily?${params({ path: state.page })}`
		: `/api/sections?${params({ prefix: state.section, sort: state.bots ? 'all' : 'human' })}`;

}

// ---------- tiles ----------

function renderTiles(rows, previousRows, length) {
	const sum = (list, f) => list.reduce((total, row) => total + f(row), 0);
	const collected = rows.length;
	const tiles = [
		{ label: 'Sidevisninger', value: sum(rows, views), previous: previousRows && sum(previousRows, views) },
		{ label: 'Besøk', value: sum(rows, visits), previous: previousRows && sum(previousRows, visits) },
		{
			label: 'Sidevisninger per dag i snitt',
			value: collected ? Math.round(sum(rows, views) / collected) : 0,
			previous: previousRows && Math.round(sum(previousRows, views) / previousRows.length),
		},
	];
	const container = $('tiles');
	container.replaceChildren(
		...tiles.map((t) => {
			const tile = el('div', 'tile');
			tile.append(el('div', 'tile-label', t.label), el('div', 'tile-value', numberFormat.format(t.value)));
			let delta = '';
			if (collected < length) delta = `${collected} av ${length} dager har tall`;
			else if (t.previous) {
				const change = (t.value - t.previous) / t.previous;
				delta = `${change >= 0 ? '+' : '−'}${percentFormat.format(Math.abs(change))} mot de ${length} dagene før`;
			} else delta = 'Ingen tall for perioden før å sammenligne med';
			tile.append(el('div', 'tile-delta', delta));
			return tile;
		}),
	);
}

// ---------- line chart ----------

function lineChart(container, { from, to, rows, series, label }) {
	container.replaceChildren();
	container.removeAttribute('tabindex');
	if (rows.length === 0) {
		container.append(el('p', 'empty', 'Ingen tall for denne perioden.'));
		return;
	}
	const legend = el('ul', 'legend');
	for (const s of series) {
		const item = el('li');
		const key = el('span', 'key-line');
		key.style.background = s.color;
		item.append(key, document.createTextNode(s.name));
		legend.append(item);
	}
	container.append(legend);

	const dates = datesIn(from, to);
	const byDate = new Map(rows.map((r) => [r.date, r]));
	const width = Math.max(container.clientWidth, 300);
	const height = 260;
	const margin = { top: 8, right: 104, bottom: 28, left: 52 };
	const plotW = width - margin.left - margin.right;
	const plotH = height - margin.top - margin.bottom;
	const step = dates.length > 1 ? plotW / (dates.length - 1) : plotW;
	const x = (i) => margin.left + (dates.length > 1 ? i * step : plotW / 2);
	const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => s.value(r))));
	const { ticks, top } = niceTicks(max);
	const y = (v) => margin.top + plotH - (v / top) * plotH;

	const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': label });

	const bandW = Math.max(step, 2);
	for (const [i, d] of dates.entries()) {
		if (byDate.get(d)?.approximate) {
			const left = Math.max(margin.left, x(i) - bandW / 2);
			const right = Math.min(margin.left + plotW, x(i) + bandW / 2);
			svg.append(svgEl('rect', { class: 'approx', x: left, y: margin.top, width: Math.max(right - left, 2), height: plotH }));
		}
	}

	const grid = svgEl('g', { class: 'grid' });
	const axis = svgEl('g', { class: 'axis' });
	for (const t of ticks) {
		if (t > 0) grid.append(svgEl('line', { x1: margin.left, x2: margin.left + plotW, y1: y(t), y2: y(t) }));
		const text = svgEl('text', { x: margin.left - 8, y: y(t) + 4, 'text-anchor': 'end' });
		text.textContent = top >= 10_000 ? compactFormat.format(t) : numberFormat.format(t);
		axis.append(text);
	}
	const labelEvery = Math.max(1, Math.ceil(dates.length / Math.max(2, Math.floor(plotW / 80))));
	for (let i = 0; i < dates.length; i += labelEvery) {
		const text = svgEl('text', { x: x(i), y: height - 6, 'text-anchor': 'middle' });
		text.textContent = dayFormat.format(asDate(dates[i]));
		axis.append(text);
	}
	svg.append(grid, svgEl('line', { class: 'baseline', x1: margin.left, x2: margin.left + plotW, y1: y(0), y2: y(0) }), axis);

	const ends = [];
	for (const s of series) {
		let d = '';
		let pen = false;
		let last = null;
		for (const [i, date] of dates.entries()) {
			const row = byDate.get(date);
			if (!row) {
				pen = false;
				continue;
			}
			d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(s.value(row)).toFixed(1)}`;
			pen = true;
			last = { i, v: s.value(row) };
		}
		svg.append(svgEl('path', { class: 'series', d, stroke: s.color }));
		if (last) ends.push({ name: s.name, color: s.color, x: x(last.i), y: y(last.v) });
	}
	// End labels only where they stay clear of each other; the legend names the lines either way.
	const labelsFit = ends.every((a, i) => ends.every((b, j) => i === j || Math.abs(a.y - b.y) >= 16));
	if (labelsFit) {
		for (const e of ends) {
			svg.append(svgEl('circle', { class: 'dot', cx: e.x, cy: e.y, r: 4, fill: e.color }));
			const text = svgEl('text', { class: 'end-label', x: e.x + 8, y: e.y + 4 });
			text.textContent = e.name;
			svg.append(text);
		}
	}

	const hover = svgEl('g', { visibility: 'hidden' });
	const crosshair = svgEl('line', { class: 'crosshair', y1: margin.top, y2: margin.top + plotH });
	const dots = series.map((s) => svgEl('circle', { class: 'dot', r: 4, fill: s.color }));
	hover.append(crosshair, ...dots);
	svg.append(hover);
	const hit = svgEl('rect', { x: margin.left - step / 2, y: margin.top, width: plotW + step, height: plotH, fill: 'transparent' });
	svg.append(hit);
	container.append(svg);

	let current = -1;
	const show = (i, anchor) => {
		current = Math.max(0, Math.min(dates.length - 1, i));
		const row = byDate.get(dates[current]);
		hover.setAttribute('visibility', 'visible');
		crosshair.setAttribute('x1', x(current));
		crosshair.setAttribute('x2', x(current));
		for (const [k, s] of series.entries()) {
			dots[k].setAttribute('visibility', row ? 'visible' : 'hidden');
			if (row) {
				dots[k].setAttribute('cx', x(current));
				dots[k].setAttribute('cy', y(s.value(row)));
			}
		}
		const tip = $('tooltip');
		const head = el('div', 'tooltip-date', longDayFormat.format(asDate(dates[current])) + (row?.approximate ? ' · anslag' : ''));
		const lines = row
			? series.map((s) => {
					const line = el('div', 'tooltip-row');
					const key = el('span', 'key-line');
					key.style.background = s.color;
					line.append(key, el('strong', '', numberFormat.format(s.value(row))), el('span', '', s.name));
					return line;
				})
			: [el('div', 'tooltip-row', 'Ingen tall for denne dagen')];
		tip.replaceChildren(head, ...lines);
		tip.hidden = false;
		const box = svg.getBoundingClientRect();
		const px = box.left + (x(current) / width) * box.width;
		const py = anchor ?? box.top + (margin.top / height) * box.height;
		const tipW = tip.offsetWidth;
		tip.style.left = `${px + 14 + tipW > window.innerWidth ? px - 14 - tipW : px + 14}px`;
		tip.style.top = `${Math.max(8, py)}px`;
	};
	const hide = () => {
		hover.setAttribute('visibility', 'hidden');
		$('tooltip').hidden = true;
	};
	hit.addEventListener('pointermove', (event) => {
		const box = svg.getBoundingClientRect();
		const sx = ((event.clientX - box.left) / box.width) * width;
		show(Math.round((sx - margin.left) / (dates.length > 1 ? step : 1)), event.clientY - 20);
	});
	hit.addEventListener('pointerleave', hide);
	container.tabIndex = 0;
	container.onkeydown = (event) => {
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			event.preventDefault();
			show(current < 0 ? dates.length - 1 : current + (event.key === 'ArrowRight' ? 1 : -1));
		} else if (event.key === 'Escape') hide();
	};
	container.onblur = hide;
}

function niceTicks(max) {
	const rough = max / 4;
	const magnitude = 10 ** Math.floor(Math.log10(rough));
	const stepSize = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough);
	const top = Math.ceil(max / stepSize) * stepSize;
	const ticks = [];
	for (let t = 0; t <= top + stepSize / 2; t += stepSize) ticks.push(t);
	return { ticks, top };
}

// ---------- sections ----------

const lineSeries = () => [
	{ name: 'Sidevisninger', color: 'var(--series-1)', value: views },
	{ name: 'Besøk', color: 'var(--series-2)', value: visits },
];

function renderDaily(rows) {
	lastDaily = rows;
	lineChart($('daily-chart'), {
		from: state.from,
		to: state.to,
		rows,
		series: lineSeries(),
		label: `Sidevisninger og besøk per dag fra ${fullDayFormat.format(asDate(state.from))} til ${fullDayFormat.format(asDate(state.to))}. Tallene står i tabellen under.`,
	});
	$('approx-note').hidden = !rows.some((r) => r.approximate);
	dailyTable($('daily-table'), rows);
}

function dailyTable(table, rows) {
	table.replaceChildren(
		headRow(['Dato', 'Sidevisninger', 'Besøk'], [false, true, true]),
		...[...rows].reverse().map((r) =>
			bodyRow([
				[longDayFormat.format(asDate(r.date)) + (r.approximate ? ' (anslag)' : ''), ''],
				[numberFormat.format(views(r)), 'num'],
				[numberFormat.format(visits(r)), 'num'],
			]),
		),
	);
}

function renderPages({ rows, total }) {
	const all = lastDaily.reduce((t, r) => t + views(r), 0);
	$('pages-summary').textContent =
		total === 0
			? state.search
				? 'Ingen adresser inneholder det du søkte etter.'
				: 'Ingen sider har tall i denne perioden.'
			: `Viser ${numberFormat.format(rows.length)} av ${numberFormat.format(total)} sider${state.search ? ' som passer søket' : ''}, de mest besøkte først.`;
	const table = $('pages-table');
	table.replaceChildren(
		headRow(['', 'Side', 'Sidevisninger', 'Besøk', 'Andel'], [false, false, true, true, true]),
		...rows.map((r, i) => {
			const tr = document.createElement('tr');
			const pathCell = el('td', 'path');
			const button = el('button', 'link-button');
			button.append(breakablePath(r.path));
			button.type = 'button';
			button.title = 'Vis utviklingen for denne siden';
			button.addEventListener('click', () => openPage(r.path));
			pathCell.append(button);
			tr.append(
				el('td', 'rank num', String(i + 1)),
				pathCell,
				labelled(el('td', 'num', numberFormat.format(views(r))), 'Sidevisninger'),
				labelled(el('td', 'num', numberFormat.format(visits(r))), 'Besøk'),
				labelled(el('td', 'num', all ? percentFormat.format(views(r) / all) : ''), 'Andel'),
			);
			return tr;
		}),
	);
	$('pages-more').hidden = rows.length >= total || state.limit >= 1000;
}

function renderExplorer(data) {
	lastExplorer = data;
	const { view, daily, list, hasParts } = data;
	const { page, lang } = view;
	const current = page ?? view.section;
	const root = ROOTS[lang];

	// The trail names what the chart below shows; every step above it opens that section.
	const parts = current.slice(root.length).split('/').filter(Boolean);
	const unlinked = unlinkedAt(lang, current);
	const steps = [
		{ name: `info.altinn.no${LANGUAGE_NAMES[lang]}`, section: root },
		...parts.map((p, i) => ({ name: i === 0 && unlinked ? unlinked.short : p, section: `${root}${parts.slice(0, i + 1).join('/')}/` })),
	];
	if (page === root) steps.push({ name: 'Forsiden' });
	$('explorer-crumbs').replaceChildren(
		...steps.map((step, i) => {
			const item = el('li');
			if (i < steps.length - 1) {
				const button = el('button', 'link-button', step.name);
				button.type = 'button';
				button.addEventListener('click', () => openSection(step.section));
				item.append(button);
			} else {
				const name = el('span', 'crumb-current', step.name);
				name.setAttribute('aria-current', 'location');
				item.append(name);
				if (page) item.append(el('span', 'crumb-kind', 'side'));
			}
			return item;
		}),
	);

	const chart = $('explorer-chart');
	chart.hidden = !daily;
	$('explorer-details').hidden = !daily;
	if (daily) {
		lineChart(chart, {
			from: view.from,
			to: view.to,
			rows: daily,
			series: lineSeries(),
			label: `Sidevisninger og besøk per dag for ${page ? `siden ${page}` : `alle sidene i ${current}`}. Tallene står i tabellen under.`,
		});
		dailyTable($('explorer-daily-table'), daily);
	}
	$('explorer-parts').hidden = !hasParts;
	$('explorer-language').hidden = !unlinked;
	if (unlinked) {
		$('explorer-language').textContent = unlinked.all;
		$('explorer-language').onclick = () => setLanguage(unlinked.lang);
	}
	$('explorer-parts').textContent = page === root ? '▸ Vis hele nettstedet' : '▸ Vis delene av seksjonen';

	const sum = (rows, f) => rows.reduce((t, r) => t + f(r), 0);
	if (page) {
		$('explorer-summary').textContent = `${page === root ? 'Forsiden' : page} har ${numberFormat.format(sum(daily, views))} sidevisninger og ${numberFormat.format(sum(daily, visits))} besøk i perioden.`;
	} else {
		const pageCount = sum(list, (r) => r.pages);
		$('explorer-summary').textContent =
			list.length === 0
				? 'Ingen sider i denne seksjonen har tall i perioden.'
				: `${current === root ? `Hele nettstedet${LANGUAGE_NAMES[lang]}` : unlinked && current === unlinked.path ? unlinked.name : current} har ${numberFormat.format(sum(list, views))} sidevisninger og ${numberFormat.format(sum(list, visits))} besøk, fordelt på ${numberFormat.format(pageCount)} ${pageCount === 1 ? 'side' : 'sider'}.`;
	}

	const table = $('sections-table');
	const more = $('sections-more');
	table.hidden = !list;
	more.hidden = true;
	if (!list) return;
	const total = sum(list, views);
	const unlinkedRows = lang === 'alle' && current === root ? UNLINKED.flatMap((u) => list.filter((r) => r.path === u.path).map((r) => ({ ...r, unlinked: u }))) : [];
	const ordinary = list.filter((r) => !unlinkedRows.some((u) => u.path === r.path));
	const shown = [...(state.allSections ? ordinary : ordinary.slice(0, SECTION_LIMIT)), ...unlinkedRows];
	table.replaceChildren(
		headRow(['Seksjon eller side', 'Sidevisninger', 'Besøk', 'Andel', 'Sider'], [false, true, true, true, true]),
		...shown.map((r) => {
			const tr = document.createElement('tr');
			const nameCell = el('td', 'path');
			const button = el('button', 'link-button');
			button.type = 'button';
			if (r.unlinked) {
				tr.className = 'unlinked';
				button.append(r.unlinked.name);
				button.title = 'Vis adressene som ikke er koblet til en bokmålsside';
				button.addEventListener('click', () => openSection(r.unlinked.path));
			} else if (r.section) {
				const chevron = el('span', 'chevron', '›');
				chevron.setAttribute('aria-hidden', 'true');
				button.append(breakablePath(r.path.slice(current.length)), chevron);
				button.title = `Vis delene av ${r.path}`;
				button.addEventListener('click', () => openSection(r.path));
			} else {
				button.append(r.path === current ? (current === root ? 'Forsiden' : 'Seksjonens egen side') : breakablePath(r.path.slice(current.length) || r.path));
				button.title = `Vis utviklingen for ${r.path}`;
				button.addEventListener('click', () => openPage(r.path));
			}
			nameCell.append(button);
			tr.append(
				nameCell,
				labelled(el('td', 'num', numberFormat.format(views(r))), 'Sidevisninger'),
				labelled(el('td', 'num', numberFormat.format(visits(r))), 'Besøk'),
				labelled(el('td', 'num', total ? percentFormat.format(views(r) / total) : ''), 'Andel'),
				labelled(el('td', 'num', numberFormat.format(r.pages)), 'Sider'),
			);
			return tr;
		}),
	);
	more.hidden = state.allSections || ordinary.length <= SECTION_LIMIT;
	more.textContent = `Vis alle ${numberFormat.format(ordinary.length)}`;
}

function setLanguage(lang) {
	state.lang = lang;
	document.querySelector(`input[name="lang"][value="${lang}"]`).checked = true;
	state.section = ROOTS[lang];
	state.page = null;
	state.limit = PAGE_LIMIT;
	loadAll();
}

// Links from one page on the site to another are not a way in, so they are counted apart from the rest.
function renderReferrers(allRows) {
	$('referrers-language').hidden = state.lang === 'alle';
	const value = (r) => (state.bots ? r.views : r.human_views);
	const rows = allRows.filter((r) => r.category !== 'internal');
	const internal = allRows.filter((r) => r.category === 'internal').reduce((t, r) => t + value(r), 0);
	const total = rows.reduce((t, r) => t + value(r), 0);
	$('referrers-internal').hidden = internal === 0;
	const share = percentFormat.format(internal / (total + internal || 1));
	$('referrers-internal').textContent =
		`I tillegg kom ${numberFormat.format(internal)} sidevisninger (${share} av alle) fra lenker på info.altinn.no selv. De er ikke med under.`;
	const byCategory = CATEGORIES.map((c) => ({ ...c, value: rows.filter((r) => r.category === c.key).reduce((t, r) => t + value(r), 0) }));

	const container = $('referrer-bar');
	container.replaceChildren();
	if (total > 0) {
		const bar = el('div', 'segbar');
		bar.setAttribute('role', 'img');
		bar.setAttribute(
			'aria-label',
			`Fordeling av sidevisninger utenfra etter hvor de kom fra: ${byCategory.map((c) => `${c.name} ${percentFormat.format(c.value / total)}`).join(', ')}`,
		);
		container.append(bar);
		const barWidth = container.clientWidth || 600;
		for (const c of byCategory) {
			if (c.value === 0) continue;
			const share = c.value / total;
			const block = el('div', c.darkText ? 'dark-text' : '');
			block.style.flex = `${share} 1 0`;
			block.style.background = c.color;
			block.title = `${c.name}: ${numberFormat.format(c.value)} (${percentFormat.format(share)})`;
			const text = percentFormat.format(share);
			// A block too narrow for its label shows none; the legend and the table carry the number.
			if (share * barWidth > text.length * 8 + 14) block.textContent = text;
			bar.append(block);
		}
		const legend = el('ul', 'legend');
		for (const c of byCategory) {
			const item = el('li');
			const key = el('span', 'key-box');
			key.style.background = c.color;
			item.append(key, document.createTextNode(`${c.name}: ${numberFormat.format(c.value)}`));
			legend.append(item);
		}
		container.append(legend);
	}

	const names = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.name]));
	const top = [...rows].sort((a, b) => value(b) - value(a)).filter((r) => value(r) > 0).slice(0, 50);
	$('referrers-table').replaceChildren(
		headRow(['Nettsted', 'Kategori', 'Sidevisninger', 'Andel'], [false, false, true, true]),
		...top.map((r) =>
			bodyRow([
				[r.host || '(ingen lenke)', 'path'],
				[names[r.category], '', 'Kategori'],
				[numberFormat.format(value(r)), 'num', 'Sidevisninger'],
				[total ? percentFormat.format(value(r) / total) : '', 'num', 'Andel'],
			]),
		),
	);
}

// ---------- DOM helpers ----------

function el(tag, className = '', text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}
function svgEl(tag, attributes = {}) {
	const node = document.createElementNS(SVG_NS, tag);
	for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
	return node;
}
function headRow(headers, numeric) {
	const thead = document.createElement('thead');
	const tr = document.createElement('tr');
	for (const [i, h] of headers.entries()) {
		const th = el('th', numeric[i] ? 'num' : '', h);
		th.scope = 'col';
		tr.append(th);
	}
	thead.append(tr);
	return thead;
}
function bodyRow(cells) {
	const tr = document.createElement('tr');
	for (const [text, className, label] of cells) tr.append(labelled(el('td', className, text), label));
	return tr;
}
// Shown before the value when a narrow screen lays the table out as a list.
function labelled(cell, label) {
	if (label) cell.dataset.label = label;
	return cell;
}
// Lets a long address wrap after a slash rather than in the middle of a word.
function breakablePath(path) {
	const fragment = document.createDocumentFragment();
	for (const [i, part] of path.split('/').entries()) {
		if (i > 0) fragment.append('/', document.createElement('wbr'));
		fragment.append(part);
	}
	return fragment;
}

// ---------- start ----------

async function start() {
	readUrl();
	try {
		state.coverage = await getJson('/api/coverage', {});
	} catch (error) {
		setError(`Kunne ikke hente tallene. ${error.message}`);
		return;
	}
	const { first, last, days } = state.coverage;
	if (!days) {
		$('coverage').textContent = 'Det er ikke samlet inn noen tall ennå.';
		return;
	}
	$('coverage').textContent = `Tall for ${numberFormat.format(days)} dager, fra ${fullDayFormat.format(asDate(first))} til ${fullDayFormat.format(asDate(last))}. Oppdateres hver natt.`;
	for (const input of [$('from'), $('to')]) {
		input.min = first;
		input.max = last;
	}
	state.bots = $('bots').checked;
	applyPreset();

	$('preset').addEventListener('change', () => {
		applyPreset();
		state.limit = PAGE_LIMIT;
		loadAll();
	});
	for (const input of [$('from'), $('to')]) {
		input.addEventListener('change', () => {
			applyPreset();
			state.limit = PAGE_LIMIT;
			loadAll();
		});
	}
	for (const radio of document.querySelectorAll('input[name="lang"]')) {
		radio.addEventListener('change', () => setLanguage(radio.value));
	}
	$('bots').addEventListener('change', () => {
		state.bots = $('bots').checked;
		state.limit = PAGE_LIMIT;
		loadAll();
	});
	let searchTimer;
	$('search').addEventListener('input', () => {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => {
			state.search = $('search').value.trim();
			state.limit = PAGE_LIMIT;
			loadPages('Kunne ikke søke.');
		}, 250);
	});
	$('pages-more').addEventListener('click', () => {
		state.limit = 1000;
		loadPages('Kunne ikke hente flere sider.');
	});
	$('sections-more').addEventListener('click', () => {
		state.allSections = true;
		if (lastExplorer) renderExplorer(lastExplorer);
	});
	$('explorer-parts').addEventListener('click', () => openSection(state.page));
	$('filters').addEventListener('submit', (event) => event.preventDefault());
	let resizeTimer;
	window.addEventListener('resize', () => {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(() => {
			renderDaily(lastDaily);
			if (lastExplorer) renderExplorer(lastExplorer);
		}, 150);
	});
	await loadAll();
}

start();
