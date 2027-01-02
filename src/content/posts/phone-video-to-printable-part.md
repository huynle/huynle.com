---
title: "From phone video to printable part"
date: 2027-01-02
summary: "A phone video shows the shape of a thing but not its size. I'm building a small Mac tool that gets both."
tags: ["3d-printing","blood","scanning"]
brainId: "w1gmrdse"
---

Sometimes the part you want to print already exists. It's broken, or it has to fit against something with curves that no ruler will follow. I'd like to walk around it with my phone and get a file I can print.

Apps for this exist, but most of them send your scans to someone else's computer. I wanted one that stays on my desk, so I started building [object-scan](/projects/object-scan/).

## The easy half: shape

Apple ships a tool called Object Capture with macOS. Give it enough overlapping pictures and it returns a 3D model. Any phone that records video will do, because the video is just a source of pictures. The program picks the sharp ones that are spread well around the object.

## The hard half: size

Pictures have no scale. A toy car and a real car can look the same on video. For a 3D print, that's the whole problem: a clip that comes out two percent too small doesn't clip.

So the object sits on a printed board of markers, a bit like simple QR codes, and I know exactly how far apart they are.

```flow
Find the markers | in the same pictures
Place each corner | seen from several sides
Compare | with the printed distances
Scale the model | now it's in millimetres
```

The same board shows where the table is. The program cuts the model there and closes the bottom, so it comes out solid.

If there are no markers and you haven't measured anything by hand, it won't write a file at all. I'd rather get an error than a part that's almost right.

## What surprised me

**Facing it straight on is a trap.** If you slide along a surface and always look at it head-on, the depth comes out wrong, even though the markers still line up nicely. You have to look from different angles. The tool now warns about it.

**A good fit isn't proof.** In one test with real photos, one way of working out the scale looked very consistent and was still about five percent off. Checking it against a second method is what caught it.

## Where it stands

It works from start to finish on computer-rendered scenes, where I know the right answer. The first real photos, five quick shots of a closet, gave a model you can recognize. What I don't have yet is the test that counts: a full scan of a real object, measured with calipers.

I'll post that result here, whichever way it goes.
