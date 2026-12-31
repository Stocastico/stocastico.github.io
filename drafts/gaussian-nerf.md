---
id:          gaussian-nerf
kind:        work
title:       "3D reconstruction using Gaussian Splatting and NeRF"
year:        "2025"
tags:        "Computer Vision, AR & 3D"
bg:          "img/projects/gaussian-splat.webp"
og:          "img/projects/og/gaussian-nerf.png"
summary: "Real locations captured as photorealistic assets for LED-volume virtual production. Gaussian Splatting and NeRF benchmarked against commercial tools, then shipped as a desktop app that reconstructs locally or on Azure."
description: "Capturing real locations as photorealistic assets for LED-volume virtual production. Benchmarked nerfacto, splatfacto and MCMC against RealityCapture and Postshot, and shipped a desktop app that runs COLMAP pose estimation and reconstructs either locally or on Azure."
---

## From location to LED wall

In a virtual production studio, actors perform in front of a curved LED wall. If the scene takes place in a real location, how much of it do we need to rebuild by hand?

A small crew can photograph the location in a fraction of the time a full shoot takes. We wanted to know how well a 3D reconstruction from those photos would hold up on camera.

## What we investigated

**Cameras and capture conditions.** We varied the camera, lens and path through the scene, then looked at where the reconstruction broke down under different lighting and on different surfaces.

**Algorithms.** The field splits broadly into two families. [Neural Radiance Fields (NeRF)](https://www.matthewtancik.com/nerf) represent a scene as a continuous volumetric function learned by a neural network: computationally expensive but capable of impressive novel-view synthesis. [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) takes a different approach, representing the scene as millions of explicit 3D Gaussians that can be rendered in real time via rasterisation: much faster at inference time and increasingly competitive in quality. Within each family we tested several variants: [nerfacto](https://docs.nerf.studio/nerfology/methods/nerfacto.html) and [Instant NGP](https://nvlabs.github.io/instant-ngp/) on the NeRF side; [splatfacto](https://docs.nerf.studio/nerfology/methods/splat.html), [MCMC](https://ubc-vision.github.io/3dgs-mcmc/) and others on the Gaussian side.

**Integration with existing tooling.** A reconstruction that can't feed into a production pipeline is useless. We tested how to export and ingest our outputs into [Unreal Engine](https://www.unrealengine.com/), which is the dominant engine for real-time virtual production, and assessed what format conversions, level-of-detail considerations, and scene-scale issues needed to be solved.

**Comparison with commercial solutions.** We benchmarked against established tools: [RealityCapture](https://www.capturingreality.com/) (a photogrammetry-first pipeline, best-in-class for mesh quality) and [Postshot](https://www.jawset.com/) (a fast, user-friendly desktop Gaussian splatting tool). Understanding where those products fall short, particularly around scalability, directly shaped what we built.

## The application

The research eventually converged into a desktop application that takes a video or an image sequence as input and runs the full reconstruction pipeline.

The first step is always [COLMAP](https://colmap.github.io/): a structure-from-motion pipeline that estimates camera poses for every frame, producing the sparse point cloud that reconstruction algorithms need as a starting point. After that, the user can choose between three reconstruction methods (**nerfacto**, **splatfacto**, or **MCMC**), depending on the trade-offs they care about (training time, output quality, downstream use).

The key architectural decision was making the compute location flexible. The app can run the entire pipeline **locally** on the user's machine if it has a capable enough GPU, or **offload the heavy training to a cloud machine hosted on Azure** when the dataset is too large or the hardware isn't available. Once reconstruction is complete, results can be visualised directly in the browser using a lightly modified version of [SuperSplat](https://playcanvas.com/supersplat/editor), PlayCanvas's open-source Gaussian splat viewer.

## The advantage over existing tools

The cloud-backed compute is the differentiating feature. Existing commercial solutions like Postshot are polished and fast, but they run exclusively on local hardware, which puts a hard ceiling on how much data you can process in a reasonable time. For small captures (a few hundred images), that's fine. For large-scale scenes (a stadium, an outdoor environment, a complex architectural space), you're looking at thousands of input images, and no single workstation handles that gracefully.

By routing training to Azure, our pipeline has no practical ceiling on dataset size. The same application that reconstructs a small product shot locally can handle a multi-thousand-image exterior capture in the cloud, without changing the user's workflow.

## Hardware: combining cameras and LiDAR

Purely image-based reconstruction has an inherent weakness: textureless or reflective surfaces, and large uniform regions, confuse both NeRF and Gaussian methods badly. During the project we also experimented with hardware from [xGrids](https://www.xgrids.com/), whose rigs combine RGB cameras with LiDAR depth sensors to capture geometry and appearance simultaneously. The LiDAR-informed pipeline produces a **Gaussian splat and a mesh in a single pass**, with accurate geometry even where the images alone would struggle. For virtual production specifically, where you may need to place CG objects precisely in a real environment, having a reliable mesh alongside the splat is probably the best current approach.

## What's next

We can swap out the reconstruction backend without rewriting the app. We're following [2D Gaussian Splatting](https://surfsplatting.github.io/), [Mip-Splatting](https://niujinshuchong.github.io/mip-splatting/), and feed-forward models such as [DUST3R](https://dust3r.europe.naverlabs.com/) and [MASt3R](https://europe.naverlabs.com/blog/mast3r-matching-and-stereo-3d-reconstruction/).
