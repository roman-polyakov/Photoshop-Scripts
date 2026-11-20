// Run: node test_menu_catalog.js
const assert = require("assert");
const { extractMenuCommands, cleanTitle } = require("./menu_catalog.js");
const { rankCommands } = require("./search.js");

const snapshot = {
    submenu: [
        {name: "File", submenu: [
            {title: "Open...", command: 12},
            {title: "-", command: 13},
            {title: "Export", submenu: [{name: "Quick Export as PNG", command: 333}]},
            {title: "Scripts", submenu: [{title: "Round Selected Corners", command: 7001}]}
        ]},
        {name: "Filter", submenu: [{title: "Blur", submenu: [
            {title: "Gaussian Blur...", command: 1442},
            {title: "Gaussian Blur...", command: 1442} // duplicate menu entry
        ]}]},
        {name: "Window", submenu: [
            {title: "Layers", command: 1098},
            {title: "Properties", command: 6478},
            {title: "Arrange", submenu: [{title: "Tile All", command: 900}]}
        ]},
        {name: "Plugins", submenu: [{title: "Command Palette", submenu: [
            {title: "Open Command Palette", command: -66}
        ]}, {title: "Other Plugin", submenu: [
            {title: "Do Something", command: -33}
        ]}]}
    ]
};
const panels = [{name: "Layers", ID: "panelid.static.layers"},
                {name: "Properties", ID: "panelid.static.properties"}];
const commands = extractMenuCommands(snapshot, panels);
const labels = commands.map(x => x.label);
assert.deepStrictEqual(labels, ["Open...", "Quick Export as PNG", "Round Selected Corners", "Gaussian Blur...", "Layers", "Properties", "Tile All", "Do Something"]);
assert.strictEqual(commands.length, 8);
assert.strictEqual(commands.find(x => x.label === "Round Selected Corners").isLegacyScript, true);
assert.strictEqual(commands.find(x => x.label === "Quick Export as PNG").isLegacyScript, false);
assert.strictEqual(commands.find(x => x.label === "Layers").isPanel, true);
assert.strictEqual(commands.find(x => x.label === "Layers").commandID, 1098);
assert.strictEqual(commands.find(x => x.label === "Do Something").commandID, -33);
assert.strictEqual(commands.find(x => x.label === "Gaussian Blur...").fullPath, "Filter › Blur › Gaussian Blur...");
assert.strictEqual(commands.find(x => x.label === "Tile All").isPanel, false);
assert.strictEqual(rankCommands(commands, "Filter blur gaussian")[0].label, "Gaussian Blur...");
assert.strictEqual(rankCommands(commands, "Layers")[0].label, "Layers");
assert.strictEqual(cleanTitle("&Open...\tCmd+O"), "Open...");
const ruScripts = extractMenuCommands({submenu: [{name:"Файл", submenu:[{name:"Сценарии", submenu:[{title:"Быстрый экспорт в PNG.jsx",command:8001}]}]}]}, []);
assert.strictEqual(ruScripts[0].isLegacyScript, true);
assert.deepStrictEqual(extractMenuCommands({submenu: []}, []), []);
console.log("Menu catalog tests OK:", commands.length, "commands");
