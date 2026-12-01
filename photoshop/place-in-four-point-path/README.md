# Placi — Place in Four-Point Path

**Current version: v1.1** · Photoshop ExtendScript (`.jsx`).

[Download Placi.jsx](./Placi.jsx)

Places an image into a four-corner path using a quadrilateral perspective transform.

## What's new in v1.1

The placement dialog now includes **four radio buttons with coordinates** corresponding to the target path's four corners:

- Top left — X, Y
- Top right — X, Y
- Bottom right — X, Y
- Bottom left — X, Y (**default**)

The selected target point becomes the location of the **placed image's bottom-left corner**. Changing the radio button rotates which target corner receives this source corner. The other three corners are assigned around the path in order, preserving orientation rather than mirroring the image.

Coordinates are displayed with up to three decimal places and use the path coordinates returned by Photoshop.

## How to use

1. Open a Photoshop document and create a four-anchor path, or select exactly four anchors in an existing path using the Direct Selection Tool.
2. Run **File → Scripts → Browse…** and choose `Placi.jsx`.
3. In the **Perspective Placement** dialog, choose the target point for the placed image's bottom-left corner.
4. Select a placement mode: **Transform current layer**, **Place as Layer**, **Place as Smart Object**, or **Place as Linked Smart Object** (default).
5. Click **OK**. If a new file is needed, select it in the file chooser.

A selected corner is a **correspondence anchor for the perspective transform**, not merely a translation point. The image fills the four-corner quadrilateral.

## Notes

- The source script's existing quadrilateral detection, mode choices and transform mechanism are retained.
- The script uses Photoshop's path/transform coordinate system; visually verify results on documents with unusual DPI or transformed paths.
- JSX support in Photoshop Beta may differ; test on a duplicate document before production.
- The new corner-choice UI and mapping have not been tested inside Photoshop yet.

