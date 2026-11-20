#target photoshop

/*
 * Photoshop — Pairwise Line Intersections, resolution-independent
 * Version: 2.0.0
 *
 * The Photoshop ExtendScript PathPoint/PathPointInfo DOM uses its own
 * coordinate space (historically 72-based). Read AND write in that SAME
 * native coordinate system. Never change document resolution to 72 DPI.
 *
 * This script creates a NEW saved path; it never modifies source geometry.
 *
 * Supported inputs:
 *   - Active Shape layer vector mask
 *   - Selected saved path / target path
 *   - Work Path
 *
 * Supported source topology:
 *   - Multiple individual open 2-anchor subpaths (each is one line)
 *   - Open/closed polylines with 3+ anchors
 *   - Straight Bezier segments with collinear control handles
 *
 * Note: Curved Bezier segments are skipped; curves are not extended as lines.
 */

(function () {
    if (app.documents.length === 0) {
        alert("Откройте документ с векторными линиями.");
        return;
    }

    var doc = app.activeDocument;

    // auto | shape | selectedPath | workPath
    var SOURCE_MODE = "auto";

    // neighbors: consecutive straight segments (+ last with first, if enabled)
    // all:       every unordered pair of straight segments
    var PAIR_MODE = "neighbors";

    var INTERSECT_AS_INFINITE_LINES = true;
    var INTERSECT_LAST_WITH_FIRST = true;
    var CLOSE_RESULT_PATH = true;
    var SORT_ALL_INTERSECTIONS_AROUND_CENTER = true;
    var REMOVE_DUPLICATE_INTERSECTIONS = true;

    var RESULT_PATH_PREFIX = "Pairwise intersections";

    // These two tolerances are expressed in PIXELS, not path DOM units.
    var MIN_LINE_LENGTH_PX = 0.01;
    var POINT_TOLERANCE_PX = 0.01;
    var STRAIGHT_TOLERANCE_PX = 0.10;

    // Dimensionless floating point tolerance for intersection math.
    var EPS = 1e-12;

    var previousUnits = app.preferences.rulerUnits;
    var previousDialogs = app.displayDialogs;

    var documentResolution = Number(doc.resolution);
    if (!(documentResolution > 0) || !isFinite(documentResolution)) {
        alert("Не удалось прочитать корректное DPI документа.");
        return;
    }

    // Native Photoshop path coordinate units per pixel.
    // Used ONLY for pixel-based length/tolerance settings and for status text.
    // Geometry itself remains entirely in the native PathPoint coordinate space.
    var pathUnitsPerPixel = 72.0 / documentResolution;

    var MIN_LINE_LENGTH = MIN_LINE_LENGTH_PX * pathUnitsPerPixel;
    var POINT_TOLERANCE = POINT_TOLERANCE_PX * pathUnitsPerPixel;
    var STRAIGHT_TOLERANCE = STRAIGHT_TOLERANCE_PX * pathUnitsPerPixel;

    try {
        app.preferences.rulerUnits = Units.PIXELS;
        app.displayDialogs = DialogModes.NO;
        main();
    } catch (err) {
        alert("Ошибка определения пересечений:\n" + err.message);
    } finally {
        app.preferences.rulerUnits = previousUnits;
        app.displayDialogs = previousDialogs;
    }

    function main() {
        var source = detectSource();
        if (!source) {
            throw new Error(
                "Не найден векторный путь. Выделите Shape layer, " +
                "путь в панели Paths или Work Path."
            );
        }

        var segments = collectStraightSegments(source.path);
        if (segments.length < 2) {
            throw new Error(
                "Найдено прямых сегментов: " + segments.length +
                ". Нужно минимум два. Кривые сегменты пропускаются."
            );
        }

        var points = findIntersections(segments);
        if (points.length < 2) {
            throw new Error(
                "Найдено пересечений: " + points.length +
                ". Проверьте направления линий и параметры пересечения."
            );
        }

        if (PAIR_MODE === "all" && SORT_ALL_INTERSECTIONS_AROUND_CENTER) {
            sortPointsAroundCentroid(points);
        }

        var result = createResultPath(points);

        // Verify round-trip at the actual document DPI, including fractional DPI.
        verifyRoundTrip(result, points);
        result.select();

        var status =
            "Готово.\n\n" +
            "Источник: " + source.label + "\n" +
            "Режим: " + PAIR_MODE + "\n" +
            "Прямых сегментов: " + segments.length + "\n" +
            "Пересечений: " + points.length + "\n" +
            "Разрешение: " + formatNumber(documentResolution) + " DPI\n" +
            "Новый путь: " + result.name;

        alert(status);
    }

    function detectSource() {
        var path;

        if (SOURCE_MODE === "shape") {
            path = getShapeVectorMaskPath();
            return path ? { path: path, label: "Active Shape / Vector Mask" } : null;
        }
        if (SOURCE_MODE === "selectedPath") {
            path = getSelectedPath();
            return path ? { path: path, label: "Selected Path" } : null;
        }
        if (SOURCE_MODE === "workPath") {
            path = getWorkPath();
            return path ? { path: path, label: "Work Path" } : null;
        }

        // Match original priority for the user's pairwise intersections workflow.
        path = getShapeVectorMaskPath();
        if (path) return { path: path, label: "Active Shape / Vector Mask" };

        path = getSelectedPath();
        if (path) return { path: path, label: "Selected Path" };

        path = getWorkPath();
        if (path) return { path: path, label: "Work Path" };

        return null;
    }

    function getShapeVectorMaskPath() {
        // Without an active vector mask Photoshop may still contain other masks
        // on unrelated layers. Check the ACTIVE layer's mask via Action Manager.
        try {
            var ref = new ActionReference();
            ref.putEnumerated(cTID("Path"), cTID("Path"), sTID("vectorMask"));
            executeActionGet(ref);
        } catch (err) {
            return null;
        }

        // The active layer's vector mask is exposed as a PathItem.
        // Photoshop normally returns it as the last VECTORMASK path item.
        for (var i = doc.pathItems.length - 1; i >= 0; i--) {
            try {
                if (doc.pathItems[i].kind === PathKind.VECTORMASK) {
                    return doc.pathItems[i];
                }
            } catch (ignored) {}
        }
        return null;
    }

    function getSelectedPath() {
        try {
            var ref = new ActionReference();
            ref.putEnumerated(cTID("Path"), cTID("Ordn"), cTID("Trgt"));
            var desc = executeActionGet(ref);
            if (desc.hasKey(cTID("PthN"))) {
                var selectedName = desc.getString(cTID("PthN"));
                // Do not treat a result saved by a previous run as an input
                // in auto mode. The original Work Path may still be present.
                if (SOURCE_MODE === "auto" &&
                    (selectedName.indexOf("Pairwise intersections") === 0 ||
                     selectedName.indexOf("All-pair intersections") === 0)) {
                    return null;
                }
                return doc.pathItems.getByName(selectedName);
            }
        } catch (ignored) {}
        return null;
    }

    function getWorkPath() {
        for (var i = 0; i < doc.pathItems.length; i++) {
            try {
                if (doc.pathItems[i].kind === PathKind.WORKPATH) {
                    return doc.pathItems[i];
                }
            } catch (ignored) {}
        }
        return null;
    }

    function collectStraightSegments(pathItem) {
        var segments = [];
        var subPaths = pathItem.subPathItems;
        var skippedCurves = 0;

        for (var s = 0; s < subPaths.length; s++) {
            var sub = subPaths[s];
            var pointList = sub.pathPoints;
            var n = pointList.length;
            if (n < 2) continue;

            var segCount = sub.closed ? n : n - 1;

            for (var i = 0; i < segCount; i++) {
                var j = (i + 1) % n;
                var a = pointList[i];
                var b = pointList[j];

                if (!a || !b) continue;

                // Anchor/handle arrays are NATIVE PathPoint coordinates.
                // Both input and output use this exact same coordinate space.
                var start = copyPoint(a.anchor);
                var end = copyPoint(b.anchor);
                if (!isFinitePoint(start) || !isFinitePoint(end)) continue;
                if (distance(start, end) < MIN_LINE_LENGTH) continue;

                if (!segmentIsStraight(a, b, start, end)) {
                    skippedCurves++;
                    continue;
                }

                segments.push({
                    a: start,
                    b: end,
                    sourceSubPath: s,
                    sourceSegment: i
                });
            }
        }
        return segments;
    }

    function segmentIsStraight(a, b, start, end) {
        // Photoshop PathPoint DOM: rightDirection is outgoing,
        // leftDirection is incoming. Collapsed handles are a straight line.
        // Collinear handles on the same infinite line also describe a line.
        var outgoing = a.rightDirection;
        var incoming = b.leftDirection;

        return handleOnLine(outgoing, start, end) &&
               handleOnLine(incoming, start, end);
    }

    function handleOnLine(handle, start, end) {
        if (!isFinitePoint(handle)) return false;
        var dx = end[0] - start[0];
        var dy = end[1] - start[1];
        var length = Math.sqrt(dx * dx + dy * dy);
        if (length < MIN_LINE_LENGTH) return false;
        var signedArea = (handle[0] - start[0]) * dy -
                         (handle[1] - start[1]) * dx;
        return Math.abs(signedArea) / length <= STRAIGHT_TOLERANCE;
    }

    function findIntersections(segments) {
        var points = [];
        var length = segments.length;

        if (PAIR_MODE === "all") {
            for (var i = 0; i < length; i++) {
                for (var j = i + 1; j < length; j++) {
                    addPairIntersection(points, segments[i], segments[j]);
                }
            }
        } else {
            for (var k = 0; k < length - 1; k++) {
                addPairIntersection(points, segments[k], segments[k + 1]);
            }
            if (INTERSECT_LAST_WITH_FIRST && length >= 3) {
                addPairIntersection(points, segments[length - 1], segments[0]);
            }
        }

        return points;
    }

    function addPairIntersection(points, first, second) {
        var hit = intersectionOfTwoLines(first.a, first.b, second.a, second.b);
        if (!hit) return;

        if (REMOVE_DUPLICATE_INTERSECTIONS) {
            for (var i = 0; i < points.length; i++) {
                if (distance(points[i], hit) <= POINT_TOLERANCE) return;
            }
        }
        points.push(hit);
    }

    function intersectionOfTwoLines(a, b, c, d) {
        // Cross-product parametric form is stable for non-axis-aligned lines.
        var rx = b[0] - a[0];
        var ry = b[1] - a[1];
        var sx = d[0] - c[0];
        var sy = d[1] - c[1];
        var denom = rx * sy - ry * sx;

        var rLen = Math.sqrt(rx * rx + ry * ry);
        var sLen = Math.sqrt(sx * sx + sy * sy);
        if (rLen < MIN_LINE_LENGTH || sLen < MIN_LINE_LENGTH) return null;

        // Relative parallelism tolerance; independent of DPI and line length.
        if (Math.abs(denom) <= EPS * rLen * sLen) return null;

        var qpx = c[0] - a[0];
        var qpy = c[1] - a[1];
        var t = (qpx * sy - qpy * sx) / denom;
        var u = (qpx * ry - qpy * rx) / denom;

        if (!INTERSECT_AS_INFINITE_LINES) {
            if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) {
                return null;
            }
        }

        var x = a[0] + t * rx;
        var y = a[1] + t * ry;
        if (!isFinite(x) || !isFinite(y)) return null;
        return [x, y];
    }

    function sortPointsAroundCentroid(points) {
        if (points.length < 3) return;
        var cx = 0, cy = 0;
        for (var i = 0; i < points.length; i++) {
            cx += points[i][0];
            cy += points[i][1];
        }
        cx /= points.length;
        cy /= points.length;
        points.sort(function (a, b) {
            return Math.atan2(a[1] - cy, a[0] - cx) -
                   Math.atan2(b[1] - cy, b[0] - cx);
        });
    }

    function createResultPath(points) {
        var pathPoints = [];
        for (var i = 0; i < points.length; i++) {
            var p = new PathPointInfo();
            p.kind = PointKind.CORNERPOINT;
            p.anchor = [points[i][0], points[i][1]];
            p.leftDirection = [points[i][0], points[i][1]];
            p.rightDirection = [points[i][0], points[i][1]];
            pathPoints.push(p);
        }
        var sub = new SubPathInfo();
        sub.closed = CLOSE_RESULT_PATH && pathPoints.length >= 3;
        sub.operation = ShapeOperation.SHAPEADD;
        sub.entireSubPath = pathPoints;

        var base = RESULT_PATH_PREFIX + " (" + PAIR_MODE + ")";
        var name = uniquePathName(base);
        return doc.pathItems.add(name, [sub]);
    }

    function verifyRoundTrip(result, originalPoints) {
        // A safeguard against host-specific coordinate conversions.
        // An unsuccessful round-trip must not leave a misplaced path behind.
        try {
            var actual = result.subPathItems[0].pathPoints;
            if (actual.length !== originalPoints.length) {
                throw new Error("число узлов результата изменилось при создании пути");
            }

            // Use a small tolerance in native path coordinates.
            var epsilon = Math.max(1e-5, POINT_TOLERANCE);
            for (var i = 0; i < actual.length; i++) {
                var saved = actual[i].anchor;
                if (distance(saved, originalPoints[i]) > epsilon) {
                    throw new Error("Photoshop изменил координаты узла " + (i + 1));
                }
            }
        } catch (err) {
            try { result.remove(); } catch (ignored) {}
            throw new Error("Проверка геометрии не пройдена: " + err.message);
        }
    }

    function uniquePathName(base) {
        var name = base;
        var counter = 2;
        while (pathWithNameExists(name)) {
            name = base + " " + counter;
            counter++;
        }
        return name;
    }

    function pathWithNameExists(name) {
        for (var i = 0; i < doc.pathItems.length; i++) {
            try {
                if (doc.pathItems[i].name === name) return true;
            } catch (ignored) {}
        }
        return false;
    }

    function copyPoint(p) { return [Number(p[0]), Number(p[1])]; }
    function isFinitePoint(p) {
        return p && p.length >= 2 && isFinite(Number(p[0])) && isFinite(Number(p[1]));
    }
    function distance(a, b) {
        var dx = a[0] - b[0], dy = a[1] - b[1];
        return Math.sqrt(dx * dx + dy * dy);
    }
    function formatNumber(n) { return String(Math.round(n * 100000) / 100000); }
    function cTID(s) { return charIDToTypeID(s); }
    function sTID(s) { return stringIDToTypeID(s); }
})();
