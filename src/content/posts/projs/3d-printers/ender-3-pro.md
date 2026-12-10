---
title: "Ender 3 Pro 3D Printer"
date: 2024-05-16
summary: "Need this 3d printer to be a tool. No more tinkering."
section: projs
workshopTopics: ["3D Printers"]
legacyPath: "/projs/3d-printers/ender-3-pro.html"
brainId: "wdfpkajo"
---

I bought the Velleman K8200 3D Printer back in 2014 for tinkering and getting my feet wet into the 3D printing world.
Since then I learned lots about 3D printing, specificially construction, firmware, and its electronics. Now, the K8200 works,
but not consistent as I would like it to be. Since I'm looking to start the Teardrop Trailer soon, I decided I wanted a 3D
printer to just work. Set a print, and let it run. So, this is the start of the Ender 3 V2.

Ender Pro Board is V.4.2.2, the same board as the Ender3V2 (except with noisy driver)
![picture](../../../../assets/brain/8dcf399c-c021-4512-b019-037582187fc7.png)

---

## Logs

### Sat 12/03/2022

- 10:20 Had a problem upgrade klipper/mainsail and such. had to recompile
  `make menuconfig`
  ![menuconfig](../../../../assets/brain/6c2261ca-187e-4ec8-be5f-4c013cce250d.png)

  run `make`, and grab `klipper.bin` into sdcard as `firmware.bin`

- 11:23 Could not get this configuration to build on raspberry pi zero, which
  is the board that is controlling the ender3. so ended up using the same
  configuration to build the firmware on the raspberry pi 3b

- 11:52 Trying out `https://github.com/th33xitus/kiauh.git` to recover
  if this works.. then lets keep using this script
  1. uninstalled klipper, and reinstalling it

### Sun 12/04/2022

- 04:51 Successfully used `kiauh` to install klipper with `python3`, python2
  did not work
- 07:15 Issue was here.. with `adxl` and `mcu`. This was enabled awhile ago to
  get the adxl to work. had to comment out to get it to run again.
  ![updated config, this this back on when need to use adxl](../../../../assets/brain/0e418011-7d82-4482-9601-db27933fa3c1.png)
- 14:05 Fixed some of the `moonraker` issues
  - need to look more into the configurations folder. and how things are being
    migrated to `~/printer_data` - read more [here](https://github.com/Arksine/moonraker/blob/master/docs/installation.md)
  - for now, things are all working again

### Sat 12/10/2022
- 06:53 Problem with temperature spikes of the extruder, it turns out that the
  thermistor was shorting when the printer was moving around. ![teflon tube
broke causing the short](../../../../assets/brain/a672a55b-05d0-4e58-9f63-74ebe154bafc.webp)
### Sun 02/19/2023
+ 05:03 Updated so that raspberry pi zero sits inside metal enclosure with 24v->5v converter.
+ The problem now is that, i would have to leave the Ender3 fan humming if i wanted to get access to klipper screen.
### Mon 02/27/2023
+ [ ]: 2023-02-27 04:58 Make a relay circut to cut off power to main board for +Ender3 @morning
+ 06:42 printing horizontal power supply for Ender3, and fansilencer.
+ 06:50 there is a CoreXY conversion for Ender3 - [here on printables](https://www.printables.com/model/254732-ender-3-v2-corexy-v13)
### Thu 05/16/2024
- gonna try to add a direct drive, in order to print TPU for a Supernote Nomad case
  * Options: 
    + [thingiverse](https://www.thingiverse.com/thing:3816051)
    + [all metal bracket](https://www.amazon.com/gp/product/B09KG8MMQ2/ref=ewc_pr_img_1?smid=A1KV0TB4B246Q1&psc=1)
    + [from creality](https://www.amazon.com/Creality-Extruder-Upgrade-Assembled-Carriage/dp/B08NZQJD4V/ref=pd_ci_mcx_pspc_dp_d_2_t_3?pd_rd_w=BqZPa&content-id=amzn1.sym.568f3b6b-5aad-4bfd-98ee-d827f03151e4&pf_rd_p=568f3b6b-5aad-4bfd-98ee-d827f03151e4&pf_rd_r=KCAJNX06HQVZGGKWA2FE&pd_rd_wg=GEdfl&pd_rd_r=d8aff1c7-4d1a-43c4-b585-53ecba6447ed&pd_rd_i=B08NZQJD4V)
