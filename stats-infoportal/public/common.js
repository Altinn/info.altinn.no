// What the pages of the statistics share: number and date formats, the period and bots filters, tables and the menu.

export const numberFormat = new Intl.NumberFormat('nb-NO');
export const compactFormat = new Intl.NumberFormat('nb-NO', { notation: 'compact', maximumFractionDigits: 1 });
export const percentFormat = new Intl.NumberFormat('nb-NO', { style: 'percent', maximumFractionDigits: 1 });
export const dayFormat = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const longDayFormat = new Intl.DateTimeFormat('nb-NO', {
	weekday: 'short',
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	timeZone: 'UTC',
});
export const fullDayFormat = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const $ = (id) => document.getElementById(id);

// ---------- dates ----------

export function addDays(date, days) {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}
export function daysBetween(from, to) {
	return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}
export function datesIn(from, to) {
	const dates = [];
	for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
	return dates;
}
export const asDate = (date) => new Date(`${date}T00:00:00Z`);

// ---------- data ----------

export async function getJson(path, params) {
	const response = await fetch(`${path}?${new URLSearchParams(params)}`);
	if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
	return response.json();
}

export function setError(message) {
	$('error').textContent = message;
	$('error').hidden = !message;
}

// ---------- period and bots ----------

// `state` holds coverage, from, to and bots for the page that uses these.
function applyPreset(state) {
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

export function readPeriod(params) {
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
}

export function writePeriod(params, state) {
	if ($('preset').value === 'custom') {
		params.set('from', state.from);
		params.set('to', state.to);
	} else if ($('preset').value !== '30') params.set('periode', $('preset').value);
	if (state.bots) params.set('roboter', 'ja');
}

export function replaceUrl(params) {
	const query = params.toString();
	history.replaceState(null, '', query ? `?${query}` : location.pathname);
	updateMenu();
}

// Reads which days there are numbers for and sets up the period and bots filters, which call onChange. Answers false
// when there are no numbers to show.
export async function startPeriod(state, onChange) {
	try {
		state.coverage = await getJson('/api/coverage', {});
	} catch (error) {
		setError(`Kunne ikke hente tallene. ${error.message}`);
		return false;
	}
	const { first, last, days } = state.coverage;
	if (!days) {
		$('coverage').textContent = 'Det er ikke samlet inn noen tall ennå.';
		return false;
	}
	$('coverage').textContent =
		`Tall for ${numberFormat.format(days)} dager, fra ${fullDayFormat.format(asDate(first))} til ${fullDayFormat.format(asDate(last))}. Oppdateres hver natt.`;
	for (const input of [$('from'), $('to')]) {
		input.min = first;
		input.max = last;
	}
	state.bots = $('bots').checked;
	applyPreset(state);
	const changed = () => {
		applyPreset(state);
		onChange();
	};
	for (const input of [$('preset'), $('from'), $('to')]) input.addEventListener('change', changed);
	$('bots').addEventListener('change', () => {
		state.bots = $('bots').checked;
		onChange();
	});
	$('filters').addEventListener('submit', (event) => event.preventDefault());
	return true;
}

// ---------- menu ----------

// The menu takes the period and the bots choice along to the other pages; what only one page has stays behind.
function updateMenu() {
	const current = new URLSearchParams(location.search);
	const shared = new URLSearchParams();
	for (const name of ['periode', 'from', 'to', 'roboter']) {
		const value = current.get(name);
		if (value) shared.set(name, value);
	}
	const query = shared.toString();
	for (const link of document.querySelectorAll('.menu a')) {
		link.href = `${link.pathname}${query ? `?${query}` : ''}`;
	}
}
updateMenu();

// ---------- DOM ----------

export function el(tag, className = '', text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}
export function headRow(headers, numeric) {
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
export function bodyRow(cells) {
	const tr = document.createElement('tr');
	for (const [text, className, label] of cells) tr.append(labelled(el('td', className, text), label));
	return tr;
}
// Shown before the value when a narrow screen lays the table out as a list.
export function labelled(cell, label) {
	if (label) cell.dataset.label = label;
	return cell;
}
// Lets a long address wrap after a slash rather than in the middle of a word.
export function breakablePath(path) {
	const fragment = document.createDocumentFragment();
	for (const [i, part] of path.split('/').entries()) {
		if (i > 0) fragment.append('/', document.createElement('wbr'));
		fragment.append(part);
	}
	return fragment;
}
