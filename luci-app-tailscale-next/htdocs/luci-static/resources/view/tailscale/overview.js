'use strict';
'require view';
'require rpc';
'require poll';
'require ui';
'require uci';

const callGetStatus = rpc.declare({
	object: 'luci.tailscale',
	method: 'get_status',
	expect: { }
});

const callServiceAction = rpc.declare({
	object: 'luci.tailscale',
	method: 'service_action',
	params: [ 'action' ]
});

const callDoLogin = rpc.declare({
	object: 'luci.tailscale',
	method: 'do_login',
	params: [ 'form_data' ]
});

const callDoLogout = rpc.declare({
	object: 'luci.tailscale',
	method: 'do_logout'
});

const callRunNetcheck = rpc.declare({
	object: 'luci.tailscale',
	method: 'run_netcheck',
	expect: { }
});

const DERP_REGIONS = {
	'1': 'NYC', '2': 'SFO', '3': 'SIN', '4': 'FRA', '5': 'SYD', '6': 'BLR',
	'7': 'NRT', '8': 'LHR', '9': 'DFW', '10': 'SEA', '11': 'MIA', '12': 'ORD',
	'13': 'MAD', '14': 'AMS', '15': 'WAW', '16': 'YUL', '17': 'LAX', '18': 'SCL',
	'19': 'DXB', '20': 'DEN', '21': 'JNB', '22': 'GRU', '23': 'DUB', '24': 'MAN',
	'25': 'HND', '26': 'YYZ'
};

function renderServiceState(st) {
	let text = _('Stopped');
	let color = 'red';

	if (st.status === 'not_installed') {
		text = _('Not Installed');
		color = 'red';
	} else if (st.status === 'logout') {
		text = _('Not Logged In');
		color = 'red';
	} else if (st.status === 'running') {
		if (st.process_state === 'unmanaged') {
			text = _('Running (Unmanaged)');
			color = 'orange';
		} else {
			text = _('Running');
			color = 'green';
		}
	} else if (st.process_state === 'unmanaged') {
		text = _('Running (Unmanaged)');
		color = 'orange';
	}

	if (st.pid)
		text += ' [PID: ' + st.pid + ']';

	return { text: text, color: color };
}

function formatControlServer(st) {
	const url = (st && st.control_server) ? String(st.control_server).trim() : '';
	if (!url)
		return _('Official Server');
	return url.replace(/^https?:\/\//, '');
}

function formatDerp(conn) {
	if (!conn || !conn.preferred_derp)
		return '-';
	const code = DERP_REGIONS[String(conn.preferred_derp)] || ('DERP-' + conn.preferred_derp);
	return conn.derp_latency ? (code + ' (' + conn.derp_latency + ')') : code;
}

function renderConnectivityBody(conn) {
	if (!conn || !conn.checked) {
		return E('div', { 'style': 'color:#666;' },
			_('No connectivity check data yet. Click Run Check to probe NAT and DERP latency.'));
	}

	const items = [
		{ label: _('NAT Mapping Varies'), val: conn.varies ? _('Yes') : _('No'), ok: !conn.varies },
		{ label: 'IPv4', val: conn.ipv4 ? _('Yes') : _('No'), ok: !!conn.ipv4 },
		{ label: 'IPv6', val: conn.ipv6 ? _('Yes') : _('No'), ok: !!conn.ipv6 },
		{ label: 'UDP', val: conn.udp ? _('Yes') : _('No'), ok: !!conn.udp },
		{ label: 'UPnP', val: conn.upnp ? _('Yes') : _('No'), ok: !!conn.upnp },
		{ label: 'PCP', val: conn.pcp ? _('Yes') : _('No'), ok: !!conn.pcp },
		{ label: 'NAT-PMP', val: conn.pmp ? _('Yes') : _('No'), ok: !!conn.pmp },
		{ label: _('Hairpinning'), val: conn.hairpinning ? _('Yes') : _('No'), ok: !!conn.hairpinning }
	];

	const endpointsText = (Array.isArray(conn.endpoints) && conn.endpoints.length > 0)
		? conn.endpoints.join(', ')
		: '-';

	return E('table', { 'class': 'table cbi-section-table' }, [
		E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td left', 'width': '33%' }, _('Nearest Relay')),
			E('td', { 'class': 'td left' }, formatDerp(conn))
		]),
		E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td left' }, _('Public Endpoints')),
			E('td', { 'class': 'td left', 'style': 'font-family:monospace; font-size:12px; word-break:break-all;' }, endpointsText)
		]),
		E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td left' }, _('Network Capabilities')),
			E('td', { 'class': 'td left' }, items.map(function(b) {
				return E('span', {
					'style': 'display:inline-block; margin-right:8px; margin-bottom:4px; padding:2px 8px; border-radius:3px; font-size:12px; font-weight:bold; background:rgba(148,163,184,0.14); color:' + (b.ok ? 'green' : '#757575') + '; border:1px solid rgba(148,163,184,0.35);'
				}, b.label + ': ' + b.val);
			}))
		])
	]);
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,
	_lastStatus: '',

	load: function() {
		return Promise.all([
			L.resolveDefault(callGetStatus(), {}),
			L.resolveDefault(uci.load('tailscale'), null)
		]).then(function(res) {
			return res[0] || {};
		});
	},

	showLoginModal: function(url) {
		const opened = window.open(url, '_blank', 'noopener,noreferrer');
		ui.showModal(_('Tailscale Login'), [
			E('p', {}, opened
				? _('The login page has been opened in a new tab. Complete authentication there; this page will update automatically.')
				: _('Click the button below to open the Tailscale authentication page in a new tab.')),
			E('p', { 'style': 'word-break:break-all; font-family:monospace; font-size:12px;' }, url),
			E('div', { 'class': 'right', 'style': 'margin-top:12px;' }, [
				E('a', {
					'class': 'btn cbi-button cbi-button-action',
					'href': url,
					'target': '_blank',
					'rel': 'noopener noreferrer',
					'style': 'margin-right:6px;'
				}, _('Open Login Page')),
				E('button', {
					'type': 'button',
					'class': 'btn cbi-button',
					'click': ui.hideModal
				}, _('Close'))
			])
		]);
	},

	waitForLoginUrl: function(attemptsLeft) {
		if (attemptsLeft <= 0) {
			ui.hideModal();
			ui.addTimeLimitedNotification(null, E('p', _('Timed out waiting for login URL. Please check system logs.')), 6000, 'error');
			return this.refreshOverview();
		}
		return new Promise(function(resolve) {
			window.setTimeout(resolve, 1500);
		}).then(L.bind(function() {
			return L.resolveDefault(callGetStatus(), {});
		}, this)).then(L.bind(function(st) {
			if (st.status === 'running') {
				ui.hideModal();
				ui.addTimeLimitedNotification(null, E('p', _('Tailscale logged in successfully.')), 4000, 'info');
				return callServiceAction('reload').then(L.bind(this.refreshOverview, this));
			}
			if (st.auth_url) {
				ui.hideModal();
				this.showLoginModal(st.auth_url);
				return this.refreshOverview();
			}
			return this.waitForLoginUrl(attemptsLeft - 1);
		}, this));
	},

	handleLogin: function() {
		const payload = {
			loginserver: uci.get('tailscale', 'settings', 'custom_login_url') || '',
			loginserver_authkey: uci.get('tailscale', 'settings', 'custom_login_AuthKey') || ''
		};

		ui.showModal(_('Tailscale Login'), [
			E('p', { 'class': 'spinning' }, _('Requesting Tailscale login URL, please wait...'))
		]);

		return callDoLogin(payload).then(L.bind(function(res) {
			if (res && res.logged_in) {
				ui.hideModal();
				ui.addTimeLimitedNotification(null, E('p', _('Tailscale logged in successfully.')), 4000, 'info');
				return this.refreshOverview();
			}
			if (res && res.url) {
				ui.hideModal();
				this.showLoginModal(res.url);
				return this.refreshOverview();
			}
			if (res && res.pending) {
				return this.waitForLoginUrl(8);
			}
			ui.hideModal();
			ui.addTimeLimitedNotification(null, E('p', _('Failed to get login URL: %s').format((res && res.error) || _('Unknown error'))), 6000, 'error');
		}, this)).catch(function(err) {
			ui.hideModal();
			ui.addTimeLimitedNotification(null, E('p', _('Request failed: %s').format(err.message || err)), 5000, 'error');
		});
	},

	handleLogout: function() {
		if (!window.confirm(_('Log out and disconnect this device from your Tailnet?')))
			return;
		ui.showModal(_('Logging Out'), [
			E('p', { 'class': 'spinning' }, _('Disconnecting from Tailnet, please wait...'))
		]);
		return callDoLogout().then(L.bind(function(res) {
			ui.hideModal();
			if (res && res.ok) {
				ui.addTimeLimitedNotification(null, E('p', _('Logged out successfully.')), 4000, 'info');
			} else {
				ui.addTimeLimitedNotification(null, E('p', _('Logout failed: %s').format((res && res.error) || _('Unknown error'))), 5000, 'error');
			}
			return this.refreshOverview();
		}, this)).catch(function(err) {
			ui.hideModal();
			ui.addTimeLimitedNotification(null, E('p', _('Request failed: %s').format(err.message || err)), 5000, 'error');
		});
	},

	handleRestart: function() {
		ui.addTimeLimitedNotification(null, E('p', _('Restarting service, please wait...')), 4000, 'info');
		return callServiceAction('restart').then(L.bind(function(res) {
			if (res && res.ok) {
				ui.addTimeLimitedNotification(null, E('p', _('Service restarted successfully.')), 4000, 'info');
			} else {
				ui.addTimeLimitedNotification(null, E('p', _('Failed to restart service.')), 5000, 'error');
			}
			return this.refreshOverview();
		}, this)).catch(function(err) {
			ui.addTimeLimitedNotification(null, E('p', _('Request failed: %s').format(err.message || err)), 5000, 'error');
		});
	},

	handleNetcheck: function() {
		const btn = document.getElementById('ts-netcheck-btn');
		if (btn) btn.disabled = true;
		ui.addTimeLimitedNotification(null, E('p', _('Running connectivity check...')), 4000, 'info');
		return callRunNetcheck().then(L.bind(function(res) {
			if (res && res.ok && res.connectivity) {
				const wrap = document.getElementById('ts-conn-wrap');
				if (wrap)
					wrap.replaceChildren(renderConnectivityBody(res.connectivity));
				ui.addTimeLimitedNotification(null, E('p', _('Connectivity check completed.')), 3000, 'info');
			} else {
				ui.addTimeLimitedNotification(null, E('p', (res && res.error) || _('Connectivity check failed.')), 5000, 'error');
			}
		}, this)).catch(function(err) {
			ui.addTimeLimitedNotification(null, E('p', _('Request failed: %s').format(err.message || err)), 5000, 'error');
		}).finally(function() {
			if (btn) btn.disabled = false;
		});
	},

	applyOverviewDom: function(st) {
		const s = st || {};
		const stateInfo = renderServiceState(s);

		const statusNode = document.getElementById('ts-status-text');
		if (statusNode) {
			statusNode.textContent = stateInfo.text;
			statusNode.style.color = stateInfo.color;
		}

		const loginBtn = document.getElementById('ts-login-btn');
		if (loginBtn)
			loginBtn.style.display = (s.status === 'logout') ? 'inline-block' : 'none';

		const restartBtn = document.getElementById('ts-restart-btn');
		if (restartBtn)
			restartBtn.style.display = (s.status === 'running' || s.status === 'stopped') ? 'inline-block' : 'none';

		const logoutBtn = document.getElementById('ts-logout-btn');
		if (logoutBtn)
			logoutBtn.style.display = (s.status === 'running' || s.status === 'stopped') ? 'inline-block' : 'none';

		const mapText = {
			'ts-control-server': formatControlServer(s),
			'ts-account': s.account || '-',
			'ts-ipv4': s.ipv4 || '-',
			'ts-ipv6': s.ipv6 || '-',
			'ts-tun': s.TUNMode ? _('Enabled') : _('Disabled'),
			'ts-version': s.version || '-'
		};
		Object.keys(mapText).forEach(function(id) {
			const el = document.getElementById(id);
			if (el) el.textContent = mapText[id];
		});

		const connSection = document.getElementById('ts-conn-section');
		if (connSection)
			connSection.style.display = (s.status === 'running') ? '' : 'none';

		const connWrap = document.getElementById('ts-conn-wrap');
		if (connWrap && s.status === 'running')
			connWrap.replaceChildren(renderConnectivityBody(s.connectivity));
	},

	refreshOverview: function() {
		return L.resolveDefault(callGetStatus(), {}).then(L.bind(function(st) {
			if (this._lastStatus === 'logout' && st.status === 'running') {
				this._lastStatus = st.status;
				return L.resolveDefault(callServiceAction('reload'), null).then(L.bind(function() {
					this.applyOverviewDom(st);
				}, this));
			}
			if (st.status)
				this._lastStatus = st.status;
			this.applyOverviewDom(st);
		}, this));
	},

	render: function(data) {
		const st = data || {};
		this._lastStatus = st.status || '';
		const stateInfo = renderServiceState(st);

		const container = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, _('Tailscale') + ' - ' + _('Overview')),
			E('div', { 'class': 'cbi-map-descr' }, _('Overview of the Tailscale service state, node addresses, and connectivity diagnostics.'))
		]);

		if (st.binary_installed === false) {
			container.appendChild(E('div', { 'class': 'alert-message warning' },
				_('The tailscaled binary (/usr/sbin/tailscaled) is not installed. Please install the tailscale-next package first.')));
		}

		const statusSection = E('fieldset', { 'class': 'cbi-section' }, [
			E('legend', {}, _('Service Status')),
			E('div', { 'class': 'cbi-section-node' }, [
				E('table', { 'class': 'table cbi-section-table' }, [
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left', 'width': '33%' }, _('Current Status')),
						E('td', { 'class': 'td left' }, [
							E('span', {
								'id': 'ts-status-text',
								'style': 'font-weight:bold; color:' + stateInfo.color + '; margin-right:10px;'
							}, stateInfo.text),
							E('button', {
								'type': 'button',
								'id': 'ts-login-btn',
								'class': 'btn cbi-button cbi-button-action',
								'style': 'display:' + (st.status === 'logout' ? 'inline-block' : 'none') + '; margin-right:6px;',
								'click': ui.createHandlerFn(this, 'handleLogin')
							}, _('Login')),
							E('button', {
								'type': 'button',
								'id': 'ts-restart-btn',
								'class': 'btn cbi-button cbi-button-apply',
								'style': 'display:' + ((st.status === 'running' || st.status === 'stopped') ? 'inline-block' : 'none') + '; margin-right:6px;',
								'click': ui.createHandlerFn(this, 'handleRestart')
							}, _('Restart')),
							E('button', {
								'type': 'button',
								'id': 'ts-logout-btn',
								'class': 'btn cbi-button cbi-button-reset',
								'style': 'display:' + ((st.status === 'running' || st.status === 'stopped') ? 'inline-block' : 'none') + ';',
								'click': ui.createHandlerFn(this, 'handleLogout')
							}, _('Logout'))
						])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, _('Control Server')),
						E('td', { 'class': 'td left', 'id': 'ts-control-server' }, formatControlServer(st))
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, _('Tailnet Account')),
						E('td', { 'class': 'td left', 'id': 'ts-account' }, st.account || '-')
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, _('Tailscale IPv4')),
						E('td', { 'class': 'td left', 'id': 'ts-ipv4', 'style': 'font-family:monospace;' }, st.ipv4 || '-')
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, _('Tailscale IPv6')),
						E('td', { 'class': 'td left', 'id': 'ts-ipv6', 'style': 'font-family:monospace;' }, st.ipv6 || '-')
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, _('TUN Mode')),
						E('td', { 'class': 'td left', 'id': 'ts-tun' }, st.TUNMode ? _('Enabled') : _('Disabled'))
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, _('Version')),
						E('td', { 'class': 'td left', 'id': 'ts-version' }, st.version || '-')
					])
				])
			])
		]);
		container.appendChild(statusSection);

		const connSection = E('fieldset', {
			'class': 'cbi-section',
			'id': 'ts-conn-section',
			'style': (st.status === 'running') ? '' : 'display:none;'
		}, [
			E('legend', {}, _('Client Connectivity')),
			E('div', { 'class': 'cbi-section-node' }, [
				E('div', { 'style': 'margin-bottom:10px;' }, [
					E('button', {
						'type': 'button',
						'id': 'ts-netcheck-btn',
						'class': 'btn cbi-button cbi-button-action',
						'click': ui.createHandlerFn(this, 'handleNetcheck')
					}, _('Run Connectivity Check'))
				]),
				E('div', { 'id': 'ts-conn-wrap' }, [
					st.status === 'running' ? renderConnectivityBody(st.connectivity) : ''
				])
			])
		]);
		container.appendChild(connSection);

		poll.add(L.bind(function() {
			if (document.hidden)
				return;
			return this.refreshOverview();
		}, this), 10);

		return container;
	}
});
