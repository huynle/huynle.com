---
title: "Flash IT Mode Firmware to H710P"
date: 2022-05-29
lastmod: 2023-06-01
summary: "0. flash both linux and dos iso into two separate usb sticks 1. remove raid controller battery - and dont put it back 2. factory reset bios, pull power, pull battery, completely clear…"
section: projs
tags: ["homelab","r720"]
projectTopics: ["homelab"]
legacyPath: "/projs/homelab/f-uz9an5uk.html"
brainId: "77k3qb9j"
---

0. flash both linux and dos iso into two separate usb sticks
1. remove raid controller battery - and dont put it back
2. factory reset bios, pull power, pull battery, completely clear all settings
3. put DOS usb in first, and boot into it
   Get into system boot menu
   <F2> Enables you to enter System Setup (BIOS) .
   <F10> Enables you to enter system services and starts Lifecycle Controller (for iDRAC/Lifecyle Contoller enabled systems)
   <F11> Enables you to enter Boot Manager.
   <F12> Enables you to enter PXE Boot.

- use UEFI boot menu to boot to the USB drive you want

4. type `info`

- this will show you SAS address, take a picture of it. you need to hold on to this SAS Address...
- **This is where i broke it**
  - Did not read the ChipRevision
  - ![It clearly says B0](../../../../assets/brain/c2b28402-3ae8-400f-8f54-20bed2385b9f.webp)
  - but i flashed the D1 version instead.. so.. FAILED the first time. ordered another card on ebay for $15, gonna have
    to wait.

5. `**CROSS`, you'll get some confirmation prompts

- once you are done, and a prompt is asking to reboot. Just pull the power cable instead. push the power button
  a couple times to make sure everything is cleared.

6. put in your linux usb stick and boot back up and get into the USB by using f11 for boot menu

- make sure it is a UEFI boot again
- did not do `ipinfo` because were dont need to ssh into it for a few quick commands
- ran `D1-H710` command, and after that issued a `reboot` then pulled the plug

7. boot back again into linux and set the sas id

- `sudo su -` then `setsas XXXXXXXXX`
- `flashboot /root/Bootloaders/x64sas2.rom` to get UEFI and BIOS boot
  - it means access to all your HDD when you boot.
- all is well!

```
LSI Corporation SASZ Flash Utility
Version 20.00.00.00 (2014.09.18)
Copyright (c) 2008-2014 LSI Corporation. All rights reserved
Adapter Selected is a LSI SAS: SAS2308_2(D1)
Controller Number
Controller PCI Address
SAS Address
NUDATA Version (Default)
NUDATA Version (Persistent) Firmware Product ID
Firmware Version
NUDATA Vendor
NUDATA Product ID
BIOS Version
UEFI BSD Version
FCODE Version
Board Name
Board Assembly
Board Tracer Number
: 0
: SAS2308_2(D1)
: 00:02:00:00 : 5c81f66-0-e341-a700
: 14.01.00.06
: 14.01.00.06
: 0x2214 (IT)
: 20.00.07.00
: LSI
: SAS9207-81
: N/A
: N/A
: N/A
: SAS9207-8i
: N/A
: N/A
Finished Processing Commands Successfully.
Exiting SASZFlash. root@debian:"#
```

8. reenabled virualization technology in processor settings in bios
