# PNG → JPG v1.2

Requirements: macOS, ImageMagick (`brew install imagemagick`).

Run: `bash convert_ozon_mvideo.sh "/path/to/folder"`; or without an argument for interactive folder selection.

Converts PNG recursively to JPEG, white background for transparency, maximum JPEG size **900 KiB**, skips all folders named `HAIER`. If a same-basename JPG/JPEG exists, **replaces it** after validating the new output, then **deletes the PNG**. Also reports maximum JPEG size and unique pixel dimensions.

**Destructive:** back up source files. Detailed explanation in `README_RU.txt`.
