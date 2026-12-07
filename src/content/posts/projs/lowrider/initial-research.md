---
title: Initial Research of LowRider 3
date: '2021-11-07'
summary: is to take on 4x8 sheets when needed, if not will stick with 4x2 or 4x4 table - make the table expandable in the y direction - adjustable belt for y-axis to take on 4x2, 4x4, or 4x8…
section: projs
draft: false
lastmod: '2023-02-18'
workshopTopics:
- CNC
legacyPath: /projs/lowrider/initial-research.html
---

![inspiration picture](../../../../assets/legacy/2023-01-02-06-13-55.webp)

## Goals

- is to take on 4x8 sheets when needed, if not will stick with 4x2 or 4x4 table
- make the table expandable in the y direction
- adjustable belt for y-axis to take on 4x2, 4x4, or 4x8 configurations
- disasemble into small parts, take no floor space when not in use

## Design Modifications

- Y-axis the the expandable axis
- ![Something like this](../../../../assets/legacy/2022-05-25-05-25-33.webp)

### Dual Carriage (IDEX)

- [design from V1 engineering forum](https://forum.v1engineering.com/t/outdoor-idex-build/34567/109)
- Useful for multiple bits

## Collapsible Supporting Table

- [Design inspiration from forum](https://forum.v1e.com/t/portable-lowrider-in-annapolis/27500)
  * ![basic frame](../../../../assets/legacy/2023-02-18-05-04-08.webp)
  * ![setup 1](../../../../assets/legacy/2023-02-18-05-04-17.webp)
  * ![setup 2](../../../../assets/legacy/2023-02-18-05-04-28.webp)
  * ![setup 3](../../../../assets/legacy/2023-02-18-05-04-48.webp)
  * ![setup 3](../../../../assets/legacy/2023-02-18-05-04-58.webp)

- minimal floor space for 4x8 sheet
  - https://youtu.be/oSTO3ugrU6Y
  - breakdown of [design in video](https://youtu.be/oSTO3ugrU6Y?t=128)
  - here is the [design file](https://forum.v1engineering.com/t/portable-lowrider-in-annapolis/27500)
- Sits on sawhorses for the full 4x8
- Laminated plywood for strength
  - ![Laminated](../../../../assets/legacy/2022-05-24-06-24-04.webp)
  - ![side view](../../../../assets/legacy/2022-05-24-06-24-20.webp)
  - ![assembled](../../../../assets/legacy/2022-05-24-06-24-49.webp)
- unistrut for railing
  - use 1.5", the narrower 3/4" was [not recommended](https://forum.v1engineering.com/t/portable-lowrider-in-annapolis/27500/42?u=dacrazyazn) by og designer
- use modular furniture clips to hold parts together
  - [something like this](https://www.amazon.com/dp/B01M9DV5QI/ref=sspa_dk_detail_2?psc=1&pd_rd_i=B01M9DV5QI&pd_rd_w=mxYBx&pf_rd_p=33c4e3fc-b90b-44ce-8b60-9caf530f918e&pd_rd_wg=aQyOj&pf_rd_r=C57TP2T5Y08Z2Y7GRY1N&pd_rd_r=d164a8b7-882a-454d-a60c-ed077e15a9b9&s=furniture&smid=A149ZLZF3DKBZC&spLa=ZW5jcnlwdGVkUXVhbGlmaWVyPUFDSUw5RkNDQzdIN1AmZW5jcnlwdGVkSWQ9QTA4MjYwMTAyWExPNUNSSDYyMzYwJmVuY3J5cHRlZEFkSWQ9QTAyNzk0NTUzSTRSTVc2VElSUEVMJndpZGdldE5hbWU9c3BfZGV0YWlsX3RoZW1hdGljJmFjdGlvbj1jbGlja1JlZGlyZWN0JmRvTm90TG9nQ2xpY2s9dHJ1ZQ==)
- tensioner design
  - note that the Lowrider3 has a different belt system than Lowrider2
    - reconsider table design
  - ![look at belt, it is on the table](../../../../assets/legacy/2022-05-25-06-22-21.webp)

## Laser Mounting

- Use diode laser attachment

## Parts

### Electronics

- enclosure
  - something like ![this](../../../../assets/legacy/2023-02-18-05-10-05.webp)
    - [link here](https://www.printables.com/model/277219-lowrider-3-cnc-control-box-case-for-btt-skr-14-tur)
    - [original post here](https://forum.v1e.com/t/lowrider-3-cnc-control-box-case-for-btt-skr-1-4-turbo-board-raspberry-pi-4b-and-btt-tft35-e3-touchscreen-v1-3-5/34479)
- reuse old parts?
  - got some NEMA 17 motors on hand
- auto squaring is necessary for a modular table like this
- 5 driver board - min

## Mods

- [Look at IDEX mode](https://forum.v1e.com/t/outdoor-idex-build/34567)

---

## Logs

### Sun 01/15/2023

- 07:42 Looking at Controller board for IDEX configuration
  - [ ]: (A) BTT octopus - https://www.aliexpress.us/item/3256802425339653.html?spm=a2g0o.productlist.main.1.93fc2e4b9ZGMTW&algo_pvid=cea16225-e20d-48c3-b5a6-9fc1759a6e80&algo_exp_id=cea16225-e20d-48c3-b5a6-9fc1759a6e80-0&pdp_ext_f=%7B%22sku_id%22%3A%2212000028952522477%22%7D&pdp_npi=2%40dis%21USD%2171.31%2166.32%21%21%21%21%21%4021021a7216737927952105720d06c1%2112000028952522477%21sea&curPageLogUid=QoKuuXOZLeow +lowrider
    - [ ]: Choose between UART 2209 or 2209? +lowrider - read here - https://3dwork.io/en/tmc-drivers/#:~:text=Differences%20between%20TMC2208%20and%20TMC2209,-The%20TMC2208%20drivers&text=The%20TMC2209%20drivers%20have%20lower,StallGuard4%2C%20fully%20optimized%20for%20StealthChop2.
