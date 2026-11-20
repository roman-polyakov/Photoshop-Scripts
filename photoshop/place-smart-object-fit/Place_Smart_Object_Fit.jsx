#target photoshop

/*
 * Place Smart Object - Fit v1.8 (2026-11-04)
 * Photoshop ExtendScript / JSX.
 *
 * File chooser first, then settings dialog.
 * Place as-is, fit to document width/height, fit to selection width/height,
 * or match both selection dimensions and position (nonuniform scaling).
 * Embedded or linked Smart Object; defaults: height + embedded.
 * No mask, no resampling of source, no document DPI changes.
 *
 * v1.8: English-only UI, errors, and comments; no success alerts.
 * Read BOTH visible pixel bounds and the Smart Object transform quad.
 * Scale/translate with DOM first and validate each step using independent
 * measurements. If no change is observed, use a layer-targeted AM fallback.
 */

(function () {
    if (app.documents.length === 0) {
        alert("Open a destination Photoshop document first.");
        return;
    }

    var doc = app.activeDocument;
    var sourceFile = File.openDialog("Select a file to place as a Smart Object");
    if (sourceFile === null) { return; }
    if (!sourceFile.exists) {
        alert("File not found:\n" + sourceFile.fsName);
        return;
    }
    if (sourceFile.length === 0) {
        alert("The selected file is empty:\n" + sourceFile.fsName);
        return;
    }

    var oldUnits = app.preferences.rulerUnits;
    var options = null;
    var placedLayer = null;
    var savedSelectionChannel = null;
    var stage = "Starting";
    var failure = null;
    var restoreError = null;
    var resultRect = null;
    var selectionRect = null;
    var measurementMethod = "";
    var transformReport = [];
    var originalActiveChannels = null;
    var done = false;

    try {
        // IMPORTANT: obtain all ruler-based DOM values with pixel ruler units,
        // rather than relying on unit conversion at different source/target PPI.
        app.preferences.rulerUnits = Units.PIXELS;
        app.activeDocument = doc;
        originalActiveChannels = snapshotActiveChannels();

        var canvas = {
            left: 0,
            top: 0,
            right: doc.width.as("px"),
            bottom: doc.height.as("px")
        };
        canvas.width = canvas.right;
        canvas.height = canvas.bottom;
        validateRect(canvas, "Document canvas");

        stage = "Reading current selection";
        selectionRect = getSelectionRect(doc);

        // Only now show parameters, AFTER the native file selector.
        options = showSettings(sourceFile, selectionRect !== null);
        if (options === null) { return; }

        var goal = usesSelection(options.fit) ? selectionRect : canvas;
        if (usesSelection(options.fit)) {
            if (selectionRect === null) {
                throw new Error("The selected placement mode requires an active selection.");
            }

            // Preserve even feathered, irregular selections without using a mask.
            stage = "Saving selection";
            savedSelectionChannel = doc.channels.add();
            savedSelectionChannel.name = "__PlaceSO_Selection_Temporary__";
            doc.selection.store(savedSelectionChannel, SelectionType.REPLACE);
            // Creating an alpha channel can change the active edit channels.
            // Transforming while editing the alpha channel can fail with
            // "initial bounding rectangle is empty" even for a visible SO.
            stage = "Switching back to color channels";
            activateColorChannels();

            // IMPORTANT: transforming with an active selection can restrict
            // the transformation to selected pixels instead of the full layer.
            stage = "Deselecting before placement";
            doc.selection.deselect();
        }

        stage = "Placing Smart Object";
        activateColorChannels();
        placeSmart(sourceFile, options.linked);
        placedLayer = doc.activeLayer;
        if (!placedLayer || placedLayer.typename !== "ArtLayer" ||
            placedLayer.kind !== LayerKind.SMARTOBJECT) {
            throw new Error("The Place command did not create a Smart Object layer.");
        }

        // The as-is mode deliberately does not resize or reposition the layer.
        // Photoshop's native Place command may apply its own initial placement.
        if (options.fit !== "as_is") {
            stage = "Measuring Smart Object bounds after placement";
            var initialGeometry = inspectGeometry(placedLayer);
            transformReport.push("Before scaling: " + dumpGeometry(initialGeometry));
            var metric = chooseInitialMetric(initialGeometry);
            if (!metric) {
                throw new Error("Unable to read the placed layer bounds.\n" +
                    dumpGeometry(initialGeometry));
            }
            measurementMethod = metric;

            stage = "Scaling the entire Smart Object";
            metric = scaleToGoal(placedLayer, goal, options.fit, metric);

            stage = "Centering the Smart Object";
            metric = centerOnGoal(placedLayer, goal, metric);

            stage = "Verifying final dimensions and position";
            var finalGeometry = inspectGeometry(placedLayer);
            transformReport.push("Final: " + dumpGeometry(finalGeometry));
            resultRect = getByMetric(finalGeometry, metric);
            validateRect(resultRect, "Smart Object after transformation");
            measurementMethod = metric;
            verifyResult(resultRect, goal, options.fit, 1.75);
        }

        done = true;
    } catch (e) {
        failure = "Place Smart Object - Fit v1.8\n\n" +
            "Stage: " + stage + "\n" +
            "File: " + sourceFile.fsName + "\n\n" +
            "Error: " + errText(e) +
            (transformReport.length ? "\n\nDiagnostics:\n" + transformReport.join("\n") : "");

        // Remove only the layer created by this script.
        if (placedLayer !== null) {
            try { app.activeDocument = doc; placedLayer.remove(); }
            catch (removeError) {
                failure += "\n\nCould not remove the newly placed layer: " +
                    errText(removeError);
            }
        }
    } finally {
        // Restore selection and remove the temporary alpha channel.
        if (savedSelectionChannel !== null) {
            try {
                app.activeDocument = doc;
                doc.selection.load(savedSelectionChannel, SelectionType.REPLACE);
            } catch (e1) {
                restoreError = "Could not restore the original selection: " + errText(e1);
            }
            try {
                savedSelectionChannel.remove();
            } catch (e2) {
                restoreError = (restoreError ? restoreError + "\n" : "") +
                    "Could not remove the temporary selection channel: " + errText(e2);
            }
        }
        if (originalActiveChannels !== null && originalActiveChannels.length > 0) {
            try {
                app.activeDocument = doc;
                doc.activeChannels = originalActiveChannels;
            } catch (channelRestoreError) {
                restoreError = (restoreError ? restoreError + "\n" : "") +
                    "Could not restore the original active channels: " +
                    errText(channelRestoreError);
            }
        }
        try { app.preferences.rulerUnits = oldUnits; }
        catch (ignored) {}
    }

    if (failure !== null) {
        if (restoreError !== null) { failure += "\n\n" + restoreError; }
        if (failure.indexOf("initial bounding rectangle is empty") >= 0) {
            failure += "\n\nTip: Photoshop reports an empty transform rectangle. " +
                "Check whether the placed file contains visible pixels and " +
                "can be transformed manually after File > Place Embedded.";
        }
        alert(failure);
    } else if (done && restoreError !== null) {
        // No success message: this alert reports only a cleanup failure.
        alert("The Smart Object was placed, but cleanup failed:\n" + restoreError);
    }

    // --------------------- SETTINGS ---------------------

    function showSettings(file, hasSelection) {
        var w = new Window("dialog", "Place Smart Object - Fit v1.8");
        w.orientation = "column";
        w.alignChildren = "fill";
        w.spacing = 11;
        w.margins = 18;

        var nameGroup = w.add("panel", undefined, "Selected file");
        nameGroup.margins = 12;
        nameGroup.alignChildren = "left";
        var name = nameGroup.add("statictext", undefined, decodeFileName(file.name));
        name.characters = 52;
        name.helpTip = file.fsName;

        var fit = w.add("panel", undefined, "Size and position");
        fit.orientation = "column";
        fit.alignChildren = "left";
        fit.spacing = 7;
        fit.margins = 12;

        // New options appear first, as requested.
        var asIs = fit.add("radiobutton", undefined, "Place as is (no additional transform)");
        var bySelectionWidth = fit.add("radiobutton", undefined, "Fit to selection width");
        var bySelectionHeight = fit.add("radiobutton", undefined, "Fit to selection height");
        var byHeight = fit.add("radiobutton", undefined, "Fit to document height");
        var byWidth = fit.add("radiobutton", undefined, "Fit to document width");
        var bySelection = fit.add("radiobutton", undefined,
            "Match selection size and position (stretch)");

        bySelectionWidth.enabled = hasSelection;
        bySelectionHeight.enabled = hasSelection;
        bySelection.enabled = hasSelection;
        byHeight.value = true;
        if (!hasSelection) {
            var warning = fit.add("statictext", undefined,
                "Selection modes are unavailable: no active selection.");
            warning.enabled = false;
        }

        var kind = w.add("panel", undefined, "Smart Object type");
        kind.orientation = "column";
        kind.alignChildren = "left";
        kind.spacing = 7;
        kind.margins = 12;
        var embedded = kind.add("radiobutton", undefined, "Embedded Smart Object");
        var linked = kind.add("radiobutton", undefined, "Linked Smart Object");
        embedded.value = true;

        var help = w.add("statictext", undefined,
            "Selection width/height modes keep proportions and center the object. " +
            "Match selection mode stretches to both dimensions. No mask is created.",
            {multiline: true});
        help.characters = 54;

        var actions = w.add("group");
        actions.alignment = "right";
        actions.add("button", undefined, "Cancel", {name: "cancel"});
        actions.add("button", undefined, "Place", {name: "ok"});
        w.center();
        if (w.show() !== 1) { return null; }
        return {
            fit: asIs.value ? "as_is" :
                (bySelectionWidth.value ? "selection_width" :
                (bySelectionHeight.value ? "selection_height" :
                (bySelection.value ? "selection" :
                (byWidth.value ? "width" : "height")))),
            linked: linked.value === true
        };
    }

    function usesSelection(fitMode) {
        return fitMode === "selection" ||
            fitMode === "selection_width" ||
            fitMode === "selection_height";
    }

    function decodeFileName(s) {
        try { return decodeURI(s); } catch (e) { return String(s); }
    }

    // --------------------- SELECTION ---------------------

    function getSelectionRect(d) {
        try {
            var b = d.selection.bounds;
            if (!b) { return null; }
            var out = makeRect(b[0].as("px"), b[1].as("px"),
                               b[2].as("px"), b[3].as("px"), "selection.bounds");
            if (out.width <= 0 || out.height <= 0) { return null; }
            return out;
        } catch (e) { return null; }
    }

    // --------------------- ACTIVE COLOR CHANNELS ---------------------

    function snapshotActiveChannels() {
        try {
            var src = doc.activeChannels;
            var out = [];
            for (var i = 0; i < src.length; i++) { out.push(src[i]); }
            return out;
        } catch (e) { return null; }
    }

    function activateColorChannels() {
        // A previously created alpha channel must not remain the editing
        // target while placing, scaling, or translating the Smart Object.
        var components = doc.componentChannels;
        if (components && components.length > 0) {
            doc.activeChannels = components;
        }
    }

    // --------------------- PLACE ---------------------

    function placeSmart(file, linked) {
        var s = function (v) { return stringIDToTypeID(v); };
        var d = new ActionDescriptor();
        d.putPath(s("null"), file);
        d.putBoolean(s("linked"), linked);
        d.putEnumerated(s("freeTransformCenterState"),
            s("quadCenterState"), s("QCSAverage"));
        executeAction(s("placeEvent"), d, DialogModes.NO);
    }

    // --------------------- GEOMETRY ---------------------

    function makeRect(left, top, right, bottom, method) {
        return {
            left: left, top: top, right: right, bottom: bottom,
            width: right - left, height: bottom - top,
            method: method
        };
    }

    function validateRect(r, label) {
        if (r === null || !isFinite(r.left) || !isFinite(r.top) ||
            !isFinite(r.right) || !isFinite(r.bottom) ||
            !isFinite(r.width) || !isFinite(r.height) ||
            r.width <= 0 || r.height <= 0) {
            throw new Error(label + ": empty or invalid bounds. " +
                "The source might be fully transparent or contain invalid size metadata.");
        }
    }

    function readQuadValues(list) {
        if (!list || list.count < 8) { return null; }
        var xs = [];
        var ys = [];
        for (var i = 0; i < 4; i++) {
            var x = list.getDouble(2 * i);
            var y = list.getDouble(2 * i + 1);
            if (!isFinite(x) || !isFinite(y)) { return null; }
            xs.push(x); ys.push(y);
        }
        return makeRect(Math.min.apply(Math, xs), Math.min.apply(Math, ys),
                        Math.max.apply(Math, xs), Math.max.apply(Math, ys),
                        "Smart Object transform quad");
    }

    // --------------------- TWO INDEPENDENT GEOMETRY READINGS ---------------------

    function getDomRect(layer) {
        var b = null;
        var method = "Layer pixel bounds";
        try {
            b = layer.boundsNoEffects;
            method = "Layer boundsNoEffects, pixels";
        } catch (ignored) {}
        if (!b || b.length !== 4) {
            try { b = layer.bounds; method = "Layer bounds, pixels"; }
            catch (ignored2) { return null; }
        }
        try {
            var rect = makeRect(b[0].as("px"), b[1].as("px"),
                                b[2].as("px"), b[3].as("px"), method);
            return validRect(rect) ? rect : null;
        } catch (ignored3) { return null; }
    }

    function getQuadRect(layer) {
        app.activeDocument = doc;
        doc.activeLayer = layer;
        try {
            var ref = new ActionReference();
            ref.putIdentifier(charIDToTypeID("Lyr "), layer.id);
            var layerDesc = executeActionGet(ref);
            var kMore = stringIDToTypeID("smartObjectMore");
            if (!layerDesc.hasKey(kMore)) { return null; }
            var more = layerDesc.getObjectValue(kMore);
            var names = ["transform", "nonAffineTransform"];
            for (var i = 0; i < names.length; i++) {
                var key = stringIDToTypeID(names[i]);
                if (!more.hasKey(key)) { continue; }
                var quad = readQuadValues(more.getList(key));
                if (validRect(quad)) { return quad; }
            }
        } catch (ignored) {}
        return null;
    }

    function inspectGeometry(layer) {
        app.activeDocument = doc;
        doc.activeLayer = layer;
        return { dom: getDomRect(layer), quad: getQuadRect(layer) };
    }

    function validRect(r) {
        return !!r && isFinite(r.left) && isFinite(r.top) &&
            isFinite(r.right) && isFinite(r.bottom) &&
            isFinite(r.width) && isFinite(r.height) &&
            r.width > 0 && r.height > 0;
    }

    function getByMetric(geometry, metric) {
        if (metric === "dom") { return geometry.dom; }
        if (metric === "quad") { return geometry.quad; }
        return null;
    }

    function chooseInitialMetric(geometry) {
        // DOM bounds are in document pixels, independent of print DPI.
        // AM transform quads are used only when the DOM has no useful bounds.
        return validRect(geometry.dom) ? "dom" :
            (validRect(geometry.quad) ? "quad" : null);
    }

    function changedDimensions(a, b) {
        return validRect(a) && validRect(b) &&
            (Math.abs(a.width - b.width) > 0.12 ||
             Math.abs(a.height - b.height) > 0.12);
    }

    function changedPosition(a, b) {
        return validRect(a) && validRect(b) &&
            (Math.abs(a.left - b.left) > 0.12 ||
             Math.abs(a.top - b.top) > 0.12 ||
             Math.abs(a.right - b.right) > 0.12 ||
             Math.abs(a.bottom - b.bottom) > 0.12);
    }

    function chooseObservedMetric(before, after, preferred, test) {
        // IMPORTANT: Smart Object quad data and DOM layer.bounds can update
        // differently across Photoshop builds. Never issue repeated relative
        // transforms solely because ONE of these readings did not change.
        var changed = test === "size" ? changedDimensions : changedPosition;
        if (changed(before.dom, after.dom)) { return "dom"; }
        if (changed(before.quad, after.quad)) { return "quad"; }
        return null;
    }

    function dumpGeometry(g) {
        return "DOM=" + (validRect(g.dom) ? formatRect(g.dom) : "unavailable") +
            "; QUAD=" + (validRect(g.quad) ? formatRect(g.quad) : "unavailable");
    }

    function domScale(layer, sx, sy) {
        app.activeDocument = doc;
        doc.activeLayer = layer;
        layer.resize(sx, sy, AnchorPosition.MIDDLECENTER);
    }

    function actionScale(layer, sx, sy) {
        app.activeDocument = doc;
        doc.activeLayer = layer;
        var c = function (v) { return charIDToTypeID(v); };
        var d = new ActionDescriptor();
        var ref = new ActionReference();
        // Explicitly target the newly placed LAYER, not the current path.
        ref.putIdentifier(c("Lyr "), layer.id);
        d.putReference(c("null"), ref);
        d.putEnumerated(c("FTcs"), c("QCSt"), c("Qcsa"));
        d.putUnitDouble(c("Wdth"), c("#Prc"), sx);
        d.putUnitDouble(c("Hght"), c("#Prc"), sy);
        d.putBoolean(c("Lnkd"), false);
        executeAction(c("Trnf"), d, DialogModes.NO);
    }

    function actionMove(layer, dx, dy) {
        app.activeDocument = doc;
        doc.activeLayer = layer;
        var c = function (v) { return charIDToTypeID(v); };
        var d = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putIdentifier(c("Lyr "), layer.id);
        d.putReference(c("null"), ref);
        d.putEnumerated(c("FTcs"), c("QCSt"), c("Qcsa"));
        var offset = new ActionDescriptor();
        offset.putUnitDouble(c("Hrzn"), c("#Pxl"), dx);
        offset.putUnitDouble(c("Vrtc"), c("#Pxl"), dy);
        d.putObject(c("Ofst"), c("Ofst"), offset);
        d.putUnitDouble(c("Wdth"), c("#Prc"), 100);
        d.putUnitDouble(c("Hght"), c("#Prc"), 100);
        executeAction(c("Trnf"), d, DialogModes.NO);
    }

    function scaleToGoal(layer, goal, fit, preferred) {
        var metric = preferred;
        for (var i = 0; i < 3; i++) {
            var before = inspectGeometry(layer);
            var rect = getByMetric(before, metric);
            validateRect(rect, "Bounds before scaling");
            var sx, sy;
            if (fit === "selection") {
                // Stretch to match both selection dimensions exactly.
                if (Math.abs(rect.width - goal.width) < 0.75 &&
                    Math.abs(rect.height - goal.height) < 0.75) { return metric; }
                sx = goal.width / rect.width * 100;
                sy = goal.height / rect.height * 100;
            } else {
                // All remaining fit modes preserve the object's aspect ratio.
                var fitToWidth = fit === "width" || fit === "selection_width";
                var current = fitToWidth ? rect.width : rect.height;
                var target = fitToWidth ? goal.width : goal.height;
                if (Math.abs(target - current) < 0.75) { return metric; }
                sx = sy = target / current * 100;
            }
            if (!isFinite(sx) || !isFinite(sy) || sx <= 0 || sy <= 0) {
                throw new Error("Invalid scale percentages: " + sx + ", " + sy);
            }
            transformReport.push("Scale pass " + (i + 1) +
                ": W=" + round2(sx) + "%, H=" + round2(sy) + "%, metric=" + metric);

            var domError = null;
            try { domScale(layer, sx, sy); }
            catch (e) { domError = errText(e); }
            var after = inspectGeometry(layer);
            transformReport.push("After DOM.resize: " + dumpGeometry(after) +
                (domError ? "; error: " + domError : ""));
            var observed = chooseObservedMetric(before, after, metric, "size");
            if (observed) { metric = observed; continue; }

            // No change in EITHER reading: only now try the Action Manager.
            var amError = null;
            try { actionScale(layer, sx, sy); }
            catch (e2) { amError = errText(e2); }
            var afterAm = inspectGeometry(layer);
            transformReport.push("After AM.Transform: " + dumpGeometry(afterAm) +
                (amError ? "; error: " + amError : ""));
            observed = chooseObservedMetric(after, afterAm, metric, "size");
            if (!observed) {
                throw new Error("Photoshop did not change the layer size through either " +
                    "ArtLayer.resize or Action Manager.\n" +
                    "DOM: " + (domError || "no explicit error") +
                    "\nAM: " + (amError || "no explicit error"));
            }
            metric = observed;
        }
        return metric;
    }

    function centerOnGoal(layer, goal, metric) {
        for (var i = 0; i < 3; i++) {
            var before = inspectGeometry(layer);
            var rect = getByMetric(before, metric);
            validateRect(rect, "Bounds before translation");
            var dx = (goal.left + goal.right - rect.left - rect.right) / 2;
            var dy = (goal.top + goal.bottom - rect.top - rect.bottom) / 2;
            if (Math.abs(dx) < 0.7 && Math.abs(dy) < 0.7) { return metric; }
            transformReport.push("Move pass " + (i + 1) +
                ": X=" + round2(dx) + " px, Y=" + round2(dy) + " px");
            var domError = null;
            try {
                doc.activeLayer = layer;
                layer.translate(new UnitValue(dx, "px"), new UnitValue(dy, "px"));
            } catch (e) { domError = errText(e); }
            var after = inspectGeometry(layer);
            transformReport.push("After DOM.translate: " + dumpGeometry(after) +
                (domError ? "; error: " + domError : ""));
            var observed = chooseObservedMetric(before, after, metric, "position");
            if (observed) { metric = observed; continue; }

            var amError = null;
            try { actionMove(layer, dx, dy); }
            catch (e2) { amError = errText(e2); }
            var afterAm = inspectGeometry(layer);
            transformReport.push("After AM.Move: " + dumpGeometry(afterAm) +
                (amError ? "; error: " + amError : ""));
            observed = chooseObservedMetric(after, afterAm, metric, "position");
            if (!observed) {
                throw new Error("Photoshop did not move the layer through either " +
                    "ArtLayer.translate or Action Manager.\n" +
                    "DOM: " + (domError || "no explicit error") +
                    "\nAM: " + (amError || "no explicit error"));
            }
            metric = observed;
        }
        return metric;
    }

    function verifyResult(actual, goal, mode, tolerance) {
        var ex = (goal.left + goal.right) / 2;
        var ey = (goal.top + goal.bottom) / 2;
        var ax = (actual.left + actual.right) / 2;
        var ay = (actual.top + actual.bottom) / 2;
        var dw = Math.abs(actual.width - goal.width);
        var dh = Math.abs(actual.height - goal.height);
        var dcx = Math.abs(ax - ex);
        var dcy = Math.abs(ay - ey);
        var widthOnly = mode === "width" || mode === "selection_width";
        var heightOnly = mode === "height" || mode === "selection_height";
        var sizeFailed = mode === "selection" ?
            (dw > tolerance || dh > tolerance) :
            (widthOnly ? dw > tolerance :
            (heightOnly ? dh > tolerance : false));
        if (sizeFailed || dcx > tolerance || dcy > tolerance) {
            throw new Error("Smart Object bounds do not match the target.\n" +
                "Target: " + formatRect(goal) + "\n" +
                "Actual: " + formatRect(actual) + "\n" +
                "Width/height differences: " + round2(dw) + " x " + round2(dh) +
                " px; center offsets: " + round2(dcx) + " x " + round2(dcy) +
                " px.\nMeasurement method: " + actual.method);
        }
    }

    function round2(x) { return String(Math.round(x * 100) / 100); }
    function formatRect(r) {
        return round2(r.width) + " x " + round2(r.height) +
               " px, X=" + round2(r.left) + ", Y=" + round2(r.top);
    }
    function errText(e) { return e && e.message ? e.message : String(e); }
})();
