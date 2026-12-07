---
title: Voron 0.1 Main Page
date: '2021-11-07'
summary: Documentation for all Voron 0.1 related posts
section: projs
draft: false
lastmod: '2023-05-08'
workshopTopics:
- 3D Printers
legacyPath: /projs/3d-printers/voron-0.1.html
---

Documentation for all Voron 0.1 related posts

## For the future

- ADXL accel with Arduino as secondary MCU for measuring resonance

---

## Logs

### Thu 04/28/2022

- 06:31 run pressure advance test at speed, setting accel to 10000mm/s2 and updated corner velocity to 5m/s from the
  default
- 06:34 print turned out very well

### Sat 12/03/2022

- 10:11 Updated and things got out of wack

  1. `make menuconfig` - ![for board firmware](../../../../assets/legacy/2022-12-03-10-11-41.png)

  - get `~/klipper/out/klipper.bin` file and write as `firmware.bin` to
    sdcard

  2. ![this is the error](../../../../assets/legacy/2022-12-04-07-01-34.png)
     since we are using the rpi as another mcu to measure chamber temp, we need
     to `flash` the rpi for `klipper_host_mcu`
     these are the lines in questions

  ```ini
  [mcu rpi]
  serial: /tmp/klipper_host_mcu
  ```

  `make menuconfig` again, and this time change to `linux process`

  ![for linux process](../../../../assets/legacy/2022-12-03-10-20-21.png)

  ```sh
  sudo service klipper stop
  make flash
  sudo service klipper start
  ```

### Thu 02/16/2023
+ [ ]: 2023-02-16 06:09 Use a small screen for Voron for preheating +voron
  +weekend-project
