# Dataset report

## sidewall_detection

- Source: https://universe.roboflow.com/workspace-glnra/tyre-sidewall-text-detection-v2-9ojvj/dataset/3 (license: CC BY 4.0)
- Classes (4): Brand, DOT, Model, Size
- Label kinds: {'polygon': 5824} -> all labels are polygons: usable for detection (boxes derived) and instance segmentation
- Image sizes: {'512x512': 1224}
- Source groups (original photos): 494, images per group: 2.48
- Exact duplicate files: 12
- Near-duplicate group clusters (pHash): 104
- **Source groups leaking across splits: 0**
- Files with issues: 0

| split | images | groups | background | instances |
|---|---|---|---|---|
| train | 1095 | 365 | 0 | {'Brand': 1932, 'Model': 1095, 'DOT': 1092, 'Size': 1095} |
| valid | 81 | 81 | 0 | {'Model': 81, 'Brand': 141, 'DOT': 80, 'Size': 81} |
| test | 48 | 48 | 0 | {'Size': 48, 'Brand': 83, 'DOT': 48, 'Model': 48} |

## tread_depth_classes

- Source: https://universe.roboflow.com/tyre-ass/tyre_tread_depth_set-prx63/dataset/1 (license: CC BY 4.0)
- Classes (7): 0-2 mm, 2-3 mm, 3-4 mm, 4-5 mm, 5-6 mm, 6-7 mm, 7-8 mm
- Label kinds: {'polygon': 459, 'bbox': 242} -> mixed bbox+polygon: segmentation would drop bbox-only instances
- Image sizes: {'640x640': 389}
- Source groups (original photos): 175, images per group: 2.22
- Exact duplicate files: 55
- Near-duplicate group clusters (pHash): 0
- **Source groups leaking across splits: 0**
- Files with issues: 0

| split | images | groups | background | instances |
|---|---|---|---|---|
| train | 337 | 123 | 0 | {'0-2 mm': 100, '2-3 mm': 61, '3-4 mm': 103, '4-5 mm': 71, '5-6 mm': 99, '6-7 mm': 79, '7-8 mm': 87} |
| valid | 34 | 34 | 0 | {'0-2 mm': 4, '2-3 mm': 16, '3-4 mm': 6, '4-5 mm': 8, '5-6 mm': 13, '6-7 mm': 8, '7-8 mm': 7} |
| test | 18 | 18 | 0 | {'0-2 mm': 7, '2-3 mm': 6, '3-4 mm': 4, '4-5 mm': 3, '5-6 mm': 9, '6-7 mm': 4, '7-8 mm': 6} |

## tread_segmentation

- Source: https://universe.roboflow.com/tire-grooves/tire-treads/dataset/5 (license: CC BY 4.0)
- Classes (1): tread
- Label kinds: {'polygon': 399} -> all labels are polygons: usable for detection (boxes derived) and instance segmentation
- Image sizes: {'960x1280': 24, '3060x4080': 24, '899x1599': 24, '1200x1600': 24, '4080x3060': 5, '900x1600': 2}
- Source groups (original photos): 103, images per group: 1.0
- Exact duplicate files: 0
- Near-duplicate group clusters (pHash): 0
- **Source groups leaking across splits: 0**
- Files with issues: 0

| split | images | groups | background | instances |
|---|---|---|---|---|
| train | 103 | 103 | 0 | {'tread': 399} |
