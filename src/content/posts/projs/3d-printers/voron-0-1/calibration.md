---
title: "Voron 0.1 Calibration"
date: 2021-11-07
lastmod: 2023-02-09
summary: "Figure out your max volumetric flow rate for the extruder that you have - Dragon HF is documented at up to 60mm3/s - but im sticking to 30 mm3/s - figure out the max acceleration and…"
section: projs
workshopTopics: ["3D Printers"]
legacyPath: "/projs/3d-printers/voron-0.1/calibration.html"
brainId: "3nh005zu"
---

Using SuperSlicer

![Screenshot](../../../../../assets/brain/ae9d854b-0d2e-4f26-abe0-f5ce2cbe00b9.png)

# Filament First

![SuperSlicer Calibration Menu](../../../../../assets/brain/68d37874-f359-44b3-bf68-e9f276427c3c.png)

- Figure out your max volumetric flow rate for the extruder that you have
  - Dragon HF is documented at up to 60mm3/s - but im sticking to 30 mm3/s
- figure out the max acceleration and speed that you would like to operate at
  - 10000mm/s2 for accel in x and y
  - 800 mm/s for velocity
- set printer physical limit in Slicer
  - this will help get an accurate time estimate
- make sure the 'very short layer time' speed limit is not set, or else this will limit your print speed
  ![very short layer time speed limit](../../../../../assets/brain/be41eaa6-4f62-49b6-920e-1ec59afa3a03.png)
- start your calibration

## Flow Calibration

- need to run this at all desire height

## Temperature Calibration

- make sure to try to break to figure out the max

## Extruder Retraction

## Bridge Flow

# Find Speed Limit

- do filament calibration first
- plug in accel and run input shaper calibration

## Run Input shaper

- plug in accel
- run and pick recommended values
- set accel much lower than recommended

## Pressure Advance Calibration - at speed

- basically follow [this](https://www.klipper3d.org/Pressure_Advance.html)
  - instead of `SET_VELOCITY_LIMIT SQUARE_CORNER_VELOCITY=1 ACCEL=500` and `TUNING_TOWER COMMAND=SET_PRESSURE_ADVANCE PARAMETER=ADVANCE START=0 FACTOR=.005`
    - changed to `SET_VELOCITY_LIMIT SQUARE_CORNER_VELOCITY=5 ACCEL=10000` and `TUNING_TOWER COMMAND=SET_PRESSURE_ADVANCE PARAMETER=ADVANCE START=0 FACTOR=.005`

---

# Log

## Thu 05/19/2022

- 05:17 printing 20mm test cube at 2% infill
- 05:47 there are artifacts on the print itself.. need to calibration
