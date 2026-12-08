---
title: "ESP32 Bench PSU & Signed OTA"
status: active
summary: "An ESP32-C3 controller for a Wuzhi ZK10022B bench power supply, built on a reusable ESP32 device runtime and ECDSA-signed pull OTA updates."
links:
  - label: "ZK10022B PSU controller"
    url: "https://github.com/huynle/zk10022b-psu"
  - label: "esp-device-core"
    url: "https://github.com/huynle/esp-device-core"
  - label: "esp-fleet-ota"
    url: "https://github.com/huynle/esp-fleet-ota"
updated: 2026-12-08
brainId: "3dicrp05"
---

The power-supply controller talks Modbus RTU over the supply's serial header and exposes MCP tools through an outbound gateway tunnel—setting voltage and current, toggling the output behind a dead-man lease, running cutoff-guarded jobs, and streaming TLS MQTT telemetry.

The common infrastructure lives in two open-source PlatformIO libraries: `esp-device-core` (settings registry, USB console, setup captive portal, gateway tunnel, MQTT, crash record, and a remote log ring) and `esp-fleet-ota` (ECDSA P-256 signed manifests, SHA-256 streamed installs into the spare OTA slot, and automatic bootloader rollback if a self-test fails).
