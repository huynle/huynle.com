---
title: "Kobo Reader Modifications with Koreader"
date: 2023-01-21
lastmod: 2023-12-12
summary: "Kobo Clara 2E: 300 ppi - random freeze issues - Koko Libra 2 - Kobo Sage - stylus support"
section: wiki
tags: ["kobo","reader","modification","hack","koreader"]
legacyPath: "/r-60vlyxpa.html"
brainId: "ue3mek3r"
---

Purchasing Options

- Kobo Clara 2E: 300 ppi - [random freeze issues](https://github.com/koreader/koreader/issues/9806)
- Koko Libra 2
- Kobo Sage - stylus support

Use NickelMenu mod to enable 3rd party software to run on reader. One of those
testing
software is KoReader. Integration Kobo lines of ereaders are fully supported ko NickelMenu and
Koreader.

## Optional

- back up your sd card -- Clone SD card Image

## Initial Research

### Koreader and Calibre Interaction

Questions to address:

- How to push books from Calibre over; Calibre is able to run an OPDS(Open Publication Distribution
  System) server locally (if enabled)
- Calibre Sync - able to wirelessly connect to device by acting as the service, and device would
  directly connect to it; default on port 9090

### Setup for Koreader and Calibre

Use Calibre directly on laptop or devmachine

- expose port `:8080` as for ODPS
- expose port `:8081` as for Web reader
- export port `:9090` for direct connection
  When setting this up on your system, remember your firewall settings! Depending on
  the system that you are on, your firewall settings might be different. It could be different based
  on the network that you are on, and whether it is trusted or not. And it could also be different
  depenging on the interface that you are connected to; e.g. wifi vs ethernet.

There are two ways people are trying to get highlights to work:

- Between different instances between koreaders - [koreader update v0.6.1.0 - beta syncing](https://www.mobileread.com/forums/showpost.php?p=3816259&postcount=40)
- Sync highlights back to Calibre
  - Trying out `koreader sync` plugin - sounds kinda promising

[how-to](https://web.archive.org/web/20221130174332/https://fictionbecomesfact.com/calibre-web-kobo-sync)
using - https://github.com/koreader/koreader-sync-server

Final route for some people is through Koreader, with OPDS Server in
Calibre-web It is a hassle free setup

### Process Highlights

Read koreader-highlights in a QT GUI - https://github.com/noembryo/KoHighlights/releases

Highlights can be read from any connected Koreader, just simply mount (if necessary) and tell the
GUI to scan the directory.

### File Sync

dropbox - https://www.dropbox.com/developers/apps
This integration is not working yet

**SSH is only avail on koko, kindle, and cervantes**
using ssh to install syncthing on koreader? scripts to help here - http://www.mobileread.mobi/forums/showthread.php?t=330426

When creating the syncthing folder, I am syncthing the entire `/mnt/onboard`
folder. This allows me to update `/mnt/onboard/.adds/koreader/plugins`
relatively fast.

`.adobe-digital-editions`, `.kobo` and `.kobo-images` are ignored in the
`.stignore` file

Folder Structure:

```sh
.
├── .adds
├── .adobe-digital-editions
├── Books
├── .kobo
├── .kobo-images
├── News
├── Screenshots
├── scripts
├── .stfolder
├── .stignore
└── Wikipedia
```

I already have a `~/docs` folder being synced, and this `koreader` is living
inside this docs folder as `~/docs/koreader`, because it is a syncthing folder
within a syncthing folder, it is best to have the upper level (`docs`) ignore
the `koreader` during sync. Doing it this way, make syncing faster.

### News Reader - Using Wallabag

it took a bit of work to get Wallabag to work.
Once you can get to the Client ID and Client Secret, it's going to be difficult
to manually type it all it. Instead go to
`/mnt/onboard/.adds/koreader/settings/wallabag.lua` and update the files in
there with the credentials through SSH

## Installation

Nickel is used by Kobo, so NickelMenu is not really a hack.

- used [One click installation](https://www.mobileread.com/forums/showthread.php?p=3797096#post3797096)
- Or follow manual for KSM [steps in koreader wiki](https://github.com/koreader/koreader/wiki/Installation-on-Kobo-devices)

installed all - Plato, Koreader, KFmon
![all live in the same folder on computer](../../../assets/brain/6045d825-632d-44ce-ab94-46bc3e2860aa.png)

added the example nm configuration - [starting from line 197](https://github.com/pgaskin/NickelMenu/blob/v0.5.4/res/doc)
it contains `plato` twice in the menu

## Getting Sync to Work with Syncthing

highlights and other metadata are stored in the same folder as the ebook
this is nice, because we'll be able to syncthing the entire folder where all the ebook lives

To setup syncthing - follow [this guy](https://anarc.at/hardware/tablet/kobo-clara-hd/)

backup instructions here

> Here is how I installed and started Syncthing at first:
> 
> Download the latest version for ARM
> extract the archive
> copy the syncthing binary into .../KOBOeReader/.adds/
> login over SSH (see above on how to enable) with -p 2222 -l root
> create the following directory: ~/.config/syncthing/
> create the following configuration file, named config.xml:
> 
> <configuration version="18">
>     <gui enabled="true" tls="false" debugging="false">
>         <address>0.0.0.0:8384</address>
>     </gui>
> </configuration>
> copy a valid ca-certificates.crt file (say from your Linux desktop) into /etc/ssl/certs/ on the Kobo (otherwise syncthing cannot bootstrap discovery servers)
> launch syncthing over SSH: /mnt/onboard/.adds/syncthing

## Dictionary

- download dictionaries directly from devices
- Good big list of dictionaries [here](http://download.huzheng.org/bigdict/)

## Using

Multiswipe gestures is pretty nice - [references of all predefined gestures](https://github.com/koreader/koreader/wiki/multiswipes).
Not exactly the best though, we don't need too much functionality

## Possible Future Hacks

- list of resources for future hacks - [lots of them](https://www.mobileread.com/forums/showthread.php?t=295612) but be careful of outdated stuff
  - better resource [wiki for all kobo on mobileread here](https://wiki.mobileread.com/wiki/Kobo_eReader)
- [about kobo and detail firmware information](http://blog.ringerc.id.au/2011/01/kobo-and-kobo-wifi-hacking.html)
- [full hack to clara HD](https://anarc.at/hardware/tablet/kobo-clara-hd/)
  - ssh loggi
  - [x]: 2023-02-05 Setting up Syncthing with Subfolders for koreader
- [x]: 2023-02-06 2023-02-05 [upgrade internal storage](https://www.youtube.com/watch?v=hRdV5ukt_Q0&ab_channel=limubearproductions)
  - https://youtu.be/hRdV5ukt_Q0

Upgrade SD card, maybe save yourself from yourself with all the hacking

- [Track this reddit post for Clara 2e](https://www.reddit.com/r/ereader/comments/xhyzog/kobo_clara_2e_storage/)

- [x]: 2023-02-06 Looking into ways to use lua to merge `metadata.epub.lua` files for merging highlights and location
  - This was taken out, in favor of using syncthing and syncing everything in
    `/mnt/onboard`

---

## Logs

### Thu 02/02/2023

- 03:43 Update koreader plugins, recent OTA changed the directory

- 04:20 using `git diff` to create patch and apply it to `master` branch - some
  notes about [git patching](/posts/wiki/r-hsuofj96/)

### Mon 02/06/2023

- 05:16 Reader is now working, and let's keep it this way for awhile. Meaning,
  so software updates, nothing. Just use it. date

### Fri 03/03/2023
+ 16:33 Accidentally factory resetted the reader. Took these steps to set it back up..

1. Turned it on, can copied everything on local `~/docs/koreader/` over to `/mnt/onboard`
  - the only thing that is missing the the `syncthing` configuration, that is located in
    `~/.config/syncthing/config.xml` and the certs, from `/etc/ssl/certs/ca-certificates.crt`
2. Followed this instruction to install KFMon - [on github](https://github.com/koreader/koreader/wiki/Installation-on-Kobo-devices)
3. this will get us NickelMenu going. KOReader did not show up yet, need to updated the
   `/mnt/onboard/.adds/nm/` to get Koreader manually added. Before, the one click installed did
   this work, I believe
4. Setup the Syncthing again to Laptop, and Phone, and Nas
5. Done.

Lessons learned.. dont be hasty with the power button.
