# Smart Object → 100% Document Scale — v1.1

Photoshop ExtendScript (`.jsx`) that resizes the **entire document** according to the **smaller** of the selected Smart Object's two current transform scale percentages. The smaller axis should become approximately **100%**, while the larger one will be at or above 100%.

## What's new in v1.1

- **Nonuniform X/Y scaling is supported.** The script no longer rejects a Smart Object merely because its horizontal and vertical scales differ.
- Resize factor = `100% / min(current X%, current Y%)`.
- The settings dialog displays both source percentages, which axis determines the resize, and the expected percentages afterward.
- The final verification checks the smaller axis against 100% and the other axis against its expected result. It does **not** require both axes to equal 100%.

**Example:** A 60% wide / 80% high Smart Object causes the entire document to grow by 166.667%. The object's resulting scale should be about **100% wide / 133.333% high**.

If one axis is already at 100% and the other is larger, no document resizing is necessary.

## Usage

1. Open the document in Photoshop and select one Smart Object layer.
2. Choose **File → Scripts → Browse…**, and select `Smart_Object_Document_100.jsx`.
3. Review the current X/Y scaling and proposed document dimensions.
4. Choose a resampling algorithm and press **Resize Document**.

## Resampling choices

- Automatic
- Preserve Details (enlargement)
- Preserve Details 2.0
- Bicubic Smoother (enlargement)
- Bicubic Sharper (reduction)
- Bicubic (smooth gradients) **(default)**
- Nearest Neighbor (hard edges)
- Bilinear

The Reduce Noise control is available for the Preserve Details algorithms.

## Behavior and limitations

- The **entire document** is resampled; the selected Smart Object is **not transformed individually**. All other layers may be affected, so save a copy first.
- The document PPI is preserved, including fractional values.
- Original Smart Object dimensions, its source PPI, the document PPI and its transform corners are used in the calculations.
- Uniform or nonuniform scaling, optionally combined with simple rotation, is supported.
- Skew, perspective and complex warp transformations are not supported because their independent X/Y scales cannot be determined reliably from the available corners.
- Pixel dimensions are rounded to whole pixels; the final transform may deviate slightly from the calculated percentages.
- No success alert is shown. Any error, including failed post-resize verification, is reported with its stage. Undo can restore a document that was already resized.

## Verification

The script was syntactically checked and its actual geometry/target-size functions were exercised with mocked Photoshop transform descriptors for uniform and nonuniform scaling, rotations and fractional PPI. It has **not** been executed in Photoshop Beta in this environment.
