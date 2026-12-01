#target photoshop

// Placi v1.1 - select the target corner for the placed image bottom-left corner.

(function () {

    if (app.documents.length === 0) {
        alert("Откройте документ.");
        return;
    }

    var doc = app.activeDocument;

    // Remember the layer that was active when the script started.
    // This layer will be used in "Current layer" mode.
    var originalActiveLayer = doc.activeLayer;

    var oldUnits = app.preferences.rulerUnits;
    var oldDialogs = app.displayDialogs;

    app.preferences.rulerUnits = Units.PIXELS;
    app.displayDialogs = DialogModes.NO;

    var POINT_TOLERANCE = 0.01;

    // Placement modes.
    var MODE_CURRENT = "current";
    var MODE_LAYER = "layer";
    var MODE_SMART = "smart";
    var MODE_LINKED = "linked";

    try {
        main();
    } catch (e) {
        alert("Ошибка:\n" + e.message);
    } finally {
        app.preferences.rulerUnits = oldUnits;
        app.displayDialogs = oldDialogs;
    }


    // =========================================================
    // MAIN
    // =========================================================

    function main() {

        // -----------------------------------------------------
        // 1. Read the target path
        // -----------------------------------------------------

        var source = detectPathSource();

        if (!source) {
            throw new Error(
                "Не найден активный векторный путь.\n\n" +
                "Выберите Shape Path, Vector Mask или Work Path."
            );
        }

        var originalPathData = collectSourcePath(source);

        if (
            !originalPathData ||
            originalPathData.length === 0
        ) {
            throw new Error(
                "Не удалось считать точки пути."
            );
        }


        // -----------------------------------------------------
        // 2. Get four target anchors
        // -----------------------------------------------------

        var allAnchors =
            collectAllAnchors(
                originalPathData
            );

        var targetPoints = null;


        // If the entire path contains exactly four points,
        // use them directly.
        if (allAnchors.length === 4) {

            targetPoints =
                allAnchors;

        } else {

            // Otherwise exactly four anchor points must be selected.
            var selectedMap =
                detectSelectedAnchorPoints(
                    source,
                    originalPathData
                );

            targetPoints =
                collectSelectedAnchors(
                    originalPathData,
                    selectedMap
                );
        }


        if (
            !targetPoints ||
            targetPoints.length !== 4
        ) {

            throw new Error(
                "Для перспективного размещения нужны ровно четыре точки.\n\n" +
                "Найдено: " +
                (
                    targetPoints ?
                    targetPoints.length :
                    0
                ) +
                "\n\n" +
                "Выделите четыре anchor point инструментом Direct Selection Tool."
            );
        }


        // -----------------------------------------------------
        // 3. Sort target quadrilateral
        // -----------------------------------------------------

        targetPoints =
            sortQuadPoints(
                targetPoints
            );


        // -----------------------------------------------------
        // 4. Choose placement / transform mode
        // -----------------------------------------------------

        var settings =
            showPlacementModeDialog(
                originalActiveLayer,
                targetPoints
            );

        if (!settings) {
            return;
        }


        // -----------------------------------------------------
        // 5. Clear path/pixel selections
        // -----------------------------------------------------

        deselectPath();
        deselectPixelSelection();


        // -----------------------------------------------------
        // 6. Resolve target layer
        // -----------------------------------------------------

        var targetLayer = null;
        var createdByScript = false;


        if (
            settings.mode ===
            MODE_CURRENT
        ) {

            targetLayer =
                originalActiveLayer;

            if (!targetLayer) {
                throw new Error(
                    "Не найден текущий слой для трансформации."
                );
            }

            doc.activeLayer =
                targetLayer;

        } else {

            var imageFile =
                File.openDialog(
                    "Выберите изображение для размещения в перспективе"
                );

            if (!imageFile) {
                return;
            }

            if (!imageFile.exists) {
                throw new Error(
                    "Выбранный файл не существует."
                );
            }


            // -------------------------------------------------
            // Normal raster layer
            // -------------------------------------------------

            if (
                settings.mode ===
                MODE_LAYER
            ) {

                targetLayer =
                    placeEmbeddedFile(
                        imageFile
                    );

                createdByScript = true;

                if (!targetLayer) {
                    throw new Error(
                        "Не удалось поместить изображение."
                    );
                }

                doc.activeLayer =
                    targetLayer;

                rasterizeActiveLayer();

                targetLayer =
                    doc.activeLayer;
            }


            // -------------------------------------------------
            // Embedded Smart Object
            // -------------------------------------------------

            else if (
                settings.mode ===
                MODE_SMART
            ) {

                targetLayer =
                    placeEmbeddedFile(
                        imageFile
                    );

                createdByScript = true;
            }


            // -------------------------------------------------
            // Linked Smart Object
            // -------------------------------------------------

            else if (
                settings.mode ===
                MODE_LINKED
            ) {

                targetLayer =
                    placeLinkedFile(
                        imageFile
                    );

                createdByScript = true;
            }


            if (!targetLayer) {
                throw new Error(
                    "Не удалось создать слой."
                );
            }

            doc.activeLayer =
                targetLayer;
        }


        // -----------------------------------------------------
        // 7. Make sure Transform targets the layer
        // -----------------------------------------------------

        deselectPath();
        deselectPixelSelection();

        doc.activeLayer =
            targetLayer;


        // -----------------------------------------------------
        // 8. Apply perspective quadrilateral transform
        // -----------------------------------------------------

        try {

            transformActiveLayerToQuad(
                mapQuadForBottomLeft(
                    targetPoints,
                    settings.bottomLeftTargetIndex
                )
            );

        } catch (transformError) {

            // Only remove layers created by this script.
            if (createdByScript) {

                try {
                    targetLayer.remove();
                } catch (removeError) {}
            }

            throw transformError;
        }
    }


    // =========================================================
    // MODE DIALOG
    // =========================================================

    function showPlacementModeDialog(
        currentLayer,
        points
    ) {

        var dlg =
            new Window(
                "dialog",
                "Perspective Placement"
            );

        dlg.orientation =
            "column";

        dlg.alignChildren =
            "fill";


        // -----------------------------------------------------
        // Information
        // -----------------------------------------------------

        var infoPanel =
            dlg.add(
                "panel",
                undefined,
                "Target"
            );

        infoPanel.orientation =
            "column";

        infoPanel.alignChildren =
            "left";


        var layerName =
            "Unknown";

        try {
            layerName =
                currentLayer.name;
        } catch (e) {}


        var layerText =
            infoPanel.add(
                "statictext",
                undefined,
                "Current layer: " +
                layerName
            );

        layerText.characters = 55;


        // -----------------------------------------------------
        // Bottom-left corner target
        // -----------------------------------------------------

        var cornerPanel =
            dlg.add(
                "panel",
                undefined,
                "Place image bottom-left corner at"
            );

        cornerPanel.orientation =
            "column";

        cornerPanel.alignChildren =
            "left";

        var cornerNames = [
            "Top left",
            "Top right",
            "Bottom right",
            "Bottom left"
        ];

        var cornerRadios = [];

        for (var cornerIndex = 0; cornerIndex < 4; cornerIndex++) {

            var point = points[cornerIndex];

            var cornerLabel =
                (cornerIndex + 1) +
                ". " +
                cornerNames[cornerIndex] +
                "  (X: " +
                formatPointCoordinate(point.x) +
                ", Y: " +
                formatPointCoordinate(point.y) +
                ")";

            cornerRadios.push(
                cornerPanel.add(
                    "radiobutton",
                    undefined,
                    cornerLabel
                )
            );
        }

        // Preserve legacy TL -> TR -> BR -> BL placement by default.
        cornerRadios[3].value = true;


        // -----------------------------------------------------
        // Placement modes
        // -----------------------------------------------------

        var modePanel =
            dlg.add(
                "panel",
                undefined,
                "Mode"
            );

        modePanel.orientation =
            "column";

        modePanel.alignChildren =
            "left";


        var currentRadio =
            modePanel.add(
                "radiobutton",
                undefined,
                "Transform current layer"
            );


        var layerRadio =
            modePanel.add(
                "radiobutton",
                undefined,
                "Place as Layer"
            );


        var smartRadio =
            modePanel.add(
                "radiobutton",
                undefined,
                "Place as Smart Object"
            );


        var linkedRadio =
            modePanel.add(
                "radiobutton",
                undefined,
                "Place as Linked Smart Object"
            );


        // Keep the behavior of the original script as default.
        linkedRadio.value = true;


        // -----------------------------------------------------
        // Description
        // -----------------------------------------------------

        var description =
            dlg.add(
                "statictext",
                undefined,
                "Layer = raster layer\n" +
                "Smart Object = embedded\n" +
                "Linked Smart Object = linked external file\n" +
                "Current layer = no file will be placed",
                {
                    multiline: true
                }
            );

        description.characters = 55;


        // -----------------------------------------------------
        // Buttons
        // -----------------------------------------------------

        var buttonGroup =
            dlg.add("group");

        buttonGroup.alignment =
            "right";


        var okButton =
            buttonGroup.add(
                "button",
                undefined,
                "OK"
            );


        var cancelButton =
            buttonGroup.add(
                "button",
                undefined,
                "Cancel"
            );


        var accepted = false;


        okButton.onClick =
            function () {

                accepted = true;

                dlg.close(1);
            };


        cancelButton.onClick =
            function () {

                accepted = false;

                dlg.close(0);
            };


        dlg.show();


        if (!accepted) {
            return null;
        }


        var mode =
            MODE_LINKED;


        if (currentRadio.value) {

            mode =
                MODE_CURRENT;

        } else if (
            layerRadio.value
        ) {

            mode =
                MODE_LAYER;

        } else if (
            smartRadio.value
        ) {

            mode =
                MODE_SMART;

        } else if (
            linkedRadio.value
        ) {

            mode =
                MODE_LINKED;
        }


        var bottomLeftTargetIndex = 3;

        for (var radioIndex = 0; radioIndex < 4; radioIndex++) {
            if (cornerRadios[radioIndex].value) {
                bottomLeftTargetIndex = radioIndex;
                break;
            }
        }

        return {
            mode: mode,
            bottomLeftTargetIndex: bottomLeftTargetIndex
        };
    }



    // =========================================================
    // TARGET CORNER MAPPING
    // =========================================================

    function formatPointCoordinate(value) {
        // Keep fractional coordinates visible without excessive decimals.
        var rounded = Math.round(Number(value) * 1000) / 1000;
        return String(rounded === 0 ? 0 : rounded);
    }


    function mapQuadForBottomLeft(points, selectedIndex) {
        if (!points || points.length !== 4) {
            throw new Error("Exactly four target points are required.");
        }

        if (selectedIndex < 0 || selectedIndex > 3 ||
            selectedIndex !== Math.floor(selectedIndex)) {
            throw new Error("Invalid bottom-left target point.");
        }

        // Source corners are TL, TR, BR, BL. The selected corner
        // receives source BL. Rotate correspondences around the
        // clockwise target perimeter without mirroring the image.
        var mapped = [];

        for (var i = 0; i < 4; i++) {
            mapped.push(points[(selectedIndex + 1 + i) % 4]);
        }

        return mapped;
    }


    // =========================================================
    // PLACE EMBEDDED
    // =========================================================

    function placeEmbeddedFile(
        fileRef
    ) {

        var desc =
            new ActionDescriptor();


        desc.putPath(
            cTID("null"),
            fileRef
        );


        desc.putEnumerated(
            cTID("FTcs"),
            cTID("QCSt"),
            cTID("Qcsa")
        );


        var offsetDesc =
            new ActionDescriptor();


        offsetDesc.putUnitDouble(
            cTID("Hrzn"),
            cTID("#Pxl"),
            0
        );


        offsetDesc.putUnitDouble(
            cTID("Vrtc"),
            cTID("#Pxl"),
            0
        );


        desc.putObject(
            cTID("Ofst"),
            cTID("Ofst"),
            offsetDesc
        );


        executeAction(
            cTID("Plc "),
            desc,
            DialogModes.NO
        );


        return doc.activeLayer;
    }


    // =========================================================
    // PLACE LINKED
    // =========================================================

    function placeLinkedFile(
        fileRef
    ) {

        var desc =
            new ActionDescriptor();


        desc.putPath(
            cTID("null"),
            fileRef
        );


        // Place Linked.
        desc.putBoolean(
            cTID("Lnkd"),
            true
        );


        desc.putEnumerated(
            cTID("FTcs"),
            cTID("QCSt"),
            cTID("Qcsa")
        );


        var offsetDesc =
            new ActionDescriptor();


        offsetDesc.putUnitDouble(
            cTID("Hrzn"),
            cTID("#Pxl"),
            0
        );


        offsetDesc.putUnitDouble(
            cTID("Vrtc"),
            cTID("#Pxl"),
            0
        );


        desc.putObject(
            cTID("Ofst"),
            cTID("Ofst"),
            offsetDesc
        );


        executeAction(
            cTID("Plc "),
            desc,
            DialogModes.NO
        );


        return doc.activeLayer;
    }


    // =========================================================
    // RASTERIZE
    // =========================================================

    function rasterizeActiveLayer() {

        if (!doc.activeLayer) {
            throw new Error(
                "Не найден слой для растрирования."
            );
        }


        try {

            doc.activeLayer.rasterize(
                RasterizeType.ENTIRELAYER
            );

        } catch (e) {

            throw new Error(
                "Не удалось преобразовать помещённое изображение в обычный слой.\n\n" +
                e.message
            );
        }
    }


    // =========================================================
    // QUADRILATERAL TRANSFORM
    // =========================================================

    function transformActiveLayerToQuad(
        points
    ) {

        if (
            !points ||
            points.length !== 4
        ) {

            throw new Error(
                "Для перспективной трансформации нужны четыре точки."
            );
        }


        var layer =
            doc.activeLayer;


        if (!layer) {

            throw new Error(
                "Не найден активный слой для трансформации."
            );
        }


        // -----------------------------------------------------
        // Source layer rectangle
        // -----------------------------------------------------

        var bounds =
            layer.bounds;


        var left =
            bounds[0].as("px");

        var top =
            bounds[1].as("px");

        var right =
            bounds[2].as("px");

        var bottom =
            bounds[3].as("px");


        if (
            Math.abs(
                right - left
            ) < 0.001 ||
            Math.abs(
                bottom - top
            ) < 0.001
        ) {

            throw new Error(
                "Выбранный слой имеет нулевой размер."
            );
        }


        var transformDesc =
            new ActionDescriptor();


        // -----------------------------------------------------
        // Explicit target layer
        // -----------------------------------------------------

        var layerRef =
            new ActionReference();


        layerRef.putEnumerated(
            sTID("layer"),
            sTID("ordinal"),
            sTID("targetEnum")
        );


        transformDesc.putReference(
            sTID("null"),
            layerRef
        );


        // -----------------------------------------------------
        // Source rectangle
        // -----------------------------------------------------

        var sourceRectangle =
            new ActionList();


        sourceRectangle.putUnitDouble(
            sTID("pixelsUnit"),
            left
        );


        sourceRectangle.putUnitDouble(
            sTID("pixelsUnit"),
            top
        );


        sourceRectangle.putUnitDouble(
            sTID("pixelsUnit"),
            right
        );


        sourceRectangle.putUnitDouble(
            sTID("pixelsUnit"),
            bottom
        );


        transformDesc.putList(
            sTID("rectangle"),
            sourceRectangle
        );


        // -----------------------------------------------------
        // Destination quadrilateral
        //
        // TL -> TR -> BR -> BL
        // -----------------------------------------------------

        var quadList =
            new ActionList();


        for (
            var i = 0;
            i < 4;
            i++
        ) {

            quadList.putUnitDouble(
                sTID("pixelsUnit"),
                points[i].x
            );


            quadList.putUnitDouble(
                sTID("pixelsUnit"),
                points[i].y
            );
        }


        transformDesc.putList(
            sTID("quadrilateral"),
            quadList
        );


        // -----------------------------------------------------
        // Interpolation
        // -----------------------------------------------------

        transformDesc.putEnumerated(
            sTID("interpolation"),
            sTID("interpolationType"),
            sTID("bicubic")
        );


        // -----------------------------------------------------
        // Transform
        // -----------------------------------------------------

        executeAction(
            sTID("transform"),
            transformDesc,
            DialogModes.NO
        );
    }


    // =========================================================
    // PATH DESELECTION
    // =========================================================

    function deselectPath() {

        try {

            var desc =
                new ActionDescriptor();


            var ref =
                new ActionReference();


            ref.putClass(
                cTID("Path")
            );


            desc.putReference(
                cTID("null"),
                ref
            );


            executeAction(
                cTID("Dslc"),
                desc,
                DialogModes.NO
            );

        } catch (e) {

            // No selected path is fine.
        }
    }


    function deselectPixelSelection() {

        try {

            doc.selection.deselect();

        } catch (e) {

            // No pixel selection is fine.
        }
    }


    // =========================================================
    // QUAD POINT ORDER
    // =========================================================

    function sortQuadPoints(
        points
    ) {

        var working = [];

        var cx = 0;
        var cy = 0;

        var i;


        for (
            i = 0;
            i < points.length;
            i++
        ) {

            working.push({
                x: points[i].x,
                y: points[i].y
            });

            cx += points[i].x;
            cy += points[i].y;
        }


        cx /= working.length;
        cy /= working.length;


        // -----------------------------------------------------
        // Sort around center
        // -----------------------------------------------------

        working.sort(
            function (a, b) {

                var angleA =
                    Math.atan2(
                        a.y - cy,
                        a.x - cx
                    );


                var angleB =
                    Math.atan2(
                        b.y - cy,
                        b.x - cx
                    );


                return (
                    angleA -
                    angleB
                );
            }
        );


        // -----------------------------------------------------
        // Find visual top-left
        // -----------------------------------------------------

        var topLeftIndex = 0;


        var smallestValue =
            working[0].x +
            working[0].y;


        for (
            i = 1;
            i < working.length;
            i++
        ) {

            var value =
                working[i].x +
                working[i].y;


            if (
                value <
                smallestValue
            ) {

                smallestValue =
                    value;

                topLeftIndex =
                    i;
            }
        }


        // -----------------------------------------------------
        // Rotate array
        // -----------------------------------------------------

        var ordered = [];


        for (
            i = 0;
            i < 4;
            i++
        ) {

            ordered.push(
                working[
                    (
                        topLeftIndex +
                        i
                    ) % 4
                ]
            );
        }


        // -----------------------------------------------------
        // Ensure:
        // TL -> TR -> BR -> BL
        // -----------------------------------------------------

        if (
            !isScreenClockwise(
                ordered
            )
        ) {

            ordered = [
                ordered[0],
                ordered[3],
                ordered[2],
                ordered[1]
            ];
        }


        return ordered;
    }


    function isScreenClockwise(
        points
    ) {

        var sum = 0;


        for (
            var i = 0;
            i < 4;
            i++
        ) {

            var p1 =
                points[i];


            var p2 =
                points[
                    (
                        i + 1
                    ) % 4
                ];


            sum +=
                (
                    p2.x -
                    p1.x
                ) *
                (
                    p2.y +
                    p1.y
                );
        }


        return (
            sum < 0
        );
    }


    // =========================================================
    // PATH SOURCE
    // =========================================================

    function detectPathSource() {

        // Prefer targeted path.
        if (
            canGetTargetPathDesc()
        ) {

            return {
                kind: "targetPath",
                label: "Target Path"
            };
        }


        if (
            canGetVectorMaskDesc()
        ) {

            return {
                kind: "vectorMask",
                label: "Vector Mask"
            };
        }


        if (
            canGetWorkPathDesc()
        ) {

            return {
                kind: "workPath",
                label: "Work Path"
            };
        }


        return null;
    }


    function collectSourcePath(
        source
    ) {

        var desc;


        if (
            source.kind ===
            "targetPath"
        ) {

            desc =
                getTargetPathDesc();

        } else if (
            source.kind ===
            "vectorMask"
        ) {

            desc =
                getVectorMaskDesc();

        } else if (
            source.kind ===
            "workPath"
        ) {

            desc =
                getWorkPathDesc();

        } else {

            throw new Error(
                "Неизвестный тип пути."
            );
        }


        return collectPathInfoFromDesc(
            desc
        );
    }


    function canGetTargetPathDesc() {

        try {

            getTargetPathDesc();

            return true;

        } catch (e) {

            return false;
        }
    }


    function canGetVectorMaskDesc() {

        try {

            getVectorMaskDesc();

            return true;

        } catch (e) {

            return false;
        }
    }


    function canGetWorkPathDesc() {

        try {

            getWorkPathDesc();

            return true;

        } catch (e) {

            return false;
        }
    }


    function getTargetPathDesc() {

        var ref =
            new ActionReference();


        ref.putEnumerated(
            cTID("Path"),
            cTID("Ordn"),
            cTID("Trgt")
        );


        return executeActionGet(
            ref
        );
    }


    function getVectorMaskDesc() {

        var ref =
            new ActionReference();


        ref.putEnumerated(
            cTID("Path"),
            cTID("Path"),
            sTID("vectorMask")
        );


        return executeActionGet(
            ref
        );
    }


    function getWorkPathDesc() {

        var ref =
            new ActionReference();


        ref.putProperty(
            cTID("Path"),
            cTID("WrPt")
        );


        return executeActionGet(
            ref
        );
    }


    // =========================================================
    // PATH READER
    // =========================================================

    function collectPathInfoFromDesc(
        desc
    ) {

        var result = [];


        var pathContentKey =
            cTID("PthC");


        var pathComponentsKey =
            sTID("pathComponents");


        var subpathListKey =
            sTID("subpathListKey");


        var pointsKey =
            sTID("points");


        var closedSubpathKey =
            sTID("closedSubpath");


        var anchorKey =
            sTID("anchor");


        var horizontalKey =
            sTID("horizontal");


        var verticalKey =
            sTID("vertical");


        if (
            !desc.hasKey(
                pathContentKey
            )
        ) {

            return result;
        }


        var pathContent =
            desc.getObjectValue(
                pathContentKey
            );


        if (
            !pathContent.hasKey(
                pathComponentsKey
            )
        ) {

            return result;
        }


        var pathComponents =
            pathContent.getList(
                pathComponentsKey
            );


        for (
            var componentIndex = 0;
            componentIndex <
            pathComponents.count;
            componentIndex++
        ) {

            var component =
                pathComponents.getObjectValue(
                    componentIndex
                );


            if (
                !component.hasKey(
                    subpathListKey
                )
            ) {

                continue;
            }


            var subpathList =
                component.getList(
                    subpathListKey
                );


            for (
                var subIndex = 0;
                subIndex <
                subpathList.count;
                subIndex++
            ) {

                var subDesc =
                    subpathList.getObjectValue(
                        subIndex
                    );


                if (
                    !subDesc.hasKey(
                        pointsKey
                    )
                ) {

                    continue;
                }


                var pointList =
                    subDesc.getList(
                        pointsKey
                    );


                var subPath = [];


                for (
                    var pointIndex = 0;
                    pointIndex <
                    pointList.count;
                    pointIndex++
                ) {

                    var pointDesc =
                        pointList.getObjectValue(
                            pointIndex
                        );


                    if (
                        !pointDesc.hasKey(
                            anchorKey
                        )
                    ) {

                        continue;
                    }


                    var anchorDesc =
                        pointDesc.getObjectValue(
                            anchorKey
                        );


                    var x =
                        anchorDesc.getUnitDoubleValue(
                            horizontalKey
                        );


                    var y =
                        anchorDesc.getUnitDoubleValue(
                            verticalKey
                        );


                    subPath.push({
                        x: x,
                        y: y
                    });
                }


                var closed = false;


                if (
                    subDesc.hasKey(
                        closedSubpathKey
                    )
                ) {

                    closed =
                        subDesc.getBoolean(
                            closedSubpathKey
                        );
                }


                subPath.closed =
                    closed;


                if (
                    subPath.length > 0
                ) {

                    result.push(
                        subPath
                    );
                }
            }
        }


        return result;
    }


    // =========================================================
    // ANCHORS
    // =========================================================

    function collectAllAnchors(
        pathData
    ) {

        var result = [];


        for (
            var s = 0;
            s < pathData.length;
            s++
        ) {

            for (
                var p = 0;
                p < pathData[s].length;
                p++
            ) {

                result.push({
                    x: pathData[s][p].x,
                    y: pathData[s][p].y
                });
            }
        }


        return result;
    }


    function collectSelectedAnchors(
        pathData,
        selectedMap
    ) {

        var result = [];


        for (
            var s = 0;
            s < pathData.length;
            s++
        ) {

            for (
                var p = 0;
                p < pathData[s].length;
                p++
            ) {

                if (
                    selectedMap[s] &&
                    selectedMap[s][p]
                ) {

                    result.push({
                        x: pathData[s][p].x,
                        y: pathData[s][p].y
                    });
                }
            }
        }


        return result;
    }


    // =========================================================
    // SELECTED ANCHOR DETECTION
    // =========================================================

    function detectSelectedAnchorPoints(
        source,
        originalPathData
    ) {

        var afterDeletePathData =
            null;


        try {

            executeAction(
                cTID("Dlt "),
                undefined,
                DialogModes.NO
            );

        } catch (e) {

            throw new Error(
                "Не удалось определить выделенные точки.\n\n" +
                "Выделите четыре anchor point белой стрелкой."
            );
        }


        try {

            afterDeletePathData =
                collectSourcePath(
                    source
                );

        } catch (e2) {

            afterDeletePathData =
                [];
        }


        try {

            executeAction(
                cTID("undo"),
                undefined,
                DialogModes.NO
            );

        } catch (e3) {

            throw new Error(
                "Не удалось восстановить путь после проверки выделения."
            );
        }


        return compareDeletedAnchors(
            originalPathData,
            afterDeletePathData
        );
    }


    function compareDeletedAnchors(
        originalPathData,
        remainingPathData
    ) {

        var remaining = [];

        var s;
        var p;


        for (
            s = 0;
            s < remainingPathData.length;
            s++
        ) {

            for (
                p = 0;
                p < remainingPathData[s].length;
                p++
            ) {

                remaining.push({
                    x:
                        remainingPathData[s][p].x,

                    y:
                        remainingPathData[s][p].y,

                    used:
                        false
                });
            }
        }


        var selectedMap = [];


        for (
            s = 0;
            s < originalPathData.length;
            s++
        ) {

            selectedMap[s] = [];


            for (
                p = 0;
                p < originalPathData[s].length;
                p++
            ) {

                var originalPoint =
                    originalPathData[s][p];


                var found =
                    false;


                for (
                    var r = 0;
                    r < remaining.length;
                    r++
                ) {

                    if (
                        remaining[r].used
                    ) {

                        continue;
                    }


                    if (
                        Math.abs(
                            remaining[r].x -
                            originalPoint.x
                        ) <=
                        POINT_TOLERANCE
                        &&
                        Math.abs(
                            remaining[r].y -
                            originalPoint.y
                        ) <=
                        POINT_TOLERANCE
                    ) {

                        remaining[r].used =
                            true;

                        found =
                            true;

                        break;
                    }
                }


                selectedMap[s][p] =
                    !found;
            }
        }


        return selectedMap;
    }


    // =========================================================
    // HELPERS
    // =========================================================

    function cTID(
        value
    ) {

        return charIDToTypeID(
            value
        );
    }


    function sTID(
        value
    ) {

        return stringIDToTypeID(
            value
        );
    }

})();