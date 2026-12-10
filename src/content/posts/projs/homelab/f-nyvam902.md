---
title: "Setting up Proxmox on R720"
date: 2022-06-05
lastmod: 2023-08-31
summary: "Plan is to have server run Proxmox, with TrueNAS - TrueNAS will get HDD passthrough, hence Flash IT Mode Firmware to H710P - all proxmox and its - Get HW - DVD caddy and an old SSD for…"
section: projs
tags: ["nvme","install"]
projectTopics: ["homelab"]
legacyPath: "/projs/homelab/f-nyvam902.html"
brainId: "54uy1dkj"
---

- Plan is to have server run Proxmox, with TrueNAS
  - TrueNAS will get HDD passthrough, hence [Flash IT Mode Firmware to H710P](/posts/projs/homelab/f-uz9an5uk/)
  - all proxmox and its
- Get HW
  - [DVD caddy and an old SSD for Proxmox](https://www.amazon.com/dp/B075846MD2?psc=1&ref=ppx_yo2ov_dt_b_product_details)
    - use this, because r720 cannot boot into a PCIe NVMe drive
  - [NVMe to PCI2 adapter](https://www.amazon.com/dp/B07JJTVGZM?psc=1&ref=ppx_yo2ov_dt_b_product_details)
  - [Samsung 1tb NVMe](https://www.amazon.com/dp/B07MFZY2F2?ref=ppx_yo2ov_dt_b_product_details&th=1)
    - for all VM
  - [GPU Powercable for nVidia card](https://www.amazon.com/dp/B0896TSRLN?psc=1&ref=ppx_yo2ov_dt_b_product_details)
- relatively simple installation of proxmox
  - plug in USB with latest proxmox ISO
  - boot up and select boot device with use UEFI boot
  - install, follow prompts. pretty straightforward prompts
    - I setup mine with static IP
- wont be able to boot directly into NVMe PCIe
  - possible alternatives - use clover, or change DVD drive to ssd bay
- [Super Helper post to get started with Proxmox](https://forum.proxmox.com/threads/proxmox-beginner-tutorial-how-to-set-up-your-first-virtual-machine-on-a-secondary-hard-disk.59559/)
- enabled GPU Passthrough
  - changed `/etc/default/grup` to have the following line
    - `GRUB_CMDLINE_LINUX_DEFAULT="quiet intel_iommu=on"`
      - This was later updated to `"quiet intel_iommu=on iommu=pt pci=noaer initcall_backlist=sysfb_init` to help
        resolve pass two differen nvidia cards into two different VM
    - then run `update-grub`
  - edited `/etc/modprobe.d/vfio.conf`
    ```
    options vfio-pci ids=<add all your device ids here separated by commas
    ```
  - added to `/etc/modules`
    ```
    vfio
    vfio_iommu_type1
    vfio_pci
    vfio_virqfd
    ```
    - ran `update-initramfs -u -k all`
    - then `reboot`
  - when adding a new VM, have the following settings
    - BIOS settings
      - `q35` for machine type
      - `ovmf` for boot type
    - Add PCIE hardware.. pick your GPU from list
  - debugging why its not working, look at these files and settings
    - `cat /etc/default/grub`
    - `cat /etc/modules`
    - `lsmod | grep vfio`
    - `cat /proc/cmdline`
    - `dmesg | grep -E 'IOMMU|DMAR'`
    - `find /sys/kernel/iommu_groups/ -type l`
    - `lspci`

## Checklist to

- [ ] enabling updates
  - by updating source list for debian, were using proxmox 7 and it is based off of Debian Bulleye
    - `deb http://download.proxmox.com/debian/pve bullseye pve-no-subscription`
    - NOTE: to update this, if you are using any other version other than 7.x.x
  - comment out enterprise apt source in `/etc/apt/sources.list.d/pve-enterprise.list`
    - prevent updating issues
  - run `apt update`, `apt dist-upgrade`, `reboot`
  - this will get proxmox updated using all the new sources
- [ ] optional. configure storage, and run `fdisk /dev/sdXXX` to clear out the disks that are avail
  - were gonna pass HDD to TrueNAS, so we'll only have one drive. that is the Samsung 1Tb drive for all the OS
- update DNS in `/etc/resolve.conf` to point to home server DNS

```
root@beast:~# cat /etc/resolv.conf
search nameserver
nameserver 192.0.2.1
nameserver 127.0.0.1
root@beast:~#
```

- [ ] plug in dummy HDMI
- [ ] Disable secured boot
- [ ] enable IOMMU - for GPU passthrough

## Installing Windows

- reinstalled windows, for a main dev machine. mainly fusion 360
  - install without a problem, keys things to remember to setup from the GET GO is UEFI + without UEFI, Q35 machine. We wont able to do GPU passthrough
    ![Windows11 settings](../../../../assets/brain/587d137d-566b-4e86-b0ba-746cf6140d57.png)


## Backup and Restore Proxmox
NOTE: this can only be done on the same hardware!!!!

1. [Mount UBS Drive for Proxmox Backup · GitHub](https://gist.github.com/kstevenson722/f90e9f09ac40da8ab7e9e2fb10573581)
  a. Formatted the entire disk with `mkfs.ext4 /dev/sdb` for the entire disk, and not just the
  partition
2. backup and restore script [GitHub - huynle/proxmox-stuff: This is a collection of stuff that I wrote for Proxmox.](https://github.com/huynle/proxmox-stuff)
3. setup monthly cronjob, by putting the script in `/etc/cron.monthly/`

![image](../../../../assets/brain/1499557a-f5d9-4eaf-9268-1dd278a58eea.png "proof")

## Troubleshoot

- lose qemu guest agent and network connectivity after a little time with PCI Nvidia card added
  - most likely a kernel and nvidia firmware compatibility issue - [look here](https://forum.proxmox.com/threads/problems-after-upgrade-to-7-2-guest-agent-not-running-no-network-when-pci-passthrough-is-enabled.109013/)
