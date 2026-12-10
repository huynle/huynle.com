---
title: "Klipper Setup"
date: 2022-03-18
lastmod: 2024-11-17
summary: "Let's try klipper - Good resource here on Reddit - get config, follow compiling comment at the top of the config file, found in github src - get the Serial ID - ls /dev/serial/by-id/ -…"
section: projs
tags: ["klipper","setup","calibrate"]
workshopTopics: ["3D Printers"]
legacyPath: "/projs/3d-printers/klipper/klipper-setup.html"
brainId: "zeja83f4"
---

- Let's try klipper
  - [Good resource here on Reddit](https://www.reddit.com/r/klippers/comments/kj2h5r/stepbystep_guide_for_ender_3_v2_klipper_w_bltouch/)
  - get config, follow compiling comment at the top of the config file, found in github src
  - get the Serial ID - `ls /dev/serial/by-id/*`
    - put this ID in the config file
  - [Check out these macros](https://github.com/fl0r1s/klipper_config/blob/master/cr10/macros.cfg)

# Game Plan

1. Note the original Firmware - [Initial Upgrades](/posts/projs/3d-printers/ender-3-pro/initial-upgrades/)
2. Compile klipper and install on to controller board
3. Plug in USB, with RPi and set up `printer.cfg`
4. Slice using PrusaSlicer
5. Push the speed

# Setting Up Klipper

## Installing Klipper on Rpi

- Used rpi-imager to get Octoprint on to USB stick - for rp4 (load image from usb)
  - [OctoPrint.org - Download & Setup OctoPrint](https://octoprint.org/download/)
  - press `ctrl+shift+x` to open the advanced menu to set wifi and ssh for rpi
  - This is nice and quick, no need to get out the monitor and keyboard
- following instructions from [Installation - Klipper documentation](https://www.klipper3d.org/Installation.html)

## Setting up Klipper

For K8200

- configuration for RAMPS 1.4 on MEGA
  - ![RAMPS pinout](../../../../../assets/brain/a6523360-e4cc-4b41-9260-a65553f679e0.webp)
  - [Arduino Mega 2560 pinout](https://content.arduino.cc/assets/Pinout-Mega2560rev3_latest.pdf?_gl=1*1kn5kb5*_ga*MTMyODg3NzY4Ny4xNjQ3NTE3ODAw*_ga_NEXN8H46L5*MTY0NzUxNzc5OS4xLjEuMTY0NzUxNzgzNy4w)
- used configuration to get the pinout correct

Ender 3 Pro

- configuration for Creality Ender 4.2.2 board
- use `STEPPER_BUZZ STEPPER=stepper_x` to make sure the steppers are moving the the correct directions
  This command will move it in the positive, then negative direction

## Tune your PID

For heater bed and extruder. Make sure to run `SAVE_CONFIG` after

- `PID_CALIBRATE HEATER=heater_bed TARGET=100`
- `PID_CALIBRATE HEATER=extruder TARGET=245`

## PID Heated Bed Tuning

`PID_CALIBRATE HEATER=heater_bed TARGET 200`

## Calibrate X and Y Steppers with Rotation Distance

- Klipper Rotation Distance Calibrate for Stepper Motors

## Flow Calibration

- print hollow cube with one wall
  - wall thickness of nozzle size
- measure wall thickness after cube is cooled
  - compensate by adjust flow percentage

## Input Shaper Tuning

### with Accelerometer
see Setting up Raspberry Pi Pico with ADXL345 for Klipper Calibration

This should be done BEFORE pressure advanced Tunning.
Because outcome of this will affect pressure advanced tuning.
Tuning the printer to take out resonance at high speed, so we'll know the acceleration limit of our machine.
Could be done without Accelerometer.. but its more accurate with accel.

- hook up an accelerometer for crazy fast printing
- compile to rpi to take the accelerometer - [here](https://www.klipper3d.org/RPi_microcontroller.html)
  - run `ACCELEROMETER_QUERY` to check, if things are correctly hooked up
- run the resonance tests, for x and y axis.
  - using `TEST_RESONANCES AXIS=X` and `TEST_RESONANCES AXIS=Y`
    - when doing this, make sure the accelerometer is rigidly mounted
    - used nut to tied it to the bltouch on hotend for X
    - used kapton tape and a clip to hold it down to bed for Y axis
  - run the script to generate the png files
    - `~/klipper/scripts/calibrate_shaper.py /tmp/resonances_x_*.csv -o /tmp/shaper_calibrate_x.png`
    - `~/klipper/scripts/calibrate_shaper.py /tmp/resonances_y_*.csv -o /tmp/shaper_calibrate_y.png`
    - when executing these scripts suggested values are given

![Result for X](../../../../../assets/brain/8f9e86d5-013a-4695-aac4-67d071bf60c1.png)
![Result for Y](../../../../../assets/brain/74ef8900-54c2-432b-be00-b4caf49e1560.png)

```text
[input_shaper]
shaper_freq_x: 97
shaper_type_x: mzv
shaper_freq_y: 38
shaper_type_y: mzv
```

## Pressure Advanced Tune

adjusting flow around the corner

- [Pressure advance - Klipper documentation](https://www.klipper3d.org/Pressure_Advance.html#pressure-advance)
- do one print.. then follow video?
- 0.643 = 0+32.15mm\*0.020(bowden)

- **NOTE** check speed settings on your slicer. make sure it is fast at 100m/s. If this is not the case, check out the
  "time to cool" settings in the filament section. this could override the speed and slow down the print.

![Layer Time Goal](../../../../../assets/brain/870c3fab-7885-4d83-91ab-7dd4d18d017c.png)

## Square Corner Velocity (aka Jerk XY in OrcaSlicer)
- faster speed need lower corner velocity

# Bed Leveling

## Bed mesh with BL touch

- bl touch offset is calculated by

```text
# ================================================================================
# BLTouch Definition
# ================================================================================
[bltouch]
sensor_pin: ^PB1
control_pin: PB0
x_offset: -47
y_offset: -7
# ender3 v2
# z_offset: 1.32
# ender 3 pro
z_offset: 0.14
speed: 20
samples: 2
sample_retract_dist: 8.0

[safe_z_home]
home_xy_position: 164, 124
speed: 100
z_hop: 10
z_hop_speed: 100

# ================================================================================
# Look at https://github.com/Klipper3d/klipper/blob/master/docs/Bed_Mesh.md
[bed_mesh]
speed: 150
horizontal_move_z: 5
mesh_min: 10, 10
# mesh_max: 205, 205
# mesh_max: 245, 220
# using x_position_max-y_offset(bltouch) - 10(padding) = mesh_max for X
mesh_max: 193, 202
probe_count: 5,5
algorithm: bicubic
fade_start: 1
fade_end: 10
fade_target: 0

```

## Screw Tilt Adjust

use BL touch to determine how to bring bed back to level
use `G1 X<VAL> Y<VAL>` to get the BL touch to line up with the screws
then run `SCREWS_TILT_ADJUST`


## Camera
### Setting up the USB cam

- used logitech C920
  - `sudo v4l2-ctl --set-ctrl=focus_auto=0`
  - `sudo v4l2-ctl --set-ctrl=focus_absolute=32`
  - make it permanent with a script
    - https://blog.ktz.me/disable-autofocus-in-octoprint-with-a-logitech-c920-webcam/

### Setting up Legacy camera
- `sudo raspi-config` enable legacy camera


# Final Configuration

- Note that the file `printer.cfg` gets edited

# Macros

- [ender2 macros](https://github.com/albertogg/klipper-config/blob/97b36987ebfe697a084584e684897f2f1b13dea1/ender-3/printer.cfg#L194)

# Test Prints

- [Organizer](https://www.prusaprinters.org/prints/7643-various-size-stackable-resistor-storage-box/files)
