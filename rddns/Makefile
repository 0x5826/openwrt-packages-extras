# SPDX-License-Identifier: Apache-2.0
#
# Copyright (C) 2026 Dante <dante@seckv.com>

include $(TOPDIR)/rules.mk

PKG_NAME:=rddns
PKG_VERSION:=2026.12.30
PKG_RELEASE:=2
RDDNS_TAG:=v2026.12.30-r1

ifeq ($(ARCH),x86_64)
	RDDNS_ARCH:=amd64
	PKG_HASH:=7cfbc8e16a6681d988c5e1705ea7db1562a2a44c337bcef5e79838eeef268265
endif
ifeq ($(ARCH),aarch64)
	RDDNS_ARCH:=arm64
	PKG_HASH:=16ce9d97258971be00aff2c8beae58db370af2f31b735b3b8375f4787ab0f97e
endif
ifeq ($(ARCH),arm)
	RDDNS_ARCH:=armv7
	PKG_HASH:=d478d283bf1efbd76bd0d886885a4089451e82020f5f890970ac2fa018a7d865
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
