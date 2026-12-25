# One upload, full picture

**Status: design proposal for later. Nothing in this file is built unless section 2 says so.** Written 23 December 2026.

One button takes one ZIP with any mix of drone photos, video, thermal, satellite images and phone photos. The system sorts it, builds the 2D and 3D map, runs only the models that fit each piece of data, joins the results and shows the whole incident: buildings, before and after damage, cost, people, hazards and safe routes.

Priorities set by the owner: correctness and a professional architecture first. Processing time does not matter. It must run on a laptop first (Apple M5, 16 GB) and move to a strong GPU server later without a redesign.

How claims are marked:

- **[P]** published result, linked in [section 18](#18-sources). Their data, not ours.
- **[D]** our design. Reasoned, not yet proven.
- **[T]** proposed starting value or target. Must be measured, and approved by the owner, before it is trusted (rule A3).

---

## 1. The main idea

The first idea was: look at each picture and send it to the right model. That breaks in three common cases:

1. One picture often needs several models. A flooded street can hold people, damaged buildings and a blocked road.
2. A person can be a few pixels wide in a 4K photo. A router that shrinks the photo to look at it cannot see them, so it would skip the person model exactly when it matters.
3. The same building appears in many overlapping photos. Judging each photo alone gives many answers that disagree, and counts one person several times.

So this plan changes the question.

> **Do not ask "which model does this picture need?" Ask "what do we need to know about this place, and which views can answer it?"**

We call it **place-first routing**. Every picture is first placed on one shared 3D map. The map is divided into places: buildings, road segments and ground cells. Each place has a list of questions. The router matches *(place, view, question)* to a model, and the answers from all views are joined into one answer per place.

### What "every picture goes to the exact right model" means here

It has to be measurable, so it becomes three promises:

| Promise | How it is kept | Measured by |
|---|---|---|
| A model never runs on data it cannot read | Physical checks: resolution, band, angle, sharpness | Wrong-run rate |
| Data a model needed is almost never skipped | A calibrated limit on misses, plus random audits | Missed-need rate per task |
| Nothing is silently ignored | A ledger with a state for every place and question | Share of places with an unexplained gap (must be 0) |

No design can promise 100% correct routing or 100% accurate models. This one makes the error rate small, known and visible.

---

## 2. Where we start

### Already in the repository

| Part | Where |
|---|---|
| ZIP upload, safe extraction, hashing, metadata, grouping | `backend/src/rescuevision_api/jobs/ingest_inspect.py` |
| Simple stage planner with a dependency check | `build_execution_plan()` in `backend/src/rescuevision_api/imagery/ingest_pipeline.py` |
| Durable steps, leases, retry, cancel, live progress | `backend/src/rescuevision_api/jobs/ingest_worker.py` |
| Registering a finished orthomosaic or 3D Tiles | `backend/src/rescuevision_api/jobs/products.py` |
| Private AI service contract with model digests | `backend/src/rescuevision_api/jobs/ai.py`, `contracts/ai/` |
| Buildings, damage probabilities, cost, hazards, roads, people | `database/schema/04` to `12` |
| Earlier routing rules and limits | [ingest-plan/04](../ingest-plan/04-ingest-pipeline.md), [ingest-plan/08](../ingest-plan/08-security-and-limits.md) |

This plan extends [ingest-plan](../ingest-plan/README.md). It replaces only its "Deterministic routing" section. The security, access and recovery rules there still apply.

### Missing

- No AI model service is deployed, and model steps stop at `WAITING_MODEL` or `WAITING_CAPABILITY`. **This is the largest gap.**
- Video is checked and sample times are planned, but no frame is extracted.
- No map is built from photos. Only finished products can be registered.
- Results from several views are not joined.

### Problems in today's code that this feature would hit

Found by reading the code on 23 December 2026. Each needs a failing test first (T1).

| # | Today | Effect | Fix |
|---|---|---|---|
| G1 | Every TIFF is classed as `GEOTIFF` and sent to the orthomosaic step | A thermal drone TIFF is treated as a map, or rejected because it has no map coordinates | Decide from the content: map coordinates, bands, camera tags |
| G2 | `_ensure_batch_session()` creates one session marked `DRONE` and `POST_EVENT` for the whole batch | Satellite and "before" images are labelled as drone images after the event, so before/after is wrong | One session per source, phase and flight |
| G3 | Unknown file types in a ZIP are deleted as `unsupported_type` | `.SRT` flight logs, which hold the GPS track of a video, are lost | Accept them as sidecars and attach them to their video |
| G4 | Person detection is limited by altitude (120 m) | Altitude alone is wrong: a zoom lens at 150 m can show a person better than a wide lens at 80 m | Use real pixel size on the ground (section 6) |
| G5 | If the batch has an orthomosaic, damage and hazard steps use only the orthomosaic | Angled photos that show walls are never used for damage | Use all views of each building |
| G6 | An AI request must carry a map projection and pixel size | A photo without location cannot be analysed at all | Allow "unlocated" requests whose results stay in review |
| G7 | An AI reply can hold damage, person or embedding only, up to 2 MB | Building, flood, road and fire masks have no way back | Add a mask result that points to a stored file |
| G8 | `evaluate_hazard_rules()` also acts on `SUSPECTED` hazards and can close roads | If AI hazards were written straight to `hazards`, they would act before a person confirms, against rule A6 | Keep AI hazards as proposals until confirmed |

---

## 3. The whole pipeline

```mermaid
flowchart TD
  Z[One ZIP, one button] --> S1[1 Open safely, hash, remove exact copies]
  S1 --> S2[2 Read facts: camera, GPS, band, time, sidecars]
  S2 --> S3[3 Video to sharp key frames]
  S3 --> S4[4 Identify: source, phase, view type, quality]
  S4 --> S5[5 Place every image on one shared map]
  S5 --> S6[6 Build 2D and 3D map]
  S6 --> S7[7 Make places: buildings, roads, ground cells]
  S7 --> S8{8 Router: place x view x question}
  S8 --> M1[Buildings and damage]
  S8 --> M2[People, colour and thermal]
  S8 --> M3[Flood and roads]
  S8 --> M4[Fire and smoke]
  M1 --> S9[9 Join all views into one answer per place]
  M2 --> S9
  M3 --> S9
  M4 --> S9
  S9 --> L[(Ledger: answered, uncertain, not seen)]
  L -->|second and last pass for gaps| S8
  L --> S10[10 Cost, compound hazards, safe routes as proposals]
  S10 --> S11[11 Full picture on the map]
  S11 --> S12[12 Person confirms, answers improve this incident]
```

Three rules hold everywhere:

1. **A fixed graph, not an AI agent, controls the order.** In a 2026 disaster benchmark the best language-model agent reached 53.7% answer accuracy, and 38.5% of the analysed failures connected a tool to the wrong earlier result **[P1]**. Our order is known in advance, so code should own it. This also respects the rule that no language model runs on the server.
2. **Every stage can fail alone.** No 3D map does not stop damage detection. The affected part says why it is missing.
3. **Everything is reproducible.** The same ZIP, rules and model versions give the same plan and the same results (A1).

---

## 4. What is new in this design

Each piece has published support. The combination is ours. The searches for this plan did not find a system that joins all six, but **a proper literature review is required before the report claims novelty**.

| # | Idea | Why it should help | Closest published work |
|---|---|---|---|
| N1 | **Place-first routing.** The unit of work is *(place, view, question)*, not a picture | Fixes the three failures in section 1 | Tree species classified from many views on a 3D mesh: 75% against 53% on a flat orthomosaic **[P2]** |
| N2 | **Three gates: can, should, worth.** Physics first, content second, usefulness third | A model never sees unreadable data, and skipping always has a recorded reason | SIREN predicts facts about entities, then reasons with explicit logic **[P3]** |
| N3 | **Routing with a miss limit.** Skip thresholds are set by conformal risk control instead of by hand | Turns "I think the router is good" into "it misses at most α on average on data like the calibration set" | Conformal risk control **[P4]**, selective version **[P5]** |
| N4 | **Audited skipping.** A random share of skipped work runs anyway | Skipped work produces no evidence, so without an audit a bad router looks perfect | Randomised audits of automatic gates **[P6]** |
| N5 | **Evidence ledger.** Every place and question ends in a named state, including "not seen" | "No people found" and "nobody looked" must never look the same | Search theory in search and rescue. No direct match found |
| N6 | **View-aware joining, then tuning per event.** Views are weighted by how well they show the target, and a few confirmed buildings adapt the model to this disaster | Unseen disasters are where models lose most accuracy | DeepChoice **[P7]**, satellite and street conflicts **[P8]**, HASTE **[P9]** |

Why N6 has room to improve: when satellite and street views disagreed about a building, always picking the correct view would have scored 0.19 to 0.32 higher than the best tested fusion method **[P8]**. Choosing the right view well is an open problem and a good research contribution for this project.

---

## 5. Stages in detail

### Stage 1 · Open the ZIP safely
Existing code and limits. Add: sidecar files (`.SRT`, camera logs, `.MRK`, `.OBS`), thermal TIFF, and an optional `manifest.json` in which the user can state flight, phase and camera. Everything works without the manifest.

### Stage 2 · Read the facts
Read camera model, focal length, sensor size, GPS and its accuracy, height above ground, gimbal angles, capture time and time zone, band, and map coordinates. Store each fact with **where it came from** and how sure it is. Never invent a missing value. File and folder names are hints for review only.

### Stage 3 · Video to key frames
1. Decode with FFmpeg inside the locked-down worker.
2. Attach the `.SRT` track by timestamp. Field layouts differ by drone model and firmware, so use a tested parser per layout.
3. Measure sharpness and keep the sharpest frame in each short window.
4. Keep a frame when it shows enough new ground. Start at 75% overlap between neighbouring map frames **[T]**. iVS3D is an open tool for this kind of frame selection **[P10]**.
5. Keep **two sets**: sparse frames for the map, and a denser set for people, because a person can appear between two map frames.

### Stage 4 · Identify each image
Four independent answers, each with a confidence:

| Question | First method | If unclear |
|---|---|---|
| Source: drone, satellite, phone | Camera tags, map coordinates, size | Small classifier on DINOv3 features |
| Phase: before or after | Capture time against the incident start | Ask. Never guess, because an error reverses the damage result |
| Band: colour or thermal | Sensor tags, channels, bit depth | Mark for review. Never use a colour model as a fallback |
| View: top-down, angled, ground | Gimbal angle | GeoCalib estimates camera tilt from one image **[P11]**, less reliable when no horizon is visible |

Quality checks: blur, exposure, smoke or cloud cover, compression. **Low quality lowers the weight. It does not delete the image**, because it may be the only view of a place.

Unusual-image check: compare the image with the training data in DINOv3 feature space using nearest neighbours **[P12]**. An unusual image is still analysed, but its results are marked "unfamiliar data" and reviewed first.

### Stage 5 · Place every image on one map
This stage decides the quality of everything after it. Use the best level that works and store the expected position error:

| Level | Method | Notes |
|---|---|---|
| L1 | Precise GPS (RTK) plus photo alignment | Best |
| L2 | Normal GPS plus photo alignment (structure from motion) | The usual case |
| L3 | No GPS, but the image matches photos already placed | Retrieval with MegaLoc, matching with LightGlue, then camera pose |
| L4 | No GPS and no overlap: match to a satellite or older aerial map | A 2025 benchmark placed 74.1% of low-altitude images within 5 m **[P13]**. After a disaster the ground has changed, so expect less |
| L5 | GPS and camera angle only | Ray to the ground model |
| L6 | Nothing works | Analysed, shown in review, **never put on the map** |

Then **align before comparing**. Before and after images, building outlines and roads rarely line up. A deployed drone system measured an average offset of 30.56 pixels in one case **[P14]**, and misaligned road lines lowered road-damage scores by 5.6% Macro IoU on average **[P15]**. Register the after image to the before image, then shift outlines locally, and reject the pair if the remaining error is too large.

### Stage 6 · Build the map
Two products, with one coordinate frame:

| | Accurate map (required) | Quick preview (optional, GPU) |
|---|---|---|
| Tool | OpenDroneMap | GeoFF3D: 2,000 images in about 5 minutes with about 16 GB of GPU memory **[P16]** |
| Output | Orthomosaic, surface and ground height, point cloud, mesh, 3D Tiles | Point cloud and rough surface |
| Use | Measuring, joining views, final display | Early picture only. Never used for measurements |

Group images by flight and camera. If photos do not overlap enough for 3D, still produce the 2D placement and say "3D not available: not enough overlap". Check the result: share of images aligned, reprojection error, holes, and position error against known points when there are any.

### Stage 7 · Make the places

| Place | Built from | Questions |
|---|---|---|
| Building | Overture or OpenStreetMap outlines, corrected on the orthomosaic; model outlines where none exist | Is it there? Damage grade? Height? Collapse risk? |
| Road segment | The incident's road network | Clear, debris, flooded, blocked? |
| Ground cell (about 10 m **[T]**) | Grid over the covered area | People? Water? Fire? Smoke? Debris? |

Find for each place which images really see it: project the place into each image and test against the 3D surface so a hidden building is not "seen" through another one. This creates the **view table**, the heart of the design: pixels on target, angle, sharpness, how much is hidden, time and position error.

### Stage 8 · Route
See section 6.

### Stage 9 · Run the models and join the answers
See sections 7 and 8.

### Stage 10 · From answers to consequences
All results here are **proposals**.

- **Cost.** Use the existing formula: floor area × local rate × repair ratio. Spread it over the damage probabilities, so an uncertain building gets a wider range. Today's cost query accepts only confirmed grades. Keep that for official totals, and add a separate "proposed cost" figure.
- **Water depth.** Water surface from the edge of the flood, minus ground height. Show a class such as "shallow, deep, unknown", not centimetres: one 2026 study joining flood masks with elevation data had a 2.0 m RMSE **[P17]**.
- **Compound hazards.** Run the existing rules on a copy of the proposals to preview alerts, without changing real alerts or roads (G8).
- **Routes.** Show two: the official route, and a preview that avoids proposed closures.

### Stage 11 · Show the full picture
Layers appear as they finish. Every number opens its evidence: the images used, model version and confidence. Three things must be visible, not hidden in a menu: **not seen** areas, **uncertain** answers, and **AI proposed** until a person confirms.

### Stage 12 · Learn from the person
Review order is by value, not by list: first people, then answers that would change a route or alert, then expensive uncertain buildings.

**Tuning for this event (N6).** After a person confirms a few buildings, fit a small classifier on DINOv3 features for this incident and re-score the rest. In HASTE's early xBD tests this reached 0.84 macro ROC-AUC with 1% of the labels and 0.91 with 10%, against 0.88 for a fully trained ResNet-50 **[P9]**. One button still gives a first full result. This step only improves it.

---

## 6. The router

For every *(place, view, question)* the router decides **run**, **skip** or **ask**, and always stores a reason.

### Gate 1 · CAN this view answer the question?
Pure physics. No AI. The key value is real pixel size on the ground (GSD):

```
GSD = height above the target × sensor width / (focal length × image width in pixels)
pixels on target = real size / GSD
```

In angled photos GSD changes across the image, so calculate it for each tile from the 3D surface.

For a person seen from above (about 0.45 m across the shoulders, 1.7 m lying down):

| GSD | Shoulders | Lying down |
|---|---|---|
| 1 cm | 45 px | 170 px |
| 2 cm | 23 px | 85 px |
| 3 cm | 15 px | 57 px |
| 5 cm | 9 px | 34 px |

Starting rules **[T]**. Replace each with a measured curve of recall against pixel size, per model:

| Question | Needs | Must not |
|---|---|---|
| Person, colour | Shoulders ≥ 12 px. From 8 to 12 px, run and mark "low visibility" | Thermal image |
| Person, thermal | Body ≥ 8 px, thermal sensor | Colour image |
| Damage from satellite pair | Registered before and after, GSD inside the training range | Unpaired image |
| Damage from drone or ground | Building ≥ 128 px on its short side, less than 60% hidden | Blurred below the limit |
| Flood and road | Top-down or slightly angled, GSD inside the training range | Ground photo, unless a ground model is approved |
| Fire and smoke | Any colour view. Thermal: fire only, smoke is not visible in it | |

**Scale matching:** resize each tile so its GSD equals the one the model was trained on. The same object then has the size the model expects. This is cheap and prevents a common silent failure.

### Gate 2 · SHOULD it run here?
A content score per tile and question. Not one label per picture.

- **Main signal:** DINOv3 features of the tile and its neighbours, with one small independent output per question.
- **Second signal:** SAM 3 has a separate output that says whether a named thing is present. Text prompts alone performed poorly on overhead images **[P18]**, so it may only **add** work, never cancel it.
- **Context:** disaster type, neighbouring places, and earlier answers, such as water next to a road.

**The threshold comes from data, not opinion (N3).** For each question, take calibration tiles where the target really exists. For a threshold λ, let `R(λ)` be the share the router would skip. With `n` tiles and an allowed miss rate α, choose the strictest λ that still satisfies:

```
n/(n+1) × R(λ) + 1/(n+1) ≤ α
```

What this needs and does not give:

- α = 1% needs at least 99 positive tiles, and 5% needs at least 19. More is better.
- To claim a miss rate under 1% with 95% confidence from a test with no misses, 299 independent positives are needed. Under 5% needs 59.
- Tiles from one flight are not independent. Split and count **by disaster**, not by tile.
- The promise is an average over data like the calibration set. A new kind of disaster can break it. That is why gate 2 has audits.

**Audits (N4).** Run a random 5% **[T]** of skipped work anyway and store the probability with which it was chosen. This gives an unbiased estimate of what the router misses. If the estimate passes the limit, the router falls back to running everything readable and raises a warning.

**Person detection is never skipped by gate 2.** Only physics can exclude it.

### Gate 3 · Is it WORTH it?
Used only when time matters. If a building has 40 views, pick the few that add most: sharp, close, and from different sides. Stop when another view would not change the answer.

### Modes

| Mode | Gate 1 | Gate 2 | Gate 3 | Use |
|---|---|---|---|---|
| **Full** (default) | On | Score only; nothing is skipped | Off | Laptop, best accuracy |
| Balanced | On | Skips with audits | On | GPU server |
| Fast | On | Skips with audits | Strict | First look in an emergency |

**Important:** since time does not matter now, the most accurate choice is Full mode: run every model on everything it can physically read. A learned skip can save time and reduce false alarms, but it can also miss. In Full mode the gate 2 score is still used, as evidence when joining answers. A "fire" detection in a tile that shows no sign of fire gets less weight. Full mode also produces the labels needed to train and calibrate gate 2.

### Training the router
Label each tile from **ground truth** ("this tile really contains a person"), not from what a model found. Labels taken from a model would teach the router to repeat that model's misses.

A known trap: if all flood images come from one dataset and all damage images from another, the router learns the dataset's camera style, not the content. Every label needs several sources, and the test must use disasters and datasets it has never seen.

### Algorithm

```python
def plan(places, views, mode, rules, router, rng):
    for place in places:
        for question in place.questions:
            seen_by = visible_views(place, views)          # tested against the 3D surface
            if not seen_by:
                ledger.set(place, question, "NOT_SEEN")
                continue

            readable = []
            for view in seen_by:
                ok, reason = rules.can(place, view, question)      # gate 1
                record(place, view, question, ok, reason)
                if ok:
                    readable.append(view)
            if not readable:
                ledger.set(place, question, "NOT_READABLE")
                continue

            for view in readable:
                score = router.score(place, view, question)        # gate 2
                skip = (mode != "FULL"
                        and question != "PERSON"
                        and score < router.limit[question])
                audit = skip and rng.random() < rules.audit_rate
                if not skip or audit:
                    queue(place, view, question, score, audit=audit)
                else:
                    record_skip(place, view, question, score, router.version)
```

Many places share one image tile, so the queue groups work and runs each *(tile, model)* once. After joining, one second pass looks for gaps. It is a new frozen plan, and there is never a third, so the process always ends.

### Ledger states

| State | Meaning on the map |
|---|---|
| `ANSWERED` | Result with confidence |
| `UNCERTAIN` | Views disagree or confidence is low. Goes to review |
| `NOT_SEEN` | No image covers it |
| `NOT_READABLE` | Covered, but too small, blurred or hidden |
| `NO_MODEL` | No approved model for this question |
| `NOT_APPLICABLE` | The question does not apply |

`NOT_SEEN` and `NOT_READABLE` are shown as a grey layer. They also tell the drone crew where to fly next, which is a useful feature on its own.

---

## 7. Models

Each task starts with one main model and one challenger. **The winner is chosen by our own test, not by this table.** All are fine-tuned on disaster data. Public scores are not comparable with each other because their data differs.

| Task | Main | Challenger | Published reference |
|---|---|---|---|
| Shared features | DINOv3, frozen | DINOv3 satellite version for satellite images | Used across HASTE's tests **[P9]** |
| Building outlines | Existing outlines, corrected; segmentation where missing | SAM 3 | SAM 3 with no extra training reached 86.9% IoU on one aerial building set **[P19]** |
| Damage, satellite | Two steps: outlines, then before/after grade | One joint model (our v2 to v4 line) | On 10 m images, a simple two-step U-Net fell from 0.761 to 0.710 on unseen disasters, and a more complex model from 0.800 to 0.655 **[P20]**. Sharp images need their own test |
| Damage, drone and ground | DINOv3 features per view, joined per building | Attention U-Net on the orthomosaic | 0.554 macro F1 for the system used in real hurricanes **[P21]** |
| People, colour | YOLO fine-tuned, with sliced inference | RF-DETR | Slicing raised AP by about 5 to 7 points, and 13 to 15 with fine-tuning **[P22]** |
| People, thermal | Separate thermal detector | Colour and thermal joined when paired | WiSARD and HIT-UAV data |
| Flood and roads | SegFormer or Mask2Former fine-tuned | DINOv3 with a segmentation head | Mask2Former: 73.6% mIoU on FloodNet **[P17]** |
| Fire and smoke | YOLO fine-tuned | SAM 3 as a second opinion | FLAME 3 for thermal **[P23]** |
| Matching and pose | COLMAP with ALIKED and LightGlue | Pi3X or MapAnything (GPU) | |

Lessons that shaped these choices:

- **Simple can beat complex** on disasters the model has not seen. This was shown on 10 m images **[P20]**, so repeat the comparison on ours.
- **DINOv3 is not automatically best for tiny objects.** A detector built on it gained mostly on medium and large objects while small-object accuracy stayed almost flat **[P24]**. Keep a detail-focused detector for people.
- **Agreement between different models is worth more than one bigger model.** For people and "destroyed", run main and challenger, and send disagreements to review.

### Licences to settle before any real deployment

| Tool | Licence | Meaning |
|---|---|---|
| YOLO (Ultralytics) | AGPL-3.0 | Using it in a service has open-source obligations. RF-DETR is the safer alternative |
| RF-DETR Nano to Large | Apache 2.0 | Free to use. The larger sizes have a different licence |
| OpenDroneMap | AGPL-3.0 | Run it as a separate, unmodified program and get advice before changing it |
| SAM 3, DINOv3 | Meta's own licences | Read both in full. They exclude some uses, including military ones |
| GeoFF3D, MapAnything, LightGlue | Apache 2.0 code | Check the licence of the weights separately |
| Training datasets | Different for each | Record it in the model card. Several allow research only |

---

## 8. Joining many views into one answer

### Damage per building
Each view `i` gives calibrated probabilities `p_i(k)` for grades `k`. Joining them:

```
score(k) = log prior(k) + n_eff × weighted average of [ log p_i(k) − log train_prior(k) ]
P(k)     = softmax(score)
n_eff    = n / (1 + (n − 1) × ρ)
```

- **Weight** of a view: pixels on target × sharpness × visible share × angle × time. Version 2 learns the weights. DeepChoice gained 3.85 mIoU points over plain voting on a power-line benchmark, not on buildings **[P7]**.
- **`n_eff` stops false confidence.** Ten almost identical photos are not ten opinions. With ρ = 0.3, ten views count as 2.7.
- **Walls and roof stay separate** until the end. A good roof with a collapsed ground floor is still major damage, so strong evidence of severe damage from one clear view goes to review and is not averaged away.
- **Without a "before" image**, use the after-only method (`AI_POST_ONLY`), with a wider uncertainty.
- **Uncertain means uncertain.** Build a set of possible grades that contains the true one at a chosen rate. One grade: `ANSWERED`. Two or more: `UNCERTAIN`.

The result fits the existing `building_assessments` columns `p_no_damage`, `p_minor`, `p_major` and `p_destroyed`.

### People, without double counting
1. Find people in the **original images**, not in the orthomosaic. Stitching can erase or duplicate anything that moves **[P25]**.
2. Place each detection with a ray to the ground, or by crossing rays from several images. In a small field test, crossing rays gave average errors from 4.8 to 13.4 m, and it was clearly better than one image on slopes **[P26]**.
3. Join detections with position, DINOv3 appearance and time, under one hard rule: two detections in the same image are two people. A November 2026 paper from real civil-protection flights found the combination of position and appearance gave the best trade-off **[P25]**.
4. Show a **range**, such as "6 to 8 people", when joining is unsure.
5. Tracking applies only inside one continuous video clip.
6. Scope stays as in the database: visible or partly visible people, never "under rubble".

### Water, roads and fire
Join the masks on the ground cells with the same weights. Keep the time: water and fire move, so older evidence loses weight instead of being averaged with new evidence. A road segment takes its worst confirmed section, not its average.

---

## 9. Contracts and data

New work follows C1 to C4, D1 to D5 and B11. Migrations go forward only. Row-level security for new tables is an owner change.

**New tables (proposed)**

| Table | Holds |
|---|---|
| `image_poses` | Image, level L1 to L6, position, angles, expected error, method version |
| `places` | Batch, kind, geometry, link to building or road |
| `place_views` | Place, image, pixels on target, angle, sharpness, visible share |
| `route_decisions` | Place, view, question, gate results, reason, score, audit chance, rule and router version |
| `place_answers` | Place, question, state, probabilities, views used, joining version |
| `router_calibrations` | Question, α, threshold, data hash, disasters covered, date |

`place_views` and `route_decisions` can grow to millions of rows. Partition by batch, load in bulk, keep the summary in Postgres, and store the full detail as a compressed file with its hash.

**Changes to existing contracts**

- New model tasks for routing and view quality.
- AI reply: add `mask` (stored file key, hash, classes, GSD), `presence` and `fire_smoke`.
- AI request: allow "unlocated", and add band and view type.
- New ingest stages: `FRAMES`, `IDENTIFY`, `LOCATE`, `RECONSTRUCT`, `PLACES`, `ROUTE`, `FUSE`, `DERIVE`.
- New artifact kinds: elevation, point cloud, masks, coverage.

**Rules that do not change:** AI services never call each other and never touch the database. The worker calls them. One heavy job runs at a time. Every result carries the model digest.

---

## 10. Where it runs

One pipeline and one contract. Only the profile changes.

| | Laptop (now) | GPU server (later) |
|---|---|---|
| Machine | Apple M5, 16 GB shared memory | NVIDIA GPU, 24 GB or more **[T]** |
| Database, API, worker | Docker | Docker |
| AI services | **Directly on macOS**, because Docker on a Mac cannot use its GPU | Containers with CUDA |
| Models in memory | One at a time | Several |
| Map building | OpenDroneMap in small groups, merged | Whole flight |
| Quick 3D preview, SAM 3 | Off | On |
| Mode | Full | Full or Balanced |

**Laptop facts to respect**

- OpenDroneMap's guide asks for 16 GB for 250 images and 32 GB for 500 **[P27]**. Other programs need memory too, so start with groups of about 100 images **[T]** using split and merge.
- Its build files now list Apple Silicon (macOS 14 or later). **We have not tested it.** Docker is the fallback.
- SAM 3 has 848 million parameters, about 3.4 GB at full precision, and its official setup asks for an NVIDIA GPU. A community version for Mac exists. Treat it as optional.
- GeoFF3D was tested by its authors with CUDA only.
- Original images, frames and 3D products use a lot of disk. Check free space before starting and stop cleanly.
- The Mac must stay awake. Every step saves its result, so a restart continues instead of starting again.

**The bridge between laptop and website: a result package.** The laptop writes one signed bundle: map products, proposals, ledger, versions and hashes. The website imports it the way it already registers finished products. The live server then needs **no GPU and no change to the "no live 3D" decision**. This is the recommended first release.

---

## 11. Data for training and testing

| Need | Candidates | Watch out |
|---|---|---|
| Satellite damage | xBD, BRIGHT | Split by disaster (A2) |
| Drone damage | CRASAR-U-DROIDs, RescueNet | Orthomosaics, not raw views |
| Many views per building | Raw drone photos, own flights | **The main data gap.** Few public sets have several labelled views per building |
| People from the air | SARD, HERIDAL, VisDrone, NOMAD, C2A | C2A pastes people into scenes. Use it for training only |
| Thermal people | WiSARD, HIT-UAV | Different height and climate |
| Flood and roads | FloodNet, RescueNet | United States scenes |
| Fire and smoke | D-Fire, FLAME 3 | Add dust, cloud and steam as negatives |
| Routing | LADI v2 plus tiles from all of the above | Mix sources inside every label |
| Local test | Our own flights in Egypt, staged and legal | Consent, permits, no real victims |

"Before" images come from the ZIP, then our archive, then open programmes such as Maxar Open Data. An outside search reveals the incident's location, so it must be allowed per incident.

---

## 12. How we prove it works

### Golden ZIPs
Fixed test uploads with known answers, never used for training:

1. **Clean:** one flight, good GPS, enough overlap.
2. **Mixed:** photos, video with `.SRT`, thermal, satellite pair, phone photos.
3. **Messy:** no GPS, wrong clock, blur, duplicates, unrelated holiday photos and documents.
4. **Unseen disaster:** a type and country absent from training.
5. **Hostile:** the security cases in [ingest-plan/08](../ingest-plan/08-security-and-limits.md).
6. **Empty:** nothing useful inside. The correct result is an honest "nothing to analyse".

### Compared designs

| ID | Design |
|---|---|
| B0 | Every model on every image |
| B1 | Today's rules |
| B2 | One router label per picture (the first idea) |
| B3 | Place-first, Full mode |
| B4 | Place-first, Balanced mode |

Then remove one idea at a time: physics gate, scale matching, joining, `n_eff`, second pass, event tuning. **If B3 is not better than B0 and B1, the design has not earned its complexity and must be simplified.** This comparison is also a strong chapter for the report.

### Measures and proposed targets

The owner approves the numbers before the first scored run (A3).

| Measure | Target **[T]** |
|---|---|
| Model ran on data it cannot read | 0 |
| Missed-need rate, person | Only physics may exclude; every exclusion listed |
| Missed-need rate, other tasks | ≤ 2% on unseen disasters, with its confidence interval |
| Places without a ledger state | 0 |
| Damage, macro F1 on unseen disasters | Better than B0 by more than the measurement noise |
| People: recall by pixel size, false alarms per km² | Reported as curves |
| People: count error after joining | Lower than without joining |
| Position error of placed results | Within the error the system states, 90% of the time |
| Confidence honesty (calibration error) | ≤ 0.05 |
| Same ZIP twice | Identical plan. Results within the tested tolerance |

Report every measure per disaster as well as on average. An average can hide a complete failure on one event.

---

## 13. When something goes wrong

| Case | Behaviour |
|---|---|
| Not enough overlap for 3D | 2D result, reason shown |
| No "before" image | After-only grades, wider uncertainty, no change map |
| No GPS | Levels L3, L4, then review only |
| Before and after do not align | Pair rejected, after-only method used |
| Model missing or not approved | `NO_MODEL`. Never a placeholder result |
| Audit finds too many misses | Router switches to Full mode and warns |
| Out of memory | Smaller group, retry twice, then a clear failure for that part only |
| Laptop closed or restarted | Continues from the last finished step |
| Unrelated files in the ZIP | Skipped and listed with a reason |

---

## 14. Delivery order

Each phase is useful alone and ends with evidence. Do not start a phase before the previous evidence exists.

| Phase | Build | Done when |
|---|---|---|
| **0. Repair** | Fix G1 to G3 and G6, each with a failing test first. Golden ZIPs 1, 3, 5 and 6 | Mixed ZIP gives correct source, phase and band for every file |
| **1. One real line** | Building damage only: ZIP → placed images → outlines → one approved model → proposals on the map | A real result appears from one button, with no manual step |
| **2. Map** | Video frames, photo alignment, OpenDroneMap on the laptop, result package import | Golden ZIP 1 gives a 2D and 3D map, with measured error |
| **3. Places** | Places, view table, gate 1, ledger, "not seen" layer | B3 against B1 for damage, written report |
| **4. Joining** | View weights, `n_eff`, uncertain state | Joined result beats the best single view on unseen disasters |
| **5. More models** | People, then flood and roads, then fire. One at a time | Each passes its own promotion test (A3) |
| **6. Consequences** | Proposed cost, hazard preview, route preview | No proposal changes an official alert, cost or route |
| **7. Learned router** | Gate 2, calibration, audits, Balanced mode | Miss limit holds on disasters it has not seen |
| **8. Event tuning** | Small classifier from confirmed buildings | Improves an unseen disaster with few labels |
| **9. GPU server** | CUDA profile, quick 3D preview, SAM 3 second opinion | Same decisions as the laptop within tolerance (A4) |

**For the graduation:** phases 0 to 4 with building damage already show the complete new idea and give a real comparison. The learned router comes late on purpose. It has nothing to choose between until several models work, and Full mode does not need it.

---

## 15. Decisions the owner must make

| # | Decision | Recommendation |
|---|---|---|
| 1 | Where heavy work runs (DEC-06, DEC-16 and the CPU-only section of the architecture are locked) | Laptop plus result package first. No locked change needed. Change them only for phase 9 |
| 2 | Start analysis automatically after checking | Yes, with a stop only for an unclear "before or after" |
| 3 | Show results before a person confirms | Yes, clearly marked "AI proposed" and kept out of official totals |
| 4 | YOLO or RF-DETR for a real product | Test both. Prefer RF-DETR if accuracy is close, because of the licence |
| 5 | Allowed miss rate α per task | Decide after phase 5, with real curves |
| 6 | Fetch "before" images from outside sources | Off by default, allowed per incident |
| 7 | How long to keep images of people | Shortest period that review needs |
| 8 | Security rules for the new tables | Owner writes them in the locked file |

---

## 16. Limits we should say openly

1. "Immediately" is not possible. Map building is heavy, and on this laptop we have no measured time yet.
2. No model is reliable on every new disaster. Published scores fall on unseen events, and ours will too.
3. The miss limit holds on average, for data similar to the calibration data. It is not a promise for each incident.
4. Images cannot show what is under rubble or inside a building. Damage from images is not an engineering inspection.
5. Cost is a range based on assumptions, not a valuation.
6. If the ZIP does not contain the information, the correct answer is "not available".

---

## 17. Open research questions

These could become the project's own contribution:

1. Does place-first routing beat one-label-per-picture routing on unseen disasters? (B3 against B2)
2. Can view choice close part of the published 0.19 to 0.32 gap when views disagree?
3. How should the miss limit be calibrated when only a few disasters are available?
4. Can the "not seen" layer plan the next drone flight automatically?
5. Can the map show the chance that a person **would have been found**, given pixel size and number of looks, instead of only where people were found?

---

## 18. Sources

Read on 23 December 2026. "Abstract" means only the abstract was read. "Summary" means the figure came from a search summary and must be checked in the paper before it is cited in the report. Several are recent preprints without peer review.

| ID | Source | Read |
|---|---|---|
| P1 | [DORA: Can LLM Agents Respond to Disasters?](https://arxiv.org/abs/2605.11633) | Relevant sections |
| P2 | [Classifying geospatial objects from multiview aerial imagery using semantic meshes](https://arxiv.org/abs/2405.09544) | Relevant sections |
| P3 | [SIREN: Neurosymbolic disaster assessment from satellite imagery](https://arxiv.org/abs/2611.37905) | Abstract |
| P4 | [Conformal Risk Control](https://arxiv.org/abs/2208.02814) | Relevant sections |
| P5 | [Selective Conformal Risk Control](https://arxiv.org/abs/2512.12844) | Abstract |
| P6 | [When Can You Ship on Evals Alone?](https://arxiv.org/abs/2610.10142) (audit idea, from another field) | Abstract |
| P7 | [DeepChoice: Learning View Weighting](https://isprs-archives.copernicus.org/articles/XLIX-B2-2026/641/2026/) (1.55 points on a second dataset) | Relevant sections |
| P8 | [When Satellite and Street Views Disagree](https://arxiv.org/abs/2610.04327) | Abstract |
| P9 | [HASTE: A Platform for Rapid Post-Disaster Building Damage Assessment](https://arxiv.org/abs/2607.11838) (authors call the experiments preliminary) | Relevant sections |
| P10 | [iVS3D: intelligent video sampling for 3D reconstruction](https://arxiv.org/abs/2110.11810) | Summary |
| P11 | [GeoCalib](https://arxiv.org/abs/2409.06704) | Summary |
| P12 | [Out-of-Distribution Detection with Deep Nearest Neighbors](https://arxiv.org/abs/2204.06507) | Summary |
| P13 | [UAV visual localization under low-altitude multi-view conditions](https://arxiv.org/abs/2503.10692) | Relevant sections |
| P14 | [Operational use of a damage assessment system at Hurricanes Debby and Helene](https://arxiv.org/abs/2506.15890) | Relevant sections |
| P15 | [Spatially aligned road damage assessment](https://arxiv.org/abs/2512.12128) | Relevant sections |
| P16 | [GeoFF3D](https://arxiv.org/abs/2608.28288) | Relevant sections |
| P17 | [Geometric Flood Depth Estimation](https://arxiv.org/abs/2605.08521) | Relevant sections |
| P18 | [Promptable Concept Segmentation from Above: SAM 3 in remote sensing](https://arxiv.org/abs/2607.09583) | Abstract |
| P19 | [SegEarth-OV3](https://arxiv.org/abs/2512.08730) | Relevant sections |
| P20 | [Building damage from Sentinel-1 and Sentinel-2, with event-based splits](https://arxiv.org/abs/2511.05461) (10 m images, damaged or intact only; the score is 30% finding buildings and 70% damage) | Relevant sections |
| P21 | [Deploying Rapid Damage Assessments from sUAS Imagery](https://arxiv.org/abs/2511.03132) | Relevant sections |
| P22 | [Slicing Aided Hyper Inference](https://arxiv.org/abs/2202.06934) | Abstract |
| P23 | [FLAME 3](https://arxiv.org/abs/2412.02831) | Summary |
| P24 | [Real-Time Object Detection Meets DINOv3](https://arxiv.org/abs/2509.20787) | Relevant sections |
| P25 | [Counting What Matters: overlapping UAV mapping imagery](https://arxiv.org/abs/2611.21076) (joining was tested with perfect detections) | Abstract |
| P26 | [Person Detection and Geolocation Estimation in UAV Aerial Images](https://www.scitepress.org/Papers/2024/124116/124116.pdf) | Relevant sections |
| P27 | [OpenDroneMap installation guide](https://docs.opendronemap.org/installation/) | Relevant sections |
