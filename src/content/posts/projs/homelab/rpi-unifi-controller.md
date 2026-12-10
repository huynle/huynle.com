---
title: "Raspberry Pi Unifi Controler"
date: 2022-06-11
summary: "Run this to install unifi and pi-hole + wget \"https://github.com/SmokingCrop/UniFi/raw/master/install-unifi-pihole-English.sh\" -O install-unifi-pihole.sh && chmod +x…"
section: projs
tags: ["unifi","pihole","dns-server","home-network"]
projectTopics: ["homelab"]
legacyPath: "/projs/homelab/rpi-unifi-controller.html"
brainId: "bcjc330n"
---

# Bastion Host

## Installing Unifi
+ Run this to install unifi and pi-hole
  + `wget "https://github.com/SmokingCrop/UniFi/raw/master/install-unifi-pihole-English.sh" -O install-unifi-pihole.sh && chmod +x install-unifi-pihole.sh && ./install-unifi-pihole.sh`

## Setting up PiHole
https://nuxx.net/blog/2020/12/01/pi-hole-and-pivpn-with-ubiquiti-unifi/

## Setting up backup
+ used autofs to get `/mnt/data/lab/backup` directory mounted
  + used `crontab` for backing up Using Crontab to Schedule work
