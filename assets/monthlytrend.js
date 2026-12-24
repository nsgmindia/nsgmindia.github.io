$("#url").html(window.location.href);
$("#share").click(function(){ $("#page-url").val(window.location.href); $("#popup").show(); });
$(document).keydown(function(e) { if (e.key === "Escape") { $("#popup").hide(); } });
$("#popup").click(function(e) { if (e.target === this) { $(this).hide(); } });
$("#copy").click(function(){
	var urlText = $("#page-url").val();
	navigator.clipboard.writeText(urlText).then(function() { $("#copy img").attr('src', 'assets/tick.png'); setTimeout(function(){ $("#copy img").attr('src', 'assets/copy.png'); }, 2000);	});
});
function sheetsValuesToCSV(values) {
	if (!Array.isArray(values)) throw new Error('Google Sheets response has no values array.');
	var quote = value => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
	return values.map(row => (Array.isArray(row) ? row : []).map(quote).join(',')).join('\r\n');
}
var fmt = n => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n || 0);
var compact = n => Math.abs(n) >= 1e7 ? (n / 1e7).toFixed(1) + ' Cr' : Math.abs(n) >= 1e5 ? (n / 1e5).toFixed(1) + ' L' : fmt(n);
var palette = { 'Consumer': '#087E8B', 'DT': '#805AD5', 'Feeder': '#CF5360', 'RDSS': '#8873A7', 'Non-RDSS': '#D58B37', 'ranking': '#075E62' };
var types = ['Consumer', 'DT', 'Feeder'];
let data = [], months = [], charts = {}, sortKey = 'state', ascending = true;
var parseCSV = (text) => {
	var rows = [[]];
	for (var [, q, v, sep] of text.matchAll(/(?:"((?:""|[^"])*)"|([^",\r\n]*))(,|\r?\n|\r|$)/g)) {
		if (!q && !v && !sep) break;
		rows.at(-1).push(q ? q.replace(/""/g, '"') : v);
		if (sep && sep !== ',') rows.push([]);
	}
	return rows.at(-1).length ? rows : rows.slice(0, -1);
};
function normalizeMonth(v) {
	var m = /^([A-Za-z]{3})[-\s](\d{2,4})$/.exec((v || '').trim());
	if (!m) return null;
	var ix = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].toLowerCase());
	if (ix < 0) return null;
	var year = Number(m[2]) + (m[2].length === 2 ? 2000 : 0);
	return year + '-' + String(ix + 1).padStart(2, '0');
}
function num(v) {
	var n = Number(String(v ?? '').replaceAll(',', '').trim());
	return Number.isFinite(n) ? n : 0;
}
function parseSource(text) {
	let pos = null, bad = 0;
	var records = [], monthSet = new Set();
	var cols = ['stateut', 'discom', 'scheme', 'type', 'sanctioned', 'awarded', 'uptomar24'];
	for (var row of parseCSV(text)) {
		var cells = row.map(x => x.trim());
		if (!cells.some(Boolean)) continue;
		var h = cells.map(x => x.toLowerCase().replace(/[^a-z0-9]/g, ''));
		if (['stateut', 'discom', 'type', 'sanctioned', 'awarded'].every(k => h.includes(k))) {
			pos = Object.fromEntries(cols.map(k => [k, h.indexOf(k)]));
			pos.uptomar24 = h.findIndex(k => /^uptomar(?:20)?24$/.test(k));
			if (pos.uptomar24 < 0) throw Error('Historical baseline column (Upto Mar 2024) is missing.');
			pos.dates = cells.map((x, i) => [normalizeMonth(x), i]).filter(([k]) => k);
			continue;
		}
		if (!pos) continue;
		var get = k => cells[pos[k]] || '';
		var [state, discom, scheme, type] = ['stateut', 'discom', 'scheme', 'type'].map(get);
		if (!types.includes(type)) { if (/^\d+$/.test(cells[0])) bad++; continue; }
		if (!state || !discom || !['RDSS', 'Non-RDSS'].includes(scheme)) { bad++; continue; }
		records.push({
			state,
			discom: discom.replace(/[\u200B-\u200D\uFEFF]/g, ''),
			scheme,
			type,
			sanctioned: num(get('sanctioned')),
			awarded: num(get('awarded')),
			baseline: num(get('uptomar24')),
			monthly: Object.fromEntries(pos.dates.map(([k, i]) => (monthSet.add(k), [k, num(cells[i])])))
		});
	}
	var keys = [...monthSet].sort();
	if (!records.length) throw Error("No valid Consumer, DT or Feeder records found.");
	if (bad) throw Error(bad + " malformed data rows detected. Data loading error.");
	if (!keys.length) throw Error("No month columns detected.");
	return { records, keys };
}
function setSource(text) {
	var parsed = parseSource(text);
	data = parsed.records;
	months = parsed.keys;
	var from = $('#from'), to = $('#to');
	from.attr({ min: months[0], max: months.at(-1) }).val(months[0]);
	to.attr({ min: months[0], max: months.at(-1) }).val(months.at(-1));
	$('#quick').val('all');
	fillOptions();
	update();
}
function fillSelect(id, values, all) {
	var el = $('#' + id), prior = el.val();
	el.empty().append($('<option>').val('').text(all));
	[...new Set(values)].sort((a, b) => a.localeCompare(b)).forEach(x => el.append($('<option>').val(x).text(x)));
	if (prior && el.find('option').filter((i, o) => o.value === prior).length) el.val(prior);
}
function fillOptions() {
	var chosen = Object.fromEntries(['scheme','state','discom','type'].map(k => [k, $('#' + k).val() || '']));
	var dimensions = {state:'state', discom:'discom', type:'type'};
	var labels = {scheme:'All Schemes', state:'All States', discom:'All DISCOMs', type:'All Meter Types'};
	for (var id of Object.keys(dimensions)) {
		var eligible = data.filter(r => Object.keys(dimensions).every(k => k === id || !chosen[k] || r[k] === chosen[k]));
		fillSelect(id, eligible.map(r => r[id]), labels[id]);
		if (!eligible.some(r => r[id] === chosen[id])) $('#' + id).val('');
	}
}
function filtered() {
	return data.filter(r => ['scheme','state','discom','type'].every(k => !$('#' + k).val() || r[k] === $('#' + k).val()));
}
function sum(a, fn) { return a.reduce((n, r) => n + fn(r), 0) }
function periodInstalled(r, start, end) { return months.slice(start, end + 1).reduce((n, k) => n + (r.monthly[k] || 0), 0) }
function asof(r, end) { return r.baseline + months.slice(0, end + 1).reduce((n, k) => n + (r.monthly[k] || 0), 0) }
Chart.defaults.font.family = "'Montserrat', Arial, sans-serif";
Chart.defaults.color = "#000";
function chart(id, type, labels, sets, stacked = false, horizontal = false) {
	if (charts[id]) charts[id].destroy();
	var shadow = {
		id: 'barShadow',
		afterDatasetsDraw(c) {
			if (c.config.type !== 'bar') return;
			var active = c.getActiveElements();
			if (!active.length) return;
			var ctx = c.ctx;
			ctx.save();
			ctx.shadowColor = 'rgba(22,50,67,.25)';
			ctx.shadowBlur = 12;
			ctx.shadowOffsetY = 4;
			active.forEach(a => a.element.draw(ctx));
			ctx.restore()
		}
	};
	charts[id] = new Chart(document.getElementById(id), {
		type,
		data: {
			labels,
			datasets: sets.map((s, i) => ({
				...s,
				borderWidth: type === 'bar' ? 0 : 2,
				hoverBorderWidth: 0,
				pointRadius: type === 'line' ? 1 : 0,
				tension: .25,
				fill: false,
				borderRadius: 0,
				borderSkipped: false,
				barPercentage: .85,
				categoryPercentage: .8,
				maxBarThickness: horizontal ? 26 : 42
			}))
		},
		plugins: [shadow],
		options: {
			responsive: true,
			maintainAspectRatio: false,
			indexAxis: horizontal ? 'y' : 'x',
			animation: { duration: 1000, easing: 'easeOutQuart', delay: (context) => { let d = 0; if (context.type === 'data' && context.mode === 'default') { d = context.dataIndex*50 + context.datasetIndex*20; } return d; } },
			interaction: { mode: stacked ? 'index' : 'nearest', intersect: false },
			hover: { mode: stacked ? 'index' : 'nearest', intersect: false },
			onHover: (e, els, c) => c.canvas.style.cursor = els.length ? 'pointer' : 'default',
			plugins: {
				legend: { display: sets.length > 1, position: 'bottom' },
				tooltip: {
					callbacks: {
						label: c => c.dataset.label + ': ' + fmt(horizontal ? c.parsed.x : c.parsed.y),
						afterBody: items => stacked ? 'Total: ' + fmt(items.reduce((n, x) => n + (Number(x.parsed.y) || 0), 0)) : ''
					}
				}
			},
			scales: {
				x: { stacked, grid: { display: horizontal }, ticks: horizontal ? { callback: compact } : (stacked ? { autoSkip: false, minRotation: 65, maxRotation: 65, font: { size: 10 } } : { maxTicksLimit: 9, maxRotation: 45 }) },
				y: { stacked, grid: { display: !horizontal }, ticks: horizontal ? { autoSkip: false, font: { size: 11 } } : { callback: compact } }
			}
		}
	});
}
function animateKpi(selector, target) {
	const $el = $(selector);
	$el.stop(true, true);
	const previous = $el.data('counterValue');
	const from = Number.isFinite(previous) ? previous : 0;
	const to = Number(target) || 0;
	$el.data('counterValue', to);
	$({ value: from }).animate({ value: to }, {
		duration: 2000,
		easing: 'swing',
		step: function(now) { $el.text(fmt(Math.round(now))); },
		complete: function() { $el.text(fmt(to)); }
	});
}
function update() {
	if (!data.length) return;
	let a = months.indexOf($('#from').val()), b = months.indexOf($('#to').val());
	if (a < 0 || b < 0) { $('#kSanctioned,#kAwarded,#kInstalled,#kRate').text('-'); $('#tbody,#totals').empty(); Object.values(charts).forEach(c => c.destroy()); charts = {}; window.tableRows = []; return; }
	if (a > b) { b = a; $('#to').val(months[b]) }
	var includeBaseline = $('#quick').val() === 'all' && a === 0 && b === months.length - 1;
	var selectedInstalled = r => periodInstalled(r, a, b) + (includeBaseline ? r.baseline : 0);
	var rows = filtered(), awarded = sum(rows, r => r.awarded), installed = sum(rows, selectedInstalled);
	animateKpi('#kSanctioned', sum(rows, r => r.sanctioned));
	animateKpi('#kAwarded', awarded);
	animateKpi('#kInstalled', installed);
	$('#kRate').text(awarded ? (installed / awarded * 100).toFixed(1) + '%' : 'N/A');
	var keys = months.slice(a, b + 1), monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], labels = keys.map(k => { var parts = k.split('-'); return monthNames[Number(parts[1]) - 1] + ' ' + parts[0]; });
	chart('monthly', 'bar', labels, types.map(t => ({ label: t, data: keys.map(k => sum(rows.filter(r => r.type === t), r => r.monthly[k] || 0)), backgroundColor: palette[t] })), true);
	chart('cumulative', 'line', labels, [{
		label: 'Installed',
		data: keys.map(k => sum(rows, r => includeBaseline ? asof(r, months.indexOf(k)) : periodInstalled(r, a, months.indexOf(k)))),
		borderColor: palette.Consumer,
		backgroundColor: palette.Consumer
	}]);
	chart('schemeChart', 'bar', labels, ['RDSS', 'Non-RDSS'].map(t => ({
		label: t,
		data: keys.map(k => sum(rows.filter(r => r.scheme === t), r => r.monthly[k] || 0)),
		backgroundColor: palette[t]
	})), true);
	var rank = {};
	rows.forEach(r => rank[r.state] = (rank[r.state] || 0) + selectedInstalled(r));
	var top = Object.entries(rank).sort((x, y) => y[1] - x[1]).slice(0, 10);
	chart('ranking', 'bar', top.map(x => x[0]), [{
		label: 'Installed',
		data: top.map(x => x[1]),
		backgroundColor: palette.ranking
	}], false, true);
	var grouped = new Map();
	rows.forEach(r => {
		var key = r.state + '\u0001' + r.scheme;
		if (!grouped.has(key)) grouped.set(key, { state: r.state, scheme: r.scheme, sanctioned: 0, awarded: 0, Consumer: 0, DT: 0, Feeder: 0, installed: 0 });
		var v = grouped.get(key);
		v.sanctioned += r.sanctioned;
		v.awarded += r.awarded;
		v[r.type] += selectedInstalled(r);
		v.installed += selectedInstalled(r)
	});
	window.tableRows = [...grouped.values()].map(r => ({ ...r, rate: r.awarded ? r.installed / r.awarded : -1 }));
	renderTable();
}
function renderTable() {
	var cols = ['state', 'scheme', 'sanctioned', 'awarded', 'Consumer', 'DT', 'Feeder', 'installed', 'rate'];
	var body = $('#tbody').empty();
	[...window.tableRows].sort((a, b) => {
		var x = a[sortKey], y = b[sortKey];
		var n = typeof x === 'number' ? (x - y) : String(x).localeCompare(String(y));
		return ascending ? n : -n;
	}).forEach(r => {
		var tr = $('<tr>');
		cols.forEach(k => tr.append($('<td>').text(k === 'rate' ? (r.rate < 0 ? 'N/A' : (r.rate * 100).toFixed(1) + '%') : typeof r[k] === 'number' ? fmt(r[k]) : r[k])));
		body.append(tr);
	});
	var total = {};
	cols.slice(2, -1).forEach(k => total[k] = sum(window.tableRows, r => r[k]));
	var rate = total.awarded ? (total.installed / total.awarded * 100).toFixed(1) + '%' : 'N/A';
	var foot = $('#totals').empty(),
		tr = $('<tr>');
	['Total', '', ...cols.slice(2, -1).map(k => fmt(total[k])), rate].forEach((v, i) => tr.append($('<td>').text(v)));
	foot.append(tr);
}
function applyQuick() {
	if (!months.length) return;
	var q = $('#quick').val();
	if (q === 'custom') return;
	var last = months[months.length - 1];
	let from = months[0], to = last;
	if (['3','6','9','12'].includes(q)) {
		from = months[Math.max(0, months.length - Number(q))];
	} else if (q === 'fy' || q === 'fy2024' || q === 'fy2025') {
		var y = Number(last.slice(0,4));
		var m = Number(last.slice(5,7));
		var startYear = q === 'fy' ? (m >= 4 ? y : y - 1) : Number(q.slice(2));
		from = startYear + '-04';
		to = (startYear + 1) + '-03';
		if (from < months[0]) from = months[0];
		if (to > last) to = last;
	}
	if (from > to) {
		$('#from,#to').val('');
	} else {
		$('#from').val(from);
		$('#to').val(to);
	}
	update();
}
function clearDashboard(message) {
	data = [];
	months = [];
	window.tableRows = [];
	Object.values(charts).forEach(c => c.destroy());
	charts = {};
	$('#tbody,#totals').empty();
	$('#kSanctioned,#kAwarded,#kInstalled').stop(true, true).removeData('counterValue');
	$('#kSanctioned,#kAwarded,#kInstalled,#kRate').text('-');
	// Scheme options are fixed in HTML; never remove them.
	$('#scheme').val('');
	$('#state,#discom,#type').empty();
	$('#from,#to').val('').removeAttr('min max');
	$('#quick').val('all');
	$('#sourceError').text(message || '');
}
function refresh() {
	clearDashboard('Loading data...');
	$.ajax({
		url: atob("aHR0cHM6Ly9zaGVldHMuZ29vZ2xlYXBpcy5jb20vdjQvc3ByZWFkc2hlZXRzLzFkSTV6ZWlXX1czdzhPNm5iMTNBanJDUjUxZnBucnVqbVJKeWpxWTh6Qlg4L3ZhbHVlcy9Nb250aGx5"),
		method: 'GET',
		data: { alt: 'json', majorDimension: 'ROWS', key: atob("QUl6YVN5Qm9fbnpLeEZ3Y2Fta1BuTU1rTlB4OFpKclJqODUyVTZZ") },
		dataType: 'json',
		cache: false,
		timeout: 20000
	})
	.done(response => {
		try {
			setSource(sheetsValuesToCSV(response.values));
			$('#sourceError').text('');
		} catch (e) {
			clearDashboard('Unable to display data: ' + e.message);
		}
	})
	.fail((xhr, status) => {
		clearDashboard('Unable to load Google Sheets API (' + status + ', HTTP ' + xhr.status + '). No data displayed.');
	});
}

$(function() {
	$('th[data-k]').on('click', function() {
		var key = $(this).data('k');
		ascending = key === sortKey ? !ascending : ['state', 'scheme'].includes(key);
		sortKey = key;
		renderTable()
	});
	$('#scheme,#state,#discom,#type').on('change', () => { fillOptions(); update(); });
	$('#from,#to').on('change', () => { $('#quick').val('custom'); update(); });
	$('#quick').on('change', applyQuick);
	refresh();
});
$(document).ready(function() {
	$(window).scroll(function() { if($(window).scrollTop()>100) {$('#backToTop').fadeIn(300)} else {$('#backToTop').fadeOut(300)} });
	$('#backToTop').click(function() {window.scrollTo({ top: 0, behavior: 'smooth' });});
});
if ('scrollRestoration' in history) { history.scrollRestoration = 'manual'; }
$(document).ready(function () { $(window).scrollTop(0); });
$(window).on('load', function () { $(window).scrollTop(0); });
