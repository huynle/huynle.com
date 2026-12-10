---
title: "Homelab"
date: 2023-06-01
summary: "A location for all my home automation projects, network testing and such."
section: projs
projectTopics: ["homelab"]
legacyPath: "/projs/homelab.html"
brainId: "wclj89j6"
---

A location for all my home automation projects, network testing and such.

+ [Flashing IT Mode to H710P](/posts/projs/homelab/f-uz9an5uk/)
+ [Setting up Proxmox on R720](/posts/projs/homelab/f-nyvam902/)

+ [Pi-Hole and DNS for local network](/posts/projs/homelab/l-80ht0a6x/)
  + all devices have automatic DNS server given from USG
  + all devices should be DHCPed, not static. only UGS and Pihole have static ip on the network

+ Unifi network setup
  + Homelab Unifi Firewall Rules

+ Highspeed 2.5gbps setup
  + [network card](https://www.amazon.com/TRENDnet-2-5Gase-T-Standard-Low-Profile-TEG-25GECTX/dp/B07SNQ2NQ1/ref=pd_day0fbt_img_sccl_1/139-5068406-6834255?pd_rd_w=Gxr76&content-id=amzn1.sym.c2062204-a945-491b-941c-359f18d6fec5&pf_rd_p=c2062204-a945-491b-941c-359f18d6fec5&pf_rd_r=T3ASB24YRQJCC9TQNXKB&pd_rd_wg=2iWKJ&pd_rd_r=35bbd4b1-1f43-4396-ade1-eaaea1b3f6e5&pd_rd_i=B07SNQ2NQ1&psc=1)
  + [SFP+ to Fiber](https://www.amazon.com/dp/B07JGV5G2M/ref=sspa_dk_detail_6?pd_rd_i=B07JGV5G2M&pd_rd_w=xKdDG&content-id=amzn1.sym.dd2c6db7-6626-466d-bf04-9570e69a7df0&pf_rd_p=dd2c6db7-6626-466d-bf04-9570e69a7df0&pf_rd_r=VXQZD42ETTJDYA3YQHDQ&pd_rd_wg=CCLmi&pd_rd_r=1f631b14-5600-4010-abde-8b0dce5195c5&s=electronics&sp_csd=d2lkZ2V0TmFtZT1zcF9kZXRhaWxfdGhlbWF0aWM&spLa=ZW5jcnlwdGVkUXVhbGlmaWVyPUEyTFg3SENOTlVCNUpLJmVuY3J5cHRlZElkPUExMDE4NTAzRFpJQUtPREROSDhKJmVuY3J5cHRlZEFkSWQ9QTA1MjUzNTkxRjhRVlVUVUhSTENHJndpZGdldE5hbWU9c3BfZGV0YWlsX3RoZW1hdGljJmFjdGlvbj1jbGlja1JlZGlyZWN0JmRvTm90TG9nQ2xpY2s9dHJ1ZQ&th=1) for connection between R720 and Switch
    + Need [SFP+ cable](https://www.amazon.com/dp/B06XCXVFG3/ref=sspa_dk_detail_1?pd_rd_i=B06XCXVFG3&pd_rd_w=BlH7p&content-id=amzn1.sym.88097cb9-5064-44ef-891b-abfacbc1c44b&pf_rd_p=88097cb9-5064-44ef-891b-abfacbc1c44b&pf_rd_r=WJ1GKH0D4B5QZ3XXHV0J&pd_rd_wg=BNDP9&pd_rd_r=cf2e960a-2329-4124-aef8-4ae6391259ec&s=electronics&sp_csd=d2lkZ2V0TmFtZT1zcF9kZXRhaWw&spLa=ZW5jcnlwdGVkUXVhbGlmaWVyPUExUlNPQTM1MFpOUk5FJmVuY3J5cHRlZElkPUExMDQwODE4UkYxQTRJSUNSQkUmZW5jcnlwdGVkQWRJZD1BMDc1MzU0ODJKNzVCWEExVzVYUEkmd2lkZ2V0TmFtZT1zcF9kZXRhaWwmYWN0aW9uPWNsaWNrUmVkaXJlY3QmZG9Ob3RMb2dDbGljaz10cnVl&th=1) to connect between server and switch
  + [SFP+ to RJ45](https://www.amazon.com/dp/B01KFBFL16/ref=twister_B0BCWXK2M3?_encoding=UTF8&th=1)
    + two of these, go from Unifi Switch to unmanaged 2.5TBASE switch
    + Switch [unmanaged](https://www.amazon.com/TRENDnet-2-5GBASE-T-Compatible-10-100-1000Mbps-TEG-S350/dp/B08XWK4HNT/ref=pd_bxgy_img_sccl_2/139-5068406-6834255?pd_rd_w=OyMUD&content-id=amzn1.sym.7f0cf323-50c6-49e3-b3f9-63546bb79c92&pf_rd_p=7f0cf323-50c6-49e3-b3f9-63546bb79c92&pf_rd_r=X32KM84SKQNY65WJ9JVZ&pd_rd_wg=MgNFR&pd_rd_r=0ad62074-789c-4184-be83-2481c0005e68&pd_rd_i=B08XWK4HNT&psc=1)


---
# Tasks
+ [ ]: 10gbe network setup at home for CAD work - Aruba s2500-24P might be the solution
+ [ ]: proxmox backup server setup to backup currenr R720 server - https://github.com/ayufan/pve-backup-server-dockerfiles

# Logs
