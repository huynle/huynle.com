---
title: "Voron 0.1 Mods"
date: 2021-11-07
lastmod: 2023-03-20
summary: "add raspberry pi camera + thinking of switching to hacked Wyze v2 for better night vision + added chamber temp sensor + ds18b20 sensor"
section: projs
workshopTopics: ["3D Printers"]
legacyPath: "/projs/3d-printers/voron-0.1/mods.html"
brainId: "fasn1lpt"
---

+ add raspberry pi camera
  + thinking of switching to hacked Wyze v2 for better night vision
+ added chamber temp sensor
  + ds18b20 sensor


# Adding Chamber Temperature Sensor
+ enable 1-wire interface - [look here](https://pinout.xyz/pinout/1_wire#:~:text=One%2Dwire%20is%20a%20single,line%20to%20%2Fboot%2Fconfig.)
  + using the default GPIO pin 4 from [this guide](https://www.circuitbasics.com/raspberry-pi-ds18b20-temperature-sensor-tutorial/)
  + added this to `/boot/config.txt` `dtoverlay=w1-gpio,gpiopin=4`, since using `sudo raspi-config` to enable the 1-wire
  interface did not work
    + had to manually disable 1-wire from `raspi-config` and manually add the `dtoverlay...` line. This is for RPI B+ 


## Add Neopixels
there is a dedicated pin on controller board. We can control it from the raspberry pi also, but
this is cleaner, and faster

1. chain the neopixels with data line
2. give power to it
3. connect data to neopixel pins
4. add your `printer.cfg` 
  ```ini
  [neopixel case_lights]
  ##  Chamber Lighting - In 5V-RGB Position
  pin: PA8
  chain_count: 10
  initial_RED: 0.0
  initial_GREEN: 0.0
  initial_BLUE: 0.0
  ```
5. add a macro to turn on and off the lights
  `SET_LED LED=neo RED=1 GREEN=0 BLUE=1` will turn all lights to purple
  `SET_LED LED=neo RED=1 GREEN=0 BLUE=0 INDEX=5 TRANSMIT=0` address LED 5, to be purple, but dont
  turn on the light yet.

![dedicated pin](../../../../../assets/brain/e18c0fa8-62b5-4767-acfe-d6f0bca6eb88.webp)

## Logs

### Sat 03/18/2023
+ 06:11 adding buttons to front face -- Klipper Gcode Buttons with Raspberry Pi GPIO
    + ![buttons connections](../../../../../assets/brain/b2b99739-dc44-4d9b-a7d3-399ad006eea8.webp)
    + Buttons are connected in order, from left to right on the front face
      + extruder - gpio18
      + heat bed - gpio23
      + extrude - gpio24
      + print - gpio16
      + play/pause - gpio20
      + stop - gpio21
