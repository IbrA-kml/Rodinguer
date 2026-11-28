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
