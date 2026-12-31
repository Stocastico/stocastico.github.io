---
id:          brand-stadium
kind:        work
title:       "Brand recognition in football matches"
year:        "2025"
tags:        "Computer Vision, Media & Live Events"
bg:          "img/projects/annotated-stadium.webp"
og:          "img/projects/og/brand-stadium.png"
summary: "How long is each sponsor on screen during a football match? A detector and a 52-brand classifier, working through motion blur and LED boards that change every week. In production on Azure."
description: "Measures how much screen time each brand gets in a football broadcast. A YOLO detector finds the boards, a DenseNet201 sorts them into 52 brands, despite motion blur, a 40× class imbalance, and LED ads that change weekly. In production on Azure."
---

## What makes it onto TV?
A sponsor can have a board right next to the pitch and barely appear on TV. We wanted to measure how long each brand was actually visible in the broadcast.

## The setup

A **[YOLO](https://docs.ultralytics.com/) detector** finds the advertising holders in each frame, and a **DenseNet201 classifier** then assigns each detected crop to one of 52 brand classes. The whole thing runs on [PyTorch Lightning](https://lightning.ai/), with [MLflow](https://mlflow.org/) handling experiment tracking and [Roboflow](https://roboflow.com/) managing the dataset. Training happens on a single T4 GPU.

!svg(drafts/diagrams/brand-stadium-pipeline.svg)

A match gives us around 13,000 crops. Many are tiny or blurred as the camera follows the ball. We also get **40 times as many examples of the most common brand as of the rarest**.

There's also a structural split in the ads themselves. **Static ads** stay fixed across matches (the same board, the same brand, week after week), so once the model learns them they're stable. **Dynamic ads** are the harder case: the LED boards rotate their content and the brands on them change every week. That means we can't treat them as a fixed set of classes. Dynamic ads need their own training pipeline that can be re-fit as new brands cycle in, rather than relying on a model trained once and frozen.

## Choosing the models

We tested several options for both stages and ended up with the YOLO + DenseNet201 combination after weighing cost against benefit. It wasn't about picking the most modern architecture on paper: on our data (small, blurry, long-tailed crops) the more efficient candidates didn't justify their trade-offs, and this pairing gave us the best accuracy for the compute and complexity we were willing to take on.

## How it runs in production

All the code lives on [Azure](https://azure.microsoft.com/). We have pipelines that manage both training and inference, so the heavy lifting is orchestrated rather than run by hand. On top of that there's a web application where a user can upload new football matches and trigger the work directly, kicking off training when it's needed (mainly for the dynamic ads that change week to week) or running inference to measure exposure.

To make sure the numbers actually mean something, we validated the system against exposure times measured by human annotators. Comparing the model's output to that ground truth is what gave us confidence the exposure figures are trustworthy.

## What we'd change if we started over

A few things we'd approach differently with what we know now:

- **Drop the holder-vs-creativity distinction.** Splitting detection of the holders from the creatives on them added complexity we'd rather avoid. We'd experiment with models like **SAM 3** to (1) cut annotation requirements as much as possible and (2) preprocess crops by segmenting just the holders before classification.
- **Try unsupervised clustering.** A clustering approach would be useful in the common case where we don't care about measuring *every* ad, only a handful of specific brands, for which we might have zero or very few labeled samples. That's hard to do well with a fixed supervised classifier, and clustering sidesteps the need for a full labeled class set.
