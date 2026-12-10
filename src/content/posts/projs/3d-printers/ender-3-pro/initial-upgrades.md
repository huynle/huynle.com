---
title: "Initial Upgrades"
date: 2022-03-14
lastmod: 2022-12-03
summary: "Track of things I've added to the Ender 3 V2 to make it work the way I want it to work."
section: projs
tags: ["3dprinter","upgrades"]
workshopTopics: ["3D Printers"]
legacyPath: "/projs/3d-printers/ender-3-pro/initial-upgrades.html"
brainId: "hbkegz8q"
---

Track of things I've added to the Ender 3 V2 to make it work the way I want it to work.


---

# Firmware
+ Upgraded to this firmware.
  + GitHub - Jyers/Marlin: Marlin is an optimized firmware for RepRap 3D printers based on the Arduino platform. | Many
  commercial 3D printers come with Marlin installed. Check with your vendor if you need source code for your specific
  machine. [this lin](https://github.com/Jyers/Marlin)
  + Used UBL with BL Touch 10x10

# Added Octopi
+ Allow for remote monitor
  + could use Octopi to be the 'host' and send instruction, but were gonna use it for remote monitoring
+ fixed under voltages with electrical tape - [The neverending undervoltage error: octoprint](https://www.reddit.com/r/octoprint/comments/j9sad8/the_neverending_undervoltage_error/)
+ decided on klipper and mailsail instead

# better fan?
+ [diplo](https://www.thingiverse.com/thing:4840016/files)

# Upgrade fillament holder
+ https://www.thingiverse.com/thing:3323206/files
+ https://www.thingiverse.com/thing:3544593/files

# Upgrade to touch for z calibration
+ auto bed leveling video
  + https://www.youtube.com/watch?v=TroPjdkSEOY&ab_channel=CHEP
  + [Explaination for UBL](https://www.youtube.com/watch?v=KA8URUR000Q)

+ Extra code to add in to start up
  + https://www.reddit.com/r/ender3v2/comments/mf3mwf/jyers_firmware_ubl_question/
  + Changed starting Gcode
  ```text
  ; Ender 3 Custom Start G-code
  G92 E0 ; Reset Extruder
  G28 ; Home all axes
  G29 A ; Activate UBL
  G29 L ; Load last used UBL mesh
  G29 J2 ; 3 point probe to tilt the mesh
  G1 Z2.0 F3000 ; Move Z Axis up little to prevent scratching of Heat Bed
  G1 X0.1 Y20 Z0.3 F5000.0 ; Move to start position
  G1 X0.1 Y200.0 Z0.3 F1500.0 E15 ; Draw the first line
  G1 X0.4 Y200.0 Z0.3 F5000.0 ; Move to side a little
  G1 X0.4 Y20 Z0.3 F1500.0 E30 ; Draw the second line
  G92 E0 ; Reset Extruder
  G1 Z2.0 F3000 ; Move Z Axis up little to prevent scratching of Heat Bed
  G1 X5 Y20 Z0.3 F5000.0 ; Move over to prevent blob squish
  ```
  + End G-code
  ```text
  G91 ;Relative positioning
  G1 E-2 F2700 ;Retract a bit
  G1 E-2 Z0.2 F2400 ;Retract and raise Z
  G1 X5 Y5 F3000 ;Wipe out
  G1 Z10 ;Raise Z more
  G90 ;Absolute positioning

  G1 X0 Y{machine_depth} ;Present print
  M106 S0 ;Turn-off fan
  M104 S0 ;Turn-off hotend
  M140 S0 ;Turn-off bed

  M84 X Y E ;Disable all steppers but Z
  ```

# Upgrade Fan to silent the run
Working next to the printer is pretty loud when it is running full force
+ [good video to watch](https://www.youtube.com/watch?v=ird74jGCH6k)
  + has good links to part list
  + has good 3d parts for fan upgrades
  + used hot glue for wire management

## Supplies
+ need one 40x10 for psu
+ need two 40x20 for hotend - could be 40x10 if keeping stock fans
+ need buck converters to get from 24v to 12v
