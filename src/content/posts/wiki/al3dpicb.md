---
title: "GNU Radio Companion"
date: 2024-11-06
lastmod: 2024-11-07
summary: "Explore GNU Radio Companion is a graphical interface for GNU Radio, enabling users to visually create and modify signal processing flows for tasks like filtering and modulation."
section: wiki
tags: ["radio","audio","analyzer"]
projectTopics: ["toolbox"]
legacyPath: "/al3dpicb.html"
brainId: "0q3lqibb"
---

GNU Radio Companion is a graphical user interface for GNU Radio, a software development toolkit
that provides signal processing blocks to implement software radios. GNU Radio Companion allows
users to create and modify flow graphs, which are visual representations of signal processing
systems. These flow graphs can be used to implement a wide variety of signal processing tasks, such
as filtering, modulation, and demodulation. GNU Radio Companion also includes a number of built-in
tools for debugging and analyzing flow graphs.

---
## Logs
### Wed 11/06/2024
- installed gnu radio companion
  * using this to test audio, bluetooth sound quality, specifically JDY-67 Bluetooth Module
  * install `sudo dnf install qt5pas-devel` to run generate c++ code
- in the folder where the code is generated
  * `cd build && cmake ..`
