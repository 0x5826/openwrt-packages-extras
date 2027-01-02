'use strict';
'require view';
'require rpc';
'require poll';
'require ui';

const callGetStatus = rpc.declare({
	object: 'luci.tailscale',
	method: 'get_status',
	expect: { }
});

function formatBytes(bytes) {
	const num = Number(bytes) || 0;
	if (num <= 0) return '-';
	const k = 1000;
	const units = [ 'B', 'KB', 'MB', 'GB', 'TB' ];
	const i = Math.min(units.length - 1, Math.floor(Math.log(num) / Math.log(k)));
	return parseFloat((num / Math.pow(k, i)).toFixed(2)) + ' ' + units[i];
}

function formatLastSeen(ts) {
	if (!ts) return '-';
	if (ts === '0001-01-01T00:00:00Z') return _('Now');
	const d = new Date(ts);
	if (isNaN(d.getTime())) return '-';
	const diff = Math.floor((Date.now() - d.getTime()) / 1000);
	if (diff < 60) return _('Just now');
	if (diff < 3600) return _('%d min ago').format(Math.floor(diff / 60));
	if (diff < 86400) return _('%d hr ago').format(Math.floor(diff / 3600));
	if (diff < 2592000) return _('%d day ago').format(Math.floor(diff / 86400));
	return d.toISOString().slice(0, 10);
}

function renderDevicesNode(st) {
	if (!st || st.status === 'not_installed')
		return E('div', {}, _('Tailscale is not installed.'));
	if (st.status === 'logout')
		return E('div', {}, _('Tailscale is not logged in. Please log in to view devices.'));
	if (st.status !== 'running')
		return E('div', {}, _('Tailscale is not running.'));

	const peers = st.peers || {};
	const ids = Object.keys(peers).sort(function(a, b) {
		const pa = peers[a], pb = peers[b];
		if (!!pa.online !== !!pb.online)
			return pa.online ? -1 : 1;
		return String(pa.hostname || '').localeCompare(String(pb.hostname || ''));
	});

	if (ids.length === 0)
		return E('div', {}, _('No peer devices found.'));

	return E('table', { 'class': 'table cbi-section-table' }, [
		E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th' }, _('Status')),
			E('th', { 'class': 'th' }, _('Hostname')),
			E('th', { 'class': 'th' }, _('Tailscale IP')),
			E('th', { 'class': 'th' }, _('OS')),
			E('th', { 'class': 'th' }, _('Connection')),
			E('th', { 'class': 'th' }, _('RX')),
			E('th', { 'class': 'th' }, _('TX')),
			E('th', { 'class': 'th' }, _('Last Seen'))
		])
	].concat(ids.map(function(id) {
		const p = peers[id];
		const ips = Array.isArray(p.ips) ? p.ips : [];
		const ipNode = ips.length > 0
			? E('div', {}, ips.map(function(ip) { return E('div', { 'style': 'font-family:monospace; font-size:12px;' }, ip); }))
			: '-';
		const hostText = (p.hostname || '-') + (p.exit_node ? (' [' + _('Active Exit Node') + ']') : (p.exit_node_option ? (' [' + _('Exit Node') + ']') : ''));

		return E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td' }, E('span', {
				'style': 'font-weight:bold; color:' + (p.online ? 'green' : '#757575') + ';'
			}, p.online ? _('Online') : _('Offline'))),
			E('td', { 'class': 'td' }, hostText),
			E('td', { 'class': 'td' }, ipNode),
			E('td', { 'class': 'td' }, p.ostype || '-'),
			E('td', { 'class': 'td', 'style': 'font-family:monospace; font-size:12px;' }, p.linkadress || '-'),
			E('td', { 'class': 'td', 'style': 'font-family:monospace; font-size:12px;' }, formatBytes(p.rx)),
			E('td', { 'class': 'td', 'style': 'font-family:monospace; font-size:12px;' }, formatBytes(p.tx)),
			E('td', { 'class': 'td', 'style': 'white-space:nowrap;' }, formatLastSeen(p.lastseen))
		]);
	})));
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	load: function() {
		return L.resolveDefault(callGetStatus(), {});
	},

	refreshDevices: function() {
		return this.load().then(function(st) {
			const wrap = document.getElementById('ts-devices-wrap');
			if (wrap)
				wrap.replaceChildren(renderDevicesNode(st));
		});
	},

	render: function(data) {
		const st = data || {};

		const node = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, _('Tailscale') + ' - ' + _('Devices')),
			E('div', { 'class': 'cbi-map-descr' }, _('View peer devices connected in your Tailnet.')),
			E('fieldset', { 'class': 'cbi-section' }, [
				E('legend', {}, _('Peer Devices')),
				E('div', { 'class': 'cbi-section-node' }, [
					E('div', { 'style': 'margin-bottom:10px;' }, [
						E('button', {
							'type': 'button',
							'class': 'btn cbi-button cbi-button-action',
							'click': ui.createHandlerFn(this, 'refreshDevices')
						}, _('Refresh'))
					]),
					E('div', { 'id': 'ts-devices-wrap', 'style': 'overflow-x:auto;' }, [
						renderDevicesNode(st)
					])
				])
			])
		]);

		poll.add(L.bind(function() {
			if (document.hidden)
				return;
			return this.refreshDevices();
		}, this), 10);

		return node;
	}
});
