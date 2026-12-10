---
title: "Thin Client with Rpi4"
date: 2022-06-14
lastmod: 2023-06-01
summary: "primary goal is to have remote development"
section: projs
projectTopics: ["homelab"]
legacyPath: "/projs/homelab/thinclient-with-rpi4.html"
brainId: "x1skzbgm"
---

# Setting up Proxmox

# Thin Client with Rpi4
+ primary goal is to have remote development


# Setting up Display Manager on Rpi4
+ no previous Display Manager installed

```sh
# Install general xserver
sudo apt-get install xserver-xorg
sudo apt-get install xinit

# Install LightDM packages
sudo apt-get install lxde-core lxterminal lxappearance

# remove some unnecessary stuff
sudo apt-get purge xscreensaver
```


Run the backup of the autostart script for LXDE
```sh
#Backup old system autostart file
sudo mv /etc/xdg/lxsession/LXDE/autostart /etc/xdg/lxsession/LXDE/autostart.bak
#Create new empty system autostart file
sudo touch /etc/xdg/lxsession/LXDE/autostart
```

+ run on each new "user" (VM machine)
```sh
# in [full name] prompt, give a clean description of the VM
# create password
sudo adduser <vm_machine_name_here>

#Create configuration directory and parents for the local user
mkdir -p ~/.config/lxsession/LXDE
#Copy the original system autostart as our new user autostart
cp /etc/xdg/lxsession/LXDE/autostart.bak ~/.config/lxsession/LXDE/autostart
```
