"use strict";

// No Photoshop dependencies. Recursively parses the live menuBarInfo tree.
// Adobe does not expose flyout menu contents of built-in panels here.

function cleanTitle(value) {
    return String(value == null ? "" : value)
        .replace(/\t.*$/, "")           // Menu keyboard shortcut
        .replace(/&&/g, "\u0001")        // Escaped menu ampersands
        .replace(/&/g, "")              // Menu mnemonic marker
        .replace(/\u0001/g, "&")
        .replace(/\s+/g, " ")
        .trim();
}

function normalized(value) {
    return cleanTitle(value).toLocaleLowerCase().replace(/ё/g, "е")
        .replace(/\.{3}|…/g, "").replace(/[^\p{L}\p{N}]/gu, "");
}

const ROOT_ALIASES = {
    file: ["файл"], edit: ["редактирование", "правка"],
    image: ["изображение"], layer: ["слои", "слой"],
    type: ["текст", "шрифт"], select: ["выделение"],
    filter: ["фильтр", "фильтры"], view: ["просмотр", "вид"],
    window: ["окно", "панели"], plugins: ["плагины"],
    help: ["справка"]
};

function extractMenuCommands(menuBarInfo, panelList) {
    const out = [];
    const seen = new Set();
    const panelNames = new Set((Array.isArray(panelList) ? panelList : [])
        .map(p => normalized(p && p.name)).filter(Boolean));
    const tree = menuBarInfo && Array.isArray(menuBarInfo.submenu)
        ? menuBarInfo.submenu : [];

    function walk(nodes, ancestors, depth) {
        if (!Array.isArray(nodes) || depth > 24) return;
        nodes.forEach((node, index) => {
            if (!node || typeof node !== "object") return;
            const title = cleanTitle(node.title || node.name || "");
            const children = Array.isArray(node.submenu) ? node.submenu : [];
            const branch = title ? ancestors.concat(title) : ancestors;
            const id = node.command;
            const isValidID = typeof id === "number" && Number.isSafeInteger(id) && id !== 0;
            const isSeparator = !title || /^[-–—_]+$/.test(title);
            // Only File > Scripts commands need the deferred legacy dispatch.
            // Photoshop can expose these under localized menu labels.
            const isLegacyScript = ancestors.length >= 2 &&
                /^(file|файл)$/i.test(ancestors[0]) &&
                /^(scripts|скрипты|сценарии)$/i.test(ancestors[1]);

            if (isValidID && !isSeparator) {
                const fullPath = branch.join(" › ");
                // Do not recursively call our own palette command.
                const selfCommand = /command palette/i.test(ancestors.join(" ")) &&
                    /open command palette/i.test(title);
                const unique = fullPath + "@" + String(id);
                if (!selfCommand && !seen.has(unique)) {
                    seen.add(unique);
                    const root = ancestors.length ? ancestors[0] : "Меню";
                    const isPanel = panelNames.has(normalized(title));
                    const group = ancestors.length ? ancestors.join(" › ") : "Photoshop";
                    out.push({
                        key: "menu:" + unique,
                        type: "menu",
                        commandID: id,
                        label: title,
                        category: (isPanel ? "Панель · " : "Меню · ") + group,
                        aliases: [fullPath, ancestors.join(" "), root, String(id)]
                            .concat(ROOT_ALIASES[normalized(root)] || []),
                        fullPath: fullPath,
                        isPanel: isPanel,
                        isLegacyScript: isLegacyScript,
                        checked: node.checked === true,
                        // States are read fresh before executing commands; cached enabled
                        // flags from menuBarInfo may become stale after dialog dismissal.
                        menuEnabledSnapshot: node.enabled !== false
                    });
                }
            }
            if (children.length) walk(children, branch, depth + 1);
        });
    }

    walk(tree, [], 0);
    return out;
}

module.exports = { extractMenuCommands, cleanTitle, normalized };
