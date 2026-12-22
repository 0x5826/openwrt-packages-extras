# luci-app-flowproxy

基于 OpenWrt `nftables`（`fw4`）与策略路由（`ip rule` / `ip route`）的主路由透明分流 LuCI 插件。用于在主路由上将指定流量（默认非私有、非中国大陆 IPv4 流量）轻量化转发至局域网旁路由（如运行 Mihomo、Sing-box 等代理核心的网关），同时保留国内直连流量高速转发并提供旁路由故障热降级能力。

---

## 适用环境

- **固件版本**：OpenWrt 23.05+ / 24.10+ / 25.x 及 ImmortalWrt 对应分支（`fw4` + `nftables` + `ucode` RPCD）。
- **核心依赖**：`luci-base`、`nftables`、`ip-full`、`iputils-arping`、`ucode`、`ucode-mod-fs`、`ucode-mod-uci`、`ucode-mod-ubus`。
- **网络拓扑**：主路由负责拨号、DHCP、直连转发与策略分流；旁路由位于局域网内（同网段或三层可达接口），承接海外流量与可选 DNS 解析。

---

## 核心特性

### 1. 内核态策略路由与集合分流
- **原子规则重载**：通过 `table inet flowproxy` 内置 `flush + load` 单事务原子加载规则，避免配置变更期间出现规则真空或语法出错清空现网规则。
- **集合自动合并**：对 `ipv4_addr` 与 `inet_service` 区间集合自动开启 `auto-merge`，并清洗规则文件中的回车符与非法行，防止规则源 CIDR 重叠导致加载失败。
- **内置私网段完整覆盖**：`private_dst_ip_v4` 自动生成段覆盖 RFC1918、RFC6598（`100.64.0.0/10`，适配运营商 CGNAT 与 Tailscale/EasyTier 虚拟网段）、环回、链路本地及组播/保留段。
- **入站接口收敛**：默认自动排除 `lo` 与所有 WAN 接口，防止公网入站/回程流量误打标；也支持手动指定 `lan_interfaces` 仅对特定局域网接口生效。
- **双默认分流模式与灵活规则动作**：
  - **全局模式（默认）**：未命中规则的流量打标送往旁路由，规则表用于定义绕过目标（`return`）或阻断项（`drop`，如 UDP 443 QUIC）。
  - **白名单模式（`direct`）**：未命中规则的流量默认直连，仅命中 `proxy` 动作的规则（如特定源 MAC / 源 IP）送往旁路由。

### 2. DNS 转发与可选 53 端口劫持
- **上游 DNS 切换**：启用 `dns_proxy_enabled` 后，自动备份 `dhcp.@dnsmasq[0]` 原有配置，将主路由 `dnsmasq` 上游切换至旁路由 DNS，并关闭系统自带全局 `dns_redirect` 防止环路；停服或故障降级时自动完整还原。
- **可选局域网 53 端口劫持**：启用 `dns_hijack` 后，通过 `LAN_DNS_HIJACK` 链仅拦截来自 LAN 且非旁路由自身的 IPv4 TCP/UDP 53 请求重定向至本机 `dnsmasq`，用于接管硬编码公共 DNS 的电视盒子、手机或 IoT 设备，不产生回环。

### 3. 双栈 IPv6 协同策略
提供 `ipv6_mode` 三档策略，解决国内双栈宽带下终端直连海外 IPv6 绕过分流导致的访问卡顿：
- `ignore`（默认）：不干预 IPv6。
- `filter_aaaa`：备份并设置 `dnsmasq` 的 `filter_aaaa=1`，使终端经本机解析仅获取 IPv4 记录（停服或热降级自动恢复）。
- `reject_wan`：在开启 `filter_aaaa=1` 的基础上，新增 `LAN_IPV6_BLOCK` 链，放行局域网 ULA/链路本地及 `ct state established,related` 入站回包，仅对局域网主动发起的新建公网 IPv6（`2000::/3`）TCP/UDP 转发返回 ICMPv6 `admin-prohibited`，促使客户端毫秒级回退 IPv4。

### 4. 旁路由健康监控、故障热降级与自动自愈
- **多层探活**：二层接口使用 `arping`（毫秒级探测且兼容禁 Ping 主机），三层接口使用 `ping`；支持可选追加 **TCP 端口探测**（`monitor_tcp_port`，兼容精简 BusyBox `nc` 并结合 `/proc/net/tcp` 校验 `ESTABLISHED` 状态，识别宿主机在线但代理进程崩溃场景）与 **DNS 服务探测**（`monitor_dns_check`）。
- **无感热降级**：启动预探测或运行中连续失败达到阈值时，自动卸载 `nft` 表、路由表、`fw4` 绕过规则并还原 `dnsmasq` 配置，全家无缝切回直连；旁路由恢复达到恢复阈值后自动热恢复分流。
- **自愈机制**：Watchdog 周期巡检 `nft` 表、策略路由表、`ip rule` 及 `fw4` 卸载绕过规则；配合 `/etc/hotplug.d/iface/99-flowproxy` 在网络接口重载后自动补回可能被内核清空的自定义路由表。

### 5. `fw4` 流卸载兼容与同网段防重定向
- **Flow Offloading 代理流绕过**：检测到 OpenWrt `fw4` 开启软/硬件流卸载（`flow add @ft`）时，自动在 `inet fw4 forward` 中 `flow add @ft` 之前插入带标记的 `ct state established,related accept` 绕过规则，防止旁路由转发连接被错误卸载断流，同时保留国内直连流量的硬件加速。
- **ICMP 重定向抑制**：启动时自动将 `all` 与旁路由所在二层接口的 `send_redirects` 置为 `0`，防止同网段三角路由向客户端下发 ICMP Redirect 绕过主路由策略，停服时自动恢复原值。

### 6. 中国大陆地址段管理
- 内置最新中国大陆 IPv4 CIDR 列表（`/usr/share/flowproxy/chnroute.txt`）。
- 支持前端一键更新与 Cron 定时自动更新（`auto_update` / `update_cron`），下载后自动执行 CIDR 合法性校验与原子替换，服务在线且未降级时自动原子热重载生效。

---

## 流量转发与降级架构

```text
局域网终端流量 (LAN)
        |
        v
[inet flowproxy: prerouting mangle]
  |-- 排除 lo / WAN 接口 (或仅匹配 lan_interfaces)
  |-- 放行本机/组播/旁路由自身发出流量
  |-- 依次匹配自定义 TCP / UDP 规则 (return / proxy / accept / drop)
  |-- 未命中规则：
  |     |-- default_action=proxy  --> 打标 fwmark (默认 0x666)
  |     `-- default_action=direct --> 不打标，走主路由直连 (享受 fw4 硬件加速)
        |
        v (带 fwmark 流量)
[ip rule: fwmark 0x666 lookup 888]
  `--> [table 888: default via <旁路由 IP> dev <LAN 接口>]
        |
        +--> [fw4 forward: 命中 flowproxy_offload_bypass，跳过 flow add @ft]
        `--> 旁路由透明代理出口

旁路由健康监控 (watchdog.sh)
  `--> ARP/Ping + 可选 TCP 端口 + 可选 DNS 探测
        |-- 连续失败 >= fail_threshold    --> 热降级：清理 nft/路由/offload 绕过 + 还原 dnsmasq
        `-- 连续成功 >= recover_threshold --> 热恢复：重装 nft/路由/offload 绕过 + 恢复 dnsmasq
```

---

## 快速上手

### 1. 基础配置（常规全局分流）
1. 进入 LuCI 菜单：**服务 -> 代理分流**（`Services -> FlowProxy`）。
2. 在 **设置** 标签页中：
   - 勾选 **启用代理分流**。
   - **默认分流模式** 保持 `未命中规则默认走代理`。
   - 填写 **代理服务器 IP 地址**（如 `192.168.1.254`），**代理服务器所在接口** 保持 `自动检测`。
   - 按需开启 **强制上游 DNS 为代理服务器**（若局域网有硬编码公共 DNS 的设备，可同时开启 **劫持局域网 53 端口 DNS**）。
   - 双栈宽带建议将 **IPv6 协同策略** 设为 `过滤 AAAA 解析记录`（如终端开启 DoH 仍走 IPv6 泄露，可改选 `拒绝公网 IPv6 转发并过滤 AAAA`）。
   - 建议开启 **启用代理服务器监控**，并按需填入旁路由代理监听的 **TCP 探活端口**（如 `7890`）及开启 **同时探测代理 DNS 服务**。
   - 若路由器已开启 `fw4` 软/硬件加速，保持 **绕过 fw4 流卸载加速** 与 **关闭代理接口 ICMP 重定向** 为开启状态。
3. 点击页面底部的 **保存并应用**。

### 2. 常见场景配置示例

#### 场景 A：仅指定设备走旁路由（白名单模式）
1. 在 **设置** 页将 **默认分流模式** 改为 `未命中规则默认直连`。
2. 在 **规则** 页的 TCP / UDP 规则列表中，保留前置的 `@private_dst_ip_v4` 与 `@chnroute_dst_ip_v4`（动作为 `return`），在列表末尾新增规则：
   - 匹配类型：`src mac`（或 `src ip`）
   - 匹配值：目标设备 MAC / IP（或自定义集合如 `@proxy_devices`）
   - 动作：`proxy`
3. 点击 **保存并应用**，只有匹配该规则的设备访问海外流量才会送往旁路由，其他家人设备全部直连。

#### 场景 B：屏蔽海外 QUIC（UDP 443）避免浏览器卡顿
部分代理节点对 UDP 转发质量较差，可在 **规则** 页的 **UDP 匹配规则列表** 顶部点击快捷按钮 `QUIC 443 drop`（位于 `@chnroute_dst_ip_v4` 之后），保存应用后海外 UDP 443 将被丢弃，浏览器自动回退至 TCP。

#### 场景 C：开启中国大陆地址段定时更新
在 **名单** 页的 `中国大陆 IP (@chnroute_dst_ip_v4)` 区域中勾选 **启用定时自动更新**，选择更新周期（如 `每周一 04:00`），保存应用即可自动写入系统 Cron。

---

## 主要配置项说明（`/etc/config/flowproxy`）

| 节 / 选项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `global.enabled` | `0` | 服务总开关 |
| `global.default_action` | `proxy` | 默认分流模式：`proxy`（全局分流）/ `direct`（白名单直连） |
| `global.proxy_server_ip_addr` | 空 | 旁路由 IPv4 地址 |
| `global.interface` | `auto` | 旁路由所在出接口，`auto` 自动按子网最长前缀识别 |
| `global.lan_interfaces` | 空 | 入站局域网接口白名单；留空自动排除 `lo` 与所有 WAN 接口 |
| `global.dns_proxy_enabled` | `0` | 是否将主路由 `dnsmasq` 上游切换至旁路由 |
| `global.proxy_server_dns_port` | `53` | 旁路由 DNS 服务端口 |
| `global.dns_hijack` | `0` | 是否劫持局域网 IPv4 TCP/UDP 53 端口至本机 `dnsmasq` |
| `global.ipv6_mode` | `ignore` | IPv6 协同：`ignore` / `filter_aaaa` / `reject_wan` |
| `global.monitor_enabled` | `0` | 是否启用旁路由健康监控与热降级 |
| `global.monitor_interval` | `5` | 探活间隔（秒，最小 2） |
| `global.monitor_fail_threshold` | `3` | 连续失败触发热降级的次数阈值 |
| `global.monitor_recover_threshold` | `2` | 连续成功触发热恢复的次数阈值 |
| `global.monitor_tcp_port` | 空 | 可选 TCP 探活端口（防宿主机存活但代理进程退出） |
| `global.monitor_dns_check` | `0` | 是否追加旁路由 DNS 服务探活 |
| `global.offload_bypass` | `1` | 是否自动绕过 `fw4` 流卸载加速 |
| `global.disable_icmp_redirect` | `1` | 是否关闭旁路由二层接口及全局 `send_redirects` |
| `global.traffic_mark` | `0x666` | 策略路由数据包标记 |
| `global.routing_table` | `888` | 策略路由表编号 |
| `global.rule_priority` | `10000` | `ip rule` 规则优先级 |
| `chnroute_dst_ip_v4.auto_update` | `0` | 是否启用大陆地址段 Cron 定时更新 |
| `chnroute_dst_ip_v4.update_cron` | `0 4 * * 1` | 标准 5 段 Cron 表达式 |

---

## 常用运维与排障命令

```sh
# 服务控制
/etc/init.d/flowproxy start
/etc/init.d/flowproxy stop
/etc/init.d/flowproxy restart
/etc/init.d/flowproxy reload

# 手动更新中国大陆 IP 列表并在服务运行时自动热重载
/usr/share/flowproxy/update_chnroute.sh

# 查看运行状态与内核规则
ubus call luci.flowproxy get_status
nft -t list table inet flowproxy
nft -a list chain inet fw4 forward | grep flowproxy_offload_bypass
ip rule show
ip route show table 888

# 查看服务日志
tail -n 100 /var/log/flowproxy.log
```
