# SPDX-License-Identifier: Apache-2.0
#
# Copyright (C) 2026 Dante <dante@seckv.com>

include $(TOPDIR)/rules.mk

PKG_NAME:=rddns
PKG_VERSION:=2027.1.2
PKG_RELEASE:=1
RDDNS_TAG:=v2027.1.2

ifeq ($(ARCH),x86_64)
	RDDNS_ARCH:=amd64
	PKG_HASH:=fd479c531375f879e6b708da29d8120ae652db350984c46916fde5938c5eb545
endif
ifeq ($(ARCH),aarch64)
	RDDNS_ARCH:=arm64
	PKG_HASH:=bbfd380920ec9084b181f7b6881a8a4d043e0ff6eb1cec278c91abbe3d81b88f
endif
ifeq ($(ARCH),arm)
	RDDNS_ARCH:=armv7
	PKG_HASH:=8357811cad75afc5ce3f06148e54b2033c953929259b11e74ebd9f27a6d3eb6b
endif

PKG_SOURCE:=rddnsd-$(RDDNS_TAG)-linux-$(RDDNS_ARCH).tar.gz
PKG_SOURCE_URL:=https://github.com/0x5826/rddns/releases/download/$(RDDNS_TAG)/

PKG_MAINTAINER:=Dante <dante@seckv.com>
PKG_LICENSE:=MIT
PKG_LICENSE_FILES:=LICENSE

PKG_BUILD_DIR:=$(BUILD_DIR)/$(PKG_NAME)-$(PKG_VERSION)-$(RDDNS_ARCH)

include $(INCLUDE_DIR)/package.mk

STRIP:=:

define Package/$(PKG_NAME)
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=IP Addresses and Names
  TITLE:=Lightweight event-driven Rust DDNS daemon
  URL:=https://github.com/0x5826/rddns
  DEPENDS:=@(x86_64||aarch64||arm)
endef

define Package/$(PKG_NAME)/description
  Lightweight static Rust DDNS daemon with real-time Linux RTNETLINK
  monitoring, built-in root certificates, and Unix socket control API.
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	tar -C $(PKG_BUILD_DIR) -xzf $(DL_DIR)/$(PKG_SOURCE)
endef

define Build/Configure
endef

define Build/Compile
endef

define Package/$(PKG_NAME)/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/rddnsd $(1)/usr/bin/rddnsd
endef

$(eval $(call BuildPackage,$(PKG_NAME)))
