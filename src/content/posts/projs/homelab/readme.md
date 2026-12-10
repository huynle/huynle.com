---
title: "Home Network - Version 1"
date: 2020-05-01
lastmod: 2023-06-01
summary: "minimal version to keep get things going"
section: projs
projectTopics: ["homelab"]
legacyPath: "/projs/homelab/readme.html"
brainId: "ky2gd727"
---

-   minimal version to keep get things going


## Setup on Hass VM

-   hassio
    -   has nfs auto mount when start up for `/docker`
        -   hassio lives in this `/docker/letulfo` folder
        -   use this scrip to install hassio -
            <https://raw.githubusercontent.com/home-assistant/hassio-installer/master/hassio%5Finstall.sh>

    -   hass has access to QNAP usb
        -   using zwave
        -   using USB wifi

    -   Docker network
        -   traefik - reverse proxy, bridge network, not overlay network
            'traefik-public' network
            `docker network create traefik-public`
            -   oauth running for google

    -   portainer
    -   guacamole
    -   ghost


## ideas for rev 2

-   [add
    openLDAP](https://geek-cookbook.funkypenguin.co.nz/recipes/openldap/)
