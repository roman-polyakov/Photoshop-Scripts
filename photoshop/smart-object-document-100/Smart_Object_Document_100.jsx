#target photoshop

/*
 * Smart Object -> 100% Document Scale
 * Version 1.1
 *
 * Resizes the entire Photoshop document so that the currently selected
 * Smart Object's smaller X/Y scale becomes approximately 100%.
 * If its scaling is nonuniform, the larger scale will remain above 100%.
 *
 * The document resolution (PPI) is preserved, including fractional values.
 * The selected Smart Object is never transformed independently.
 *
 * Supports uniform or nonuniform scaling and optional rotation. Perspective,
 * skew, and complex warps are rejected because independent X/Y scale
 * percentages cannot be determined reliably from such a transform.
 */

(function () {
    var TITLE = "Smart Object -> 100% Document Scale";
    var MAX_DOCUMENT_SIDE = 300000;
    var GEOMETRY_TOLERANCE = 0.003;       // Relative: 0.3%
    var VERIFICATION_TOLERANCE = 0.005;   // Relative: 0.5%

    var METHODS = [
        { label: "Automatic", id: "bicubicAutomatic" },
        { label: "Preserve Details (enlargement)", id: "preserveDetailsUpscale", noise: true },
        { label: "Preserve Details 2.0", id: "deepUpscale", noise: true },
        { label: "Bicubic Smoother (enlargement)", id: "bicubicSmoother" },
        { label: "Bicubic Sharper (reduction)", id: "bicubicSharper" },
        { label: "Bicubic (smooth gradients)", id: "bicubic" },
        { label: "Nearest Neighbor (hard edges)", id: "nearestNeighbor" },
        { label: "Bilinear", id: "bilinear" }
    ];

    function s2t(value) { return stringIDToTypeID(value); }
    function c2t(value) { return charIDToTypeID(value); }

    function finitePositive(value) {
        return typeof value === "number" && isFinite(value) && value > 0;
    }

    function numberFromDescriptor(desc, key) {
        try { return desc.getDouble(key); } catch (e1) {}
        try { return desc.getUnitDoubleValue(key); } catch (e2) {}
        try { return desc.getInteger(key); } catch (e3) {}
        throw new Error("Cannot read a numeric Smart Object property.");
    }

    function numberFromList(list, index) {
        try { return list.getDouble(index); } catch (e1) {}
        try { return list.getUnitDoubleValue(index); } catch (e2) {}
        throw new Error("Cannot read Smart Object transform coordinates.");
    }

    function length2d(dx, dy) {
        return Math.sqrt(dx * dx + dy * dy);
    }

    function relativeDifference(a, b) {
        return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));
    }

    function getSelectedSmartObjectInfo(doc) {
        var selected = doc.activeLayer;
        if (!selected || selected.typename !== "ArtLayer" || selected.kind !== LayerKind.SMARTOBJECT) {
            throw new Error("Select exactly one Smart Object layer before running this script.");
        }

        var ref = new ActionReference();
        ref.putEnumerated(c2t("Lyr "), c2t("Ordn"), c2t("Trgt"));
        var layerDesc = executeActionGet(ref);
        if (!layerDesc.hasKey(s2t("smartObjectMore"))) {
            throw new Error("The selected layer does not expose Smart Object transform data.");
        }

        var so = layerDesc.getObjectValue(s2t("smartObjectMore"));
        var size = so.getObjectValue(s2t("size"));
        var contentWidth = numberFromDescriptor(size, s2t("width"));
        var contentHeight = numberFromDescriptor(size, s2t("height"));
        if (!finitePositive(contentWidth) || !finitePositive(contentHeight)) {
            throw new Error("The Smart Object reports invalid original dimensions.");
        }

        if (!so.hasKey(s2t("resolution"))) {
            throw new Error("The Smart Object's source PPI is unavailable. Cannot determine its actual transform percentage safely.");
        }
        var contentPpi = numberFromDescriptor(so, s2t("resolution"));
        var documentPpi = Number(doc.resolution);
        if (!finitePositive(contentPpi) || !finitePositive(documentPpi)) {
            throw new Error("The source or document resolution is invalid.");
        }

        if (!so.hasKey(s2t("transform"))) {
            throw new Error("The Smart Object transform information is unavailable.");
        }
        var trans = so.getList(s2t("transform"));
        if (trans.count < 8) {
            throw new Error("The Smart Object has incomplete transform coordinates.");
        }

        // Order: top-left, top-right, bottom-right, bottom-left.
        var p = [];
        for (var i = 0; i < 4; i++) {
            p.push({ x: numberFromList(trans, i * 2), y: numberFromList(trans, i * 2 + 1) });
        }

        var vx = { x: p[1].x - p[0].x, y: p[1].y - p[0].y };
        var vy = { x: p[3].x - p[0].x, y: p[3].y - p[0].y };
        var top = length2d(vx.x, vx.y);
        var bottom = length2d(p[2].x - p[3].x, p[2].y - p[3].y);
        var left = length2d(vy.x, vy.y);
        var right = length2d(p[2].x - p[1].x, p[2].y - p[1].y);
        if (!finitePositive(top) || !finitePositive(bottom) ||
            !finitePositive(left) || !finitePositive(right)) {
            throw new Error("The Smart Object transform rectangle is empty.");
        }

        // Reject skew and perspective: for these transforms, the independent
        // axis scales are not reliably represented by the edge lengths.
        // Uniform and nonuniform scaling, with or without rotation, are allowed.
        var orthogonality = Math.abs(vx.x * vy.x + vx.y * vy.y) / (top * left);
        if (relativeDifference(top, bottom) > GEOMETRY_TOLERANCE ||
            relativeDifference(left, right) > GEOMETRY_TOLERANCE ||
            orthogonality > GEOMETRY_TOLERANCE) {
            throw new Error(
                "This Smart Object is skewed or perspective-distorted. " +
                "Its X/Y scaling cannot be determined reliably."
            );
        }

        var displayedWidth = (top + bottom) / 2;
        var displayedHeight = (left + right) / 2;
        var scaleX = (displayedWidth / contentWidth) * (contentPpi / documentPpi);
        var scaleY = (displayedHeight / contentHeight) * (contentPpi / documentPpi);
        if (!finitePositive(scaleX) || !finitePositive(scaleY)) {
            throw new Error("The calculated Smart Object scale is invalid.");
        }
        var minimumScale = Math.min(scaleX, scaleY);
        var smallerAxis = scaleX <= scaleY ? "width (X)" : "height (Y)";

        return {
            layerName: selected.name,
            scaleX: scaleX,
            scaleY: scaleY,
            scale: minimumScale,
            smallerAxis: smallerAxis,
            documentPpi: documentPpi,
            contentPpi: contentPpi,
            contentWidth: contentWidth,
            contentHeight: contentHeight
        };
    }

    function formatNumber(value, places) {
        var factor = Math.pow(10, places);
        return String(Math.round(value * factor) / factor);
    }

    function getTarget(doc, info) {
        var originalWidth = Math.round(doc.width.as("px"));
        var originalHeight = Math.round(doc.height.as("px"));
        var factor = 1 / info.scale;
        var targetWidth = Math.round(originalWidth * factor);
        var targetHeight = Math.round(originalHeight * factor);

        if (!finitePositive(factor) || targetWidth < 1 || targetHeight < 1 ||
            targetWidth > MAX_DOCUMENT_SIDE || targetHeight > MAX_DOCUMENT_SIDE) {
            throw new Error(
                "The required document size is outside Photoshop's supported pixel range. " +
                "Calculated: " + targetWidth + " x " + targetHeight + " px."
            );
        }
        return {
            width: originalWidth,
            height: originalHeight,
            targetWidth: targetWidth,
            targetHeight: targetHeight,
            factor: factor
        };
    }

    function showSettings(info, dimensions) {
        var dlg = new Window("dialog", TITLE);
        dlg.orientation = "column";
        dlg.alignChildren = "fill";
        dlg.spacing = 10;
        dlg.margins = 18;

        var summary = dlg.add("panel", undefined, "Scale information");
        summary.orientation = "column";
        summary.alignChildren = "left";
        summary.margins = 12;
        summary.spacing = 5;
        var nameText = summary.add("statictext", undefined, "Smart Object: " + info.layerName);
        nameText.characters = 50;
        summary.add("statictext", undefined,
            "Current scale: " + formatNumber(info.scaleX * 100, 3) + "% W  /  " +
            formatNumber(info.scaleY * 100, 3) + "% H");
        summary.add("statictext", undefined,
            "Resize based on smaller scale: " +
            formatNumber(info.scale * 100, 3) + "% (" + info.smallerAxis + ")");
        summary.add("statictext", undefined,
            "Expected after: " + formatNumber(info.scaleX / info.scale * 100, 3) + "% W  /  " +
            formatNumber(info.scaleY / info.scale * 100, 3) + "% H");
        summary.add("statictext", undefined,
            "Current document: " + dimensions.width + " x " + dimensions.height + " px");
        summary.add("statictext", undefined,
            "New document: " + dimensions.targetWidth + " x " + dimensions.targetHeight + " px");
        summary.add("statictext", undefined,
            "Document resolution: " + formatNumber(info.documentPpi, 5) + " PPI (unchanged)");

        var methodPanel = dlg.add("panel", undefined, "Resampling algorithm");
        methodPanel.orientation = "column";
        methodPanel.alignChildren = "fill";
        methodPanel.margins = 12;
        var labels = [];
        for (var i = 0; i < METHODS.length; i++) labels.push(METHODS[i].label);
        var methodList = methodPanel.add("dropdownlist", undefined, labels);
        methodList.selection = 5; // Bicubic (smooth gradients), matching the supplied screenshot.
        methodList.preferredSize.width = 345;

        var noiseRow = methodPanel.add("group");
        noiseRow.orientation = "row";
        noiseRow.alignChildren = "center";
        noiseRow.add("statictext", undefined, "Reduce Noise (0-100):");
        var noiseInput = noiseRow.add("edittext", undefined, "0");
        noiseInput.characters = 5;
        noiseRow.enabled = false;

        methodList.onChange = function () {
            var current = METHODS[methodList.selection.index];
            noiseRow.enabled = !!current.noise;
        };

        var note = dlg.add("statictext", undefined,
            "Image Size resampling affects the entire document, including other layers.",
            { multiline: true });
        note.preferredSize.width = 380;

        var buttons = dlg.add("group");
        buttons.alignment = "right";
        buttons.add("button", undefined, "Cancel", { name: "cancel" });
        var runButton = buttons.add("button", undefined, "Resize Document", { name: "ok" });

        var choice = null;
        runButton.onClick = function () {
            if (!methodList.selection) return;
            var method = METHODS[methodList.selection.index];
            var noise = Number(noiseInput.text);
            if (!isFinite(noise) || noise < 0 || noise > 100 || Math.floor(noise) !== noise) {
                alert("Reduce Noise must be a whole number from 0 to 100.");
                return;
            }
            choice = { id: method.id, label: method.label, noise: noise };
            dlg.close(1);
        };

        return dlg.show() === 1 ? choice : null;
    }

    function resizeDocument(doc, target, info, choice) {
        if (target.width === target.targetWidth && target.height === target.targetHeight) {
            return false;
        }

        // Image Size action is used because classic JSX DOM does not expose
        // Preserve Details 2.0 via ResampleMethod constants.
        var desc = new ActionDescriptor();
        desc.putUnitDouble(s2t("width"), s2t("pixelsUnit"), target.targetWidth);
        desc.putUnitDouble(s2t("height"), s2t("pixelsUnit"), target.targetHeight);
        desc.putUnitDouble(s2t("resolution"), s2t("densityUnit"), info.documentPpi);
        desc.putBoolean(s2t("constrainProportions"), true);
        desc.putBoolean(s2t("scaleStyles"), true);
        desc.putEnumerated(c2t("Intr"), s2t("interpolationType"), s2t(choice.id));
        if (choice.id === "preserveDetailsUpscale" || choice.id === "deepUpscale") {
            desc.putInteger(s2t("noise"), choice.noise);
        }
        executeAction(s2t("imageSize"), desc, DialogModes.NO);
        return true;
    }

    function run() {
        if (!app.documents.length) {
            alert(TITLE + "\n\nOpen a Photoshop document first.");
            return;
        }

        var phase = "Reading the selected Smart Object";
        try {
            var doc = app.activeDocument;
            var info = getSelectedSmartObjectInfo(doc);
            phase = "Calculating new document dimensions";
            var target = getTarget(doc, info);
            phase = "Showing resampling settings";
            var choice = showSettings(info, target);
            if (!choice) return;

            phase = "Resizing the document";
            var resized = resizeDocument(doc, target, info, choice);

            if (resized) {
                phase = "Verifying document resize";
                var newW = Math.round(doc.width.as("px"));
                var newH = Math.round(doc.height.as("px"));
                var newPpi = Number(doc.resolution);
                if (Math.abs(newW - target.targetWidth) > 1 ||
                    Math.abs(newH - target.targetHeight) > 1) {
                    throw new Error("Photoshop returned unexpected dimensions: " + newW +
                        " x " + newH + " px; expected " + target.targetWidth +
                        " x " + target.targetHeight + " px.");
                }
                if (Math.abs(newPpi - info.documentPpi) > 0.0002) {
                    throw new Error("Document PPI unexpectedly changed from " +
                        formatNumber(info.documentPpi, 6) + " to " + formatNumber(newPpi, 6) + ".");
                }

                phase = "Verifying Smart Object scale";
                var after = getSelectedSmartObjectInfo(doc);
                // The smaller axis should become 100%. With nonuniform source
                // scaling the larger axis intentionally stays above 100%.
                var expectedX = info.scaleX / info.scale;
                var expectedY = info.scaleY / info.scale;
                if (Math.abs(Math.min(after.scaleX, after.scaleY) - 1) > VERIFICATION_TOLERANCE ||
                    Math.abs(after.scaleX - expectedX) > VERIFICATION_TOLERANCE * Math.max(1, expectedX) ||
                    Math.abs(after.scaleY - expectedY) > VERIFICATION_TOLERANCE * Math.max(1, expectedY)) {
                    throw new Error(
                        "Document resized, but the Smart Object scale differs from the expected result.\n" +
                        "Expected: " + formatNumber(expectedX * 100, 3) + "% W / " +
                        formatNumber(expectedY * 100, 3) + "% H.\n" +
                        "Actual: " + formatNumber(after.scaleX * 100, 3) + "% W / " +
                        formatNumber(after.scaleY * 100, 3) + "% H.\n" +
                        "Use Undo if you need to restore the previous image size."
                    );
                }
            }
            // No success notification; the result can be seen in Image Size.
        } catch (e) {
            alert(TITLE + "\n\nStage: " + phase + "\n\n" + e.message);
        }
    }

    run();
})();
