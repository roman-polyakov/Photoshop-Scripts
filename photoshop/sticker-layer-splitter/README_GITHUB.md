# Sticker Layer Splitter v1.2

Photoshop Beta **File → Scripts → Browse…** → `Sticker_Layer_Splitter.psjs`.

Select one RGB pixel layer with separate objects on transparency. The script reads alpha in strips, detects connected regions, creates one layer per region, preserves the source layer but hides it, and groups the new layers. Fully transparent gaps separate stickers; diagonal touching pixels are connected by default (8-connectivity).

Run on a copy of the document first. Tested with programmatic models; actual Photoshop Beta compatibility is not guaranteed. See `README_RU.md` for settings and limits.
