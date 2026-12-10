---
title: "Secondary MCU for AXDL"
date: 2021-11-07
lastmod: 2023-02-09
summary: "initial plan - - found out that the attiny85 is not a supported device in klipper. - using atmega328p dev board instead"
section: projs
workshopTopics: ["3D Printers"]
legacyPath: "/projs/3d-printers/klipper/second-mcu-adxl.html"
brainId: "5jawtqwz"
---

- initial plan
  - ![left - ADXL, middle - digispark attiny85, right - voltage regulator](../../../../../assets/brain/63132095-77ad-4a48-b35d-420c63e91240.webp)
  - found out that the attiny85 is not a supported device in klipper.
    - using atmega328p dev board instead

# Flashed Klipper Firmware on Arduino Nano

- `make menuconfig`
  - disabled low level config
  - pulled down the compiled file, named the file `firmware.hex`
- had `avrdude` from platformio

```
$ ~/.platformio/packages/tool-avrdude/avrdude -v -p atmega328p -C
$HOME/.platformio/packages/tool-avrdude/avrdude.conf -c arduino -b 57600 -D -P /dev/ttyUSB0 -U
flash:w:firmware.hex:i
```

# Using Arduino Nano Atmega328P

- ![Pinout for Nano Atmega328P](../../../../../assets/brain/443b8db7-388a-40a1-8b24-06ebbd020e2a.webp)
- adxl345 - this on has on board voltage regulator
- adxl is using could be using SPI or I2C

  - some boards are forced into i2c mode with a pull-down resistor.
  - klipper works with SPI.. our board is SPI

- SPI needs the following pins

| Arduino Pin | Arduino Pin Name                                 | ADXL345 Pin |
| ----------- | ------------------------------------------------ | ----------- |
| 3V3         |                                                  | VCC         |
| 10          | PB2 (actual name in printf.cfg)                  | CS          |
| 12          | MOSI                                             | SDO         |
| 11          | MISO (Remember, data line.. master IN slave out) | SDA         |
| 13          |                                                  | SCL         |

- looked at klipper [source code](https://github.com/Klipper3d/klipper/blob/02d5f9754fc7f9e493c8bc5a6418e2a9ea9d7ae1/src/avr/spi.c#:~:text=%23if%20CONFIG_MACH_atmega168,%23endif)
  - ping for nano should be called just "spi"

final configuration is

```
[mcu adxl]
serial: /dev/serial/by-id/usb-1a86_USB2.0-Serial-if00-port0

[adxl345]
cs_pin: adxl:PB2
spi_bus: spi
axes_map: x,z,y

[resonance_tester]
accel_chip: adxl345
probe_points:
    60, 60, 20
##
```

- Final product
  ![front](../../../../../assets/brain/024bf0a3-0723-4193-ba87-9721c7586c8f.webp)
  ![Back](../../../../../assets/brain/13a9b1fa-cbbe-4523-a987-ee9cd0277d0d.webp)

# Things to note for reference

- Compare with Pi Pico
  - ![Pinout for reference](../../../../../assets/brain/6e752037-7493-40ef-82f3-7c999a4ba175.png)
    | ADXL345 pin | RPi Pico pin name | spi0a | spi0b | spi0c | spi1a | spi1b |
    |-------------|-------------------|---------|----------|-----------|-----------|-----------|
    | GND | GND | 38 | 38 | 38 | 38 | 38 |
    | CS | CSn | 2 (GP1) | 7 (GP5) | 22 (GP17) | 12 (GP9) | 17 (GP13) |
    | SDO | SPI RX | 1 (GP0) | 6 (GP4) | 21 (GP16) | 11 (GP8) | 16 (GP12) |
    | SDA | SPI TX | 5 (GP3) | 10 (GP7) | 25 (GP19) | 15 (GP11) | 20 (GP15) |
    | SCL | SPI SCK | 4 (GP2) | 9 (GP6) | 24 (GP18) | 14 (GP10) | 19 (GP14) |

---

# Logs

## Thu 05/19/2022

- 05:06 Using PlatformIO
  - Trying to use pio core to find Tiny85 to do do a test upload
    - had pyenv version, but removed it since it was old
    - had prebuilt binary sitting in .local/bin - removed it, because it was old
    - installed using brew, which will be easier to keep up with new versions, `brew install platformio`
  - digispark attiny85 wont work, we'll be using atmega328p 16mhz i have laying around
  - ultimately, were looking to use klipper to compile, but need a way to push it to the MCU
- 06:01 ultimately

## Sat 05/21/2022

- 10:48 Completed.
