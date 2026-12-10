---
title: "Mini-After Sherpa Toolhead"
date: 2021-11-07
lastmod: 2023-01-05
summary: "The Extruder + Sherpa-Mini-Extruder + lightweight, easy to service extruder"
section: projs
workshopTopics: ["3D Printers"]
legacyPath: "/projs/3d-printers/voron-0.1/new-toolhead.html"
brainId: "eaclnc9v"
---

The Extruder
+ [Sherpa-Mini-Extruder](https://github.com/Annex-Engineering/Sherpa_Mini-Extruder)
  + lightweight, easy to service extruder


The bottom part
+ [Sherpa mini mount](https://cults3d.com/en/3d-model/tool/voron-0-sherpa-mini-mount)
  + looks like we can have various thickness of the hotend fan with this design
    + Allow for update for 24v fan?
+ [Mini-AfterSherpa](https://github.com/KurioHonoo/Mini-AfterSherpa)
  + looks like the mini-afterburner. just chopped off, should be completely compatible with all mini-afterburner fans


When printing the Mini-Sherpa make sure you set all the correct slicing parameters. First print came out weak..

---

# Tasks
## Toolheads
+ Dragon:
  + [x] Dragon(fly) Initial Release
+ Groove-mount V6:
  + [x] Supported (not yet tested)
+ Mosquito/NF Crazy:
  + [x] Supported. An alternative for the Voron 0.0 style toolhead mount is available from [smallboi here](https://www.thingiverse.com/thing:4977800)
+ Threaded-mount V6/Revo?:
  + [ ] Not started yet, but supported by [smallboi's version](https://www.thingiverse.com/thing:4977800)

## Extruders
 + Sherpa Mini:
   + [x] Supported (in theory)
   + [x] Verified (in practice)
 + Sailfin:
   + [x] Supported (in theory)
   + [x] Verified (in practice)
 + PocketWatch v2:
   + [x] Reverse P2 Initial Release
     + [x] Fix filament path thin wall
     + [ ] Improve current mounting points
       + [ ] Visually
       + [ ] Structurally
 + Orbiter:
   + [ ] Not started yet
  + Jet-Pack:
    + [x] WIP/Planning
