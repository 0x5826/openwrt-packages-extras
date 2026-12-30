'use strict';
'require view';
'require form';
'require network';

return view.extend({
	load: function() {
		return network.getNetworks().catch(function() { return []; });
	},

	render: function(networks) {
		var m, s, o;

		m = new form.Map('rddns', _('RDDNS') + ' - ' + _('DNS Records'),
			_('Manage dynamic DNS records. Each record maintains its own IP detection, backoff, and update state.'));

		s = m.section(form.GridSection, 'record', _('Records'));
		s.addremove = true;
		s.anonymous = false;
		s.nodescriptions = true;
		s.sortable = true;
		s.modaltitle = function(section_id) {
			return _('Edit Record') + ' - ' + section_id;
		};

		s.tab('basic', _('Basic'));
		s.tab('credentials', _('Credentials'));
		s.tab('advanced', _('Advanced'));

		// Basic tab
		o = s.taboption('basic', form.Flag, 'enabled', _('Enabled'));
		o.default = '1';
		o.rmempty = false;
		o.editable = true;

		o = s.taboption('basic', form.ListValue, 'provider', _('Provider'));
		o.value('cloudflare', 'Cloudflare');
		o.value('aliyun', _('Aliyun DNS'));
		o.value('tencent', _('Tencent DNSPod'));
		o.default = 'cloudflare';
		o.rmempty = false;

		o = s.taboption('basic', form.Value, 'domain', _('Domain'));
		o.placeholder = 'home.example.com';
		o.datatype = 'hostname';
		o.rmempty = false;

		o = s.taboption('basic', form.ListValue, 'record_type', _('Record Type'));
		o.value('A', 'A (IPv4)');
		o.value('AAAA', 'AAAA (IPv6)');
		o.default = 'A';
		o.rmempty = false;

		o = s.taboption('basic', form.ListValue, 'ip_source', _('IP Source'));
		o.value('interface', _('Network Interface'));
		o.value('url', _('External URL'));
		o.value('cmd', _('External Command'));
		o.default = 'interface';
		o.rmempty = false;

		o = s.taboption('basic', form.ListValue, 'interface', _('Interface'));
		o.depends('ip_source', 'interface');
		o.value('', _('Unspecified'));
		(networks || []).forEach(function(net) {
			var name = net.getName();
			if (name && name !== 'loopback') {
				var l3 = net.getL3Device();
				var label = l3 ? (name + ' [' + l3.getName() + ']') : name;
				o.value(name, label);
			}
		});
		o.default = 'wan';
		o.rmempty = true;
		o.textvalue = function(section_id) {
			var src = this.map.data.get('rddns', section_id, 'ip_source') || 'interface';
			if (src === 'url')
				return _('URL');
			if (src === 'cmd')
				return _('Command');
			var dev = this.map.data.get('rddns', section_id, 'device');
			var iface = this.map.data.get('rddns', section_id, 'interface');
			return dev || iface || '-';
		};

		o = s.taboption('basic', form.Value, 'ip_cmd', _('IP Command'),
			_('Shell command executed via /bin/sh -c whose first stdout line outputs a public IP address.'));
		o.depends('ip_source', 'cmd');
		o.placeholder = 'curl -4s https://api4.ipify.org';
		o.modalonly = true;
		o.rmempty = true;

		// Credentials tab
		o = s.taboption('credentials', form.Value, 'token', _('API Token'),
			_('Cloudflare API Token with Zone DNS Edit permission.'));
		o.depends('provider', 'cloudflare');
		o.password = true;
		o.modalonly = true;
		o.rmempty = true;

		o = s.taboption('credentials', form.Value, 'zone_id', _('Zone ID'),
			_('Optional Cloudflare Zone ID. Leave blank to auto-detect from account zones.'));
		o.depends('provider', 'cloudflare');
		o.modalonly = true;
		o.rmempty = true;

		o = s.taboption('credentials', form.Value, 'access_key_id', _('Access Key ID'));
		o.depends('provider', 'aliyun');
		o.depends('provider', 'tencent');
		o.modalonly = true;
		o.rmempty = true;

		o = s.taboption('credentials', form.Value, 'access_key_secret', _('Access Key Secret'));
		o.depends('provider', 'aliyun');
		o.depends('provider', 'tencent');
		o.password = true;
		o.modalonly = true;
		o.rmempty = true;

		// Advanced tab
		o = s.taboption('advanced', form.Value, 'zone', _('Root Zone Override'),
			_('Optional root domain override (for example example.com.cn). Leave blank for automatic suffix matching.'));
		o.placeholder = 'example.com';
		o.modalonly = true;
		o.rmempty = true;

		o = s.taboption('advanced', form.Value, 'ttl', _('TTL'));
		o.datatype = 'and(uinteger,min(1))';
		o.default = '300';
		o.placeholder = '300';
		o.modalonly = true;
		o.rmempty = false;

		o = s.taboption('advanced', form.Flag, 'proxied', _('Cloudflare Proxied'),
			_('Enable orange-cloud proxy. When enabled, DNS IP comparison is skipped to avoid redundant updates.'));
		o.depends('provider', 'cloudflare');
		o.default = '0';
		o.rmempty = false;
		o.modalonly = true;

		o = s.taboption('advanced', form.Value, 'device', _('Kernel Device Override'),
			_('Optional Linux network device name (such as pppoe-wan or eth0.2). Overrides logical interface resolution.'));
		o.depends('ip_source', 'interface');
		o.placeholder = 'pppoe-wan';
		o.modalonly = true;
		o.rmempty = true;

		o = s.taboption('advanced', form.Flag, 'fallback_to_url', _('Fallback to External URL'),
			_('Fall back to configured IP probe URLs when interface or command detection fails or yields only private addresses.'));
		o.depends('ip_source', 'interface');
		o.depends('ip_source', 'cmd');
		o.default = '0';
		o.rmempty = false;
		o.modalonly = true;

		o = s.taboption('advanced', form.Flag, 'prefer_eui64', _('Prefer Stable IPv6 Address'),
			_('Exclude temporary privacy IPv6 addresses when selecting from interface addresses.'));
		o.depends({ ip_source: 'interface', record_type: 'AAAA' });
		o.default = '0';
		o.rmempty = false;
		o.modalonly = true;

		o = s.taboption('advanced', form.Value, 'ipv6_match', _('IPv6 Match Rule'),
			_('Optional IPv6 selector: @1 (1-based index), prefix:240e:, suffix::100, wildcard 240e:*:100, or substring.'));
		o.depends({ ip_source: 'interface', record_type: 'AAAA' });
		o.placeholder = '@1';
		o.modalonly = true;
		o.rmempty = true;

		return m.render();
	}
});
