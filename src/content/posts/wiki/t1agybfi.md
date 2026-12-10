---
title: "Yaesu FT-857D Custom Bluetooth/USB Module"
date: 2024-09-29
lastmod: 2024-12-16
summary: "Trying to use the HC-06 as the module for CAT control - proof of concept Able to get FLRig, and WSJTX working on Laptop/linux Cannot get Chirp to work, getting error when connecting"
section: wiki
tags: ["yaesu","mods","radio","bluetooth","cat","digipi"]
projectTopics: ["ham radio"]
legacyPath: "/t1agybfi.html"
brainId: "gdng76zt"
---

- Trying to use the HC-06 as the module for CAT control - proof of concept
  * Able to get FLRig, and WSJTX working on Laptop/linux
  * Cannot get Chirp to work, getting error when connecting


## Daily Operation
- search function (Smart Search) -> write to memory -> use memory


## Using JDY-67 SSP and Audio bluetooth Module
- JDY-67 Bluetooth Module
- BT401 Bluetooth Module


## Digital Mode
- Android FT8 Software [FT8CN](https://github.com/N0BOY/FT8CN/releases) - Download and install apk
- Setting it up for FT8 on WSJTX - https://km1ndy.com/how-to-program-yaesu-ft857d-for-ft8-and-wsjtx/
  * youtube for yaesu ft857 digital mode - https://www.youtube.com/watch?v=zVUVYwo0Eh0

## Possible mods
- adding waterfall display using SDR - https://toobnix.org/w/qkkH3wsSNC4cGT4Sccsaj4
  * getting Panadapter for SDR antenna switch - https://www.youtube.com/watch?v=jKqXBvsrGsI
    + Also look into MX-S1 SDR Switch
  * RX on SDRUno via SDRPlay (proprietary hardware that works with SDRUno)
  * TX on SDRUno (many other SDR software out there) -> OmniRig (rig controller interface) -> Rig
    + Omnirig - https://www.dxatlas.com/omnirig/
- using flrig to get waterfall display? https://hamradiooutsidethebox.ca/2024/09/12/a-poor-hams-panadapter/
  * Uses QRP-lab QMX which has a usbc output and an embedded SDR radio
- Panadapter for Ham Radio


## Antenna Setup
- Off center end fed antenna - multiband antenna
- [inverted L endfed antenna](https://www.youtube.com/watch?v=vuFlEzgxw_A)
- [Off Center Fed Dipole Notes - Palomar Engineers®](https://palomar-engineers.com/tech-support/tech-topics/antenna-notes/off-center-fed-dipole-notes)
- vertical antenna - whip - good for on the go
- [40m off center fed dipole homebrew - Google Search](https://www.google.com/imgres?imgurl=https%3A%2F%2Fwww.dj0ip.de%2Fs%2Fcc_images%2Fcache_2437512008.jpg%3Ft%3D1368069194&tbnid=XNPhJ4k9WhBv2M&vet=1&imgrefurl=https%3A%2F%2Fwww.dj0ip.de%2Foff-center-fed-dipole%2F40m-ocf%2Fversion-4%2F&docid=41P2O6HGg_Q2WM&w=673&h=408&kgs=643d3f06006e40e9#vhid=Omr69y13v8JTKM&vssid=mosaic)

---
## Logs
### Sat 11/02/2024
- started working

### Sun 11/03/2024
- want serial multiplexer to use USB and bluetooth to control rig
  * could hardware or software multiplexer
  * arduino library [serialMux](https://www.ardu-badge.com/serialMux)
### Mon 11/25/2024
- got BT401 Bluetooth Module working with bluetooth
  * Still have issue getting audio via bluetooth once in awhile, not a consistent error
  * but using the USB sound card feature of the bt401 and hardwire usb cable via an FTDI chip to
  get connected to wsjtx. For some reason, `flrig` and `fldigi` are not working
