---
id:          mnist-lenet
kind:        personal
title:       "Draw a digit, watch a LeNet-5 read it"
year:        "2026"
tags:        "Data & Interactive"
bg:          "img/projects/mnist-lenet.svg"
og:          "img/projects/mnist-lenet-og.png"
summary: "Draw a digit and watch a LeNet-5 read it, layer by layer, live in your browser."
description: "A LeNet-5 trained on MNIST, running live in the browser. Draw a digit with the mouse and watch every layer's activations light up as the signal propagates to a verdict."
---

This page is the interactive version. Draw a digit in the box, and the same trained network classifies it live: no server, no ML runtime, just the weights and a forward pass. Every layer's activations are shown as they fire, along with the confidence for all ten classes, so you can see where the network hesitates rather than only what it decided.

This started as an idea for my homepage. I ended up writing LeNet-5 in JavaScript, first the training code and then the visualisation.

Drawing something ambiguous is the interesting part.

## How it works

The network is trained offline by `scripts/train-cnn.mjs` (plain JavaScript, no dependencies, no framework), reaching 98.27% on the MNIST test split. The weights are quantised to int8 and shipped as a 44 KB module that only this page loads.

The forward pass in your browser is the identical code the training script uses, so the two can never drift apart. One classification is around 280 000 multiply-accumulates: under a millisecond, which is why it can run inside a pointer-move handler while you are still drawing.

Centring the digit made a surprising difference. MNIST crops each digit, scales its longest side to 20 pixels and centres it in a 28×28 image **by centre of mass**. Centre the bounding box instead and the same network struggles with handwritten input.
