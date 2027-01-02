---
title: "object-scan"
status: active
summary: "Turn a phone video into a 3D-printable part at its real size, entirely on a Mac."
links: []
updated: 2027-01-02
brainId: "6rwwrgo7"
---

Record with the phone's normal camera app, walking around the object as it sits on a printed marker board. The Mac does the rest, and the scans never go to a cloud service.

```flow
Phone video | walk around the object
Best frames | sharp, well spread pictures
3D shape | Apple's Object Capture
Real size | measured from printed markers
STL file | cut flat, closed, ready to print
```

A video alone doesn't say how big anything is. The printed markers do: the program finds them in the same pictures, works out where each corner sits in space, and scales the model to match. Without markers or one side measured by hand, it refuses to write a file, because a part that's almost the right size is a wasted print.

The command-line tool is written in Blood, with one small Swift helper for Apple's Object Capture.

It's early. It works from start to finish on computer-rendered test scenes, and a first handful of real photos gave a recognizable model. Next is a full scan of a real object, checked with calipers.
