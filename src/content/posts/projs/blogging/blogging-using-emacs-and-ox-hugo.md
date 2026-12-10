---
title: "Emacs - Using Emacs and Ox-Hugo"
date: 2022-10-14
summary: "with the use of triple brackets, the expansion happens during EXPORT might be worth it to check this out GitHub - fniessen/org-macros: Macros for Org mode"
section: projs
tags: ["outdated"]
archived: true
legacyPath: "/projs/blogging/blogging-using-emacs-and-ox-hugo.html"
brainId: "71otjp35"
---

## Macro Replacement

with the use of triple brackets, the expansion happens during EXPORT
might be worth it to check this out [GitHub - fniessen/org-macros: Macros for Org mode](https://github.com/fniessen/org-macros)


## Attach a symbolic link to a file

**NOTE:** This causes issue if the symbolic link is not in the same folder

1.  create a symbolic link using `org-attach-attach-ln` or `org-attach-attach-lns`
    -   this will ask you to point to the file that you want to attach
    -   depending on your org-attach settings, you might get a directory, or an ID when you create your symbolic link
2.  create a link to your file using `org-download`

this may cause issues when building
`Error: Error copying static files: decorate: lstat /Users/e367212/docs/documents/Orion-east-mid-evening.jpg: no such file or directory`

this is also caused because the symlink is invalid


## Writing a Post with Ox-Hugo

Testing intro lines

<!--more-->

Here are some setup details

<details>
<div class="details">

To start this is what you would need

-   Beast is the main computer for our house
    -   have Ubuntu 20.04 installed
    -   have Lightburn, and Darktable installed

</details>


## Moving Headers Around and Organzing

`A + [hjkl]` to move headers up and down
`A + S [hjkl]` to move headers and its subheaders in and out
`; + o` to add post pro
