---
title: "Voron 0.1 Main Page"
date: 2021-11-07
lastmod: 2023-05-08
summary: "Documentation for all Voron 0.1 related posts"
section: projs
workshopTopics: ["3D Printers"]
legacyPath: "/projs/3d-printers/voron-0.1.html"
brainId: "8upn3h5p"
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

  1. `make menuconfig` - ![for board firmware](../../../../assets/brain/e56f0b73-214d-4d1d-8369-bdf9d92a02a6.png)

  - get `~/klipper/out/klipper.bin` file and write as `firmware.bin` to
    sdcard

  2. ![this is the error](../../../../assets/brain/7e39de51-50db-4c28-91dd-2156f26a4f08.png)
     since we are using the rpi as another mcu to measure chamber temp, we need
     to `flash` the rpi for `klipper_host_mcu`
     these are the lines in questions

  ```ini
  [mcu rpi]
  serial: /tmp/klipper_host_mcu
  ```

  `make menuconfig` again, and this time change to `linux process`

  ![for linux process](../../../../assets/brain/c0a10a6c-20fe-4e35-a271-1c5fe2dada07.png)

  ```sh
  sudo service klipper stop
  make flash
  sudo service klipper start
  ```

### Thu 02/16/2023
+ [ ]: 2023-02-16 06:09 Use a small screen for Voron for preheating +voron
  +weekend-project
