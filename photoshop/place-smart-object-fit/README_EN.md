# Place Smart Object - Fit v1.8

An Adobe Photoshop ExtendScript (`.jsx`) that places an embedded or linked Smart Object using a user-selected fitting mode.

## Install and run

1. Open the destination document in Photoshop / Photoshop Beta.
2. Run **File > Scripts > Browse...** and select `Place_Smart_Object_Fit.jsx`.
3. Choose the image to place in the system file picker, which opens **first**.
4. Choose the fitting mode and Smart Object type in the next dialog, then click **Place**.

No notification is shown after a successful run. Errors are displayed with the processing stage and diagnostic information.

## Fitting modes, in dialog order

1. **Place as is (no additional transform)**: preserve Photoshop's initial placement; the script does not additionally resize or move the placed layer. Note that Photoshop's Place operation itself may auto-scale large sources or account for source resolution.
2. **Fit to selection width**: scale uniformly to the width of the original selection bounding box; align the centers of the layer and the selection. The height may extend beyond the selection.
3. **Fit to selection height**: scale uniformly to the height of the original selection bounding box; align the centers of the layer and the selection. The width may extend beyond the selection.
4. **Fit to document height**: scale uniformly to the full document height and center on the canvas. **Default.**
5. **Fit to document width**: scale uniformly to the full document width and center on the canvas.
6. **Match selection size and position (stretch)**: independently scale width and height to match the selection bounding rectangle, then center to the selection. This mode may distort the image.

Selection-dependent modes are disabled when the document has no active selection. No layer mask is created. For selection-based fitting the script temporarily saves the selection to an alpha channel, deselects during transformation, and restores the original selection afterward.

**Smart Object type:** Embedded (**default**) or Linked.

## Pixel geometry and resolution

Target and layer dimensions are measured in document pixel coordinates. The script does not change the resolution (DPI/PPI) of either document and does not round PPI to an integer. The transformation routines are inherited from v1.7 and use DOM layer resize/move with an Action Manager fallback; results are checked after transformation.

## Important notes

- Photoshop Beta's exact behavior may differ by version. The updated code has been syntax-checked and exercised in mocked API scenarios but has **not** been verified by running it in Photoshop Beta.
- Prior v1.7 reports indicated that Photoshop did not always apply scaling. This release adds fitting modes and English-only text; it does **not** claim that the Photoshop-specific scaling issue has been conclusively resolved. If a mode fails, use the included English diagnostics.
- The script removes the new layer if a placement or verification error occurs; the original selection is restored when possible.
- No external installation, `.ccx` package, or other plugin is required.
