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
