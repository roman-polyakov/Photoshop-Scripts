"use strict";

const photoshop = require("photoshop");
const { app, core, action } = photoshop;
const { entrypoints } = require("uxp");
const search = require("./search.js");
const { extractMenuCommands } = require("./menu_catalog.js");
const packagedCommands = require("./commands.json");

const RECENT_STORAGE_KEY = "commandPalette.recent.v1";
const CUSTOM_STORAGE_KEY = "commandPalette.custom.v1";
const MAX_VISIBLE = 13;

const palette = document.getElementById("palette");
const queryInput = document.getElementById("query");
const scopeSelect = document.getElementById("scope");
const resultsEl = document.getElementById("results");
const countEl = document.getElementById("count");
const sectionLabel = document.getElementById("sectionLabel");
const statusEl = document.getElementById("status");
const manager = document.getElementById("manager");

let allCommands = [];
let visibleCommands = [];
let selectionIndex = 0;
let chosenCommand = null;
let paletteInUse = false;
let catalogStats = { menu: 0, panel: 0, action: 0, warning: "" };

function getSavedArray(key) {
    try {
        const result = JSON.parse(window.localStorage.getItem(key) || "[]");
        return Array.isArray(result) ? result : [];
    } catch (e) {
        console.warn("Cannot read plugin storage", e);
        return [];
    }
}

function saveArray(key, array) {
    try {
        window.localStorage.setItem(key, JSON.stringify(array));
    } catch (e) {
        console.warn("Cannot save plugin storage", e);
    }
}

function recentKeys() { return getSavedArray(RECENT_STORAGE_KEY); }
function customCommands() { return getSavedArray(CUSTOM_STORAGE_KEY); }

function remember(command) {
    const history = recentKeys().filter(key => key !== command.key);
    history.unshift(command.key);
    saveArray(RECENT_STORAGE_KEY, history.slice(0, 24));
}

async function getApplicationProperty(property) {
    const response = await action.batchPlay([{
        _obj: "get",
        _target: [
            { _property: property },
            { _ref: "application", _enum: "ordinal", _value: "targetEnum" }
        ],
        _options: { dialogOptions: "dontDisplay" }
    }], {});
    if (!response || !response.length || response[0]._obj === "error") {
        throw new Error("Photoshop не вернул " + property);
    }
    return response[0][property];
}

async function buildCatalog() {
    const items = [];
    const seenIDs = new Set();
    let menus = [];
    let panelList = [];
    let menuError = "";

    try {
        panelList = await getApplicationProperty("panelList");
        if (!Array.isArray(panelList)) panelList = [];
    } catch (e) {
        console.warn("Panel list unavailable:", e);
    }

    try {
        const bar = await getApplicationProperty("menuBarInfo");
        menus = extractMenuCommands(bar, panelList);
        if (menus.length === 0) {
            menuError = "Меню Photoshop не удалось прочитать: показан резервный каталог.";
        }
    } catch (e) {
        menuError = "Меню Photoshop не удалось прочитать: показан резервный каталог.";
        console.warn("menuBarInfo unavailable:", e);
    }

    // Searchable menu items are loaded from Photoshop itself, so this also
    // includes localized commands, installed plugins and Window > Panels.
    menus.forEach(item => {
        items.push(item);
        seenIDs.add(item.commandID);
    });

    // Retain the small built-in catalog as a fallback and for Russian aliases.
    packagedCommands.forEach((item, i) => {
        if (!item.label || (item.type !== "menu" && item.type !== "builtin")) return;
        if (item.type === "menu") {
            if (!Number.isInteger(item.commandID) || item.commandID <= 0) return;
            if (seenIDs.has(item.commandID)) {
                // Add packaged search aliases to the live Photoshop command.
                items.filter(cmd => cmd.commandID === item.commandID).forEach(cmd => {
                    cmd.aliases = (cmd.aliases || []).concat(item.aliases || []);
                });
                return;
            }
        }
        items.push(Object.assign({}, item, { key: "system:" + (item.id || i) }));
    });

    // Manual command IDs are particularly useful for panel flyout commands,
    // which Photoshop does not expose as a discoverable menu tree.
    customCommands().forEach((item, i) => {
        const id = Number(item.commandID);
        if (!item.label || !Number.isSafeInteger(id) || id === 0) return;
        items.push({
            key: "custom:" + (item.uid || i),
            label: item.label,
            type: "menu",
            commandID: id,
            aliases: Array.isArray(item.aliases) ? item.aliases : [],
            category: item.panel ? "Панель · мои команды" : "Меню · мои команды",
            isPanel: !!item.panel,
            isCustom: true
        });
    });

    let actionCount = 0;
    try {
        const sets = app.actionTree;
        sets.forEach((set, si) => {
            const actions = set.actions || [];
            actions.forEach((psAction, ai) => {
                actionCount++;
                items.push({
                    key: "action:" + set.name + "/" + psAction.name,
                    type: "action",
                    label: psAction.name,
                    category: "Action · " + set.name,
                    aliases: [set.name, "экшен", "действие", "макрос", "action"],
                    actionObject: psAction
                });
            });
        });
    } catch (e) {
        console.warn("Photoshop Actions could not be read", e);
    }

    catalogStats = {
        menu: menus.length,
        panel: menus.filter(item => item.isPanel).length,
        action: actionCount,
        warning: menuError
    };
    return items;
}

function isInScope(command, scope) {
    switch (scope) {
        case "menu": return command.type === "menu" && !command.isPanel;
        case "panels": return command.type === "menu" && !!command.isPanel;
        case "actions": return command.type === "action";
        case "builtin": return command.type === "builtin";
        case "custom": return !!command.isCustom;
        default: return true;
    }
}

function renderResults() {
    const q = queryInput.value || "";
    const pool = allCommands.filter(command => isInScope(command, scopeSelect.value));
    const allFound = search.rankCommands(pool, q, recentKeys());
    visibleCommands = allFound.slice(0, MAX_VISIBLE);
    if (selectionIndex >= visibleCommands.length || selectionIndex < 0) selectionIndex = 0;

    countEl.textContent = allFound.length + " / " + pool.length;
    sectionLabel.textContent = q.trim() ? "РЕЗУЛЬТАТЫ ПОИСКА" : "НЕДАВНИЕ И КОМАНДЫ";
    while (resultsEl.firstChild) resultsEl.removeChild(resultsEl.firstChild);

    if (visibleCommands.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty";
        empty.textContent = "Ничего не найдено. Измени запрос или фильтр категорий.";
        resultsEl.appendChild(empty);
        return;
    }

    visibleCommands.forEach((command, index) => {
        const row = document.createElement("div");
        row.className = "result" + (index === selectionIndex ? " selected" : "");
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", index === selectionIndex ? "true" : "false");

        const text = document.createElement("div");
        text.className = "result-main";
        const name = document.createElement("div");
        name.className = "result-name";
        name.textContent = command.label;
        const subtitle = document.createElement("div");
        subtitle.className = "result-subtitle";
        subtitle.textContent = command.fullPath || command.category || "";
        if (!command.fullPath && command.aliases && command.aliases.length) {
            subtitle.textContent += " · " + command.aliases.slice(0, 2).join(" · ");
        }
        text.appendChild(name);
        text.appendChild(subtitle);
        row.appendChild(text);

        const tag = document.createElement("div");
        tag.className = "tag";
        tag.textContent = command.isPanel ? "ПАНЕЛЬ" :
            command.type === "action" ? "ACTION" :
            command.type === "menu" ? "МЕНЮ" : "UXP";
        row.appendChild(tag);
        row.addEventListener("mouseenter", () => {
            selectionIndex = index;
            syncSelectedRow();
        });
        row.addEventListener("click", () => choose(command));
        resultsEl.appendChild(row);
    });
    syncSelectedRow();
}

function syncSelectedRow() {
    const rows = resultsEl.querySelectorAll(".result");
    for (let i = 0; i < rows.length; i++) {
        const selected = i === selectionIndex;
        rows[i].classList.toggle("selected", selected);
        rows[i].setAttribute("aria-selected", selected ? "true" : "false");
    }
    if (rows[selectionIndex]) {
        try { rows[selectionIndex].scrollIntoView({ block: "nearest" }); } catch (_) {}
    }
}

function choose(command) {
    if (!command) return;
    chosenCommand = command;
    palette.close("run");
}

queryInput.addEventListener("input", () => {
    selectionIndex = 0;
    renderResults();
});

scopeSelect.addEventListener("change", () => {
    selectionIndex = 0;
    renderResults();
    queryInput.focus();
});

palette.addEventListener("keydown", event => {
    const key = event.key || "";
    if (["ArrowDown", "Down", "ArrowUp", "Up"].indexOf(key) !== -1) {
        event.preventDefault();
        event.stopPropagation();
        if (visibleCommands.length) {
            const step = key === "ArrowDown" || key === "Down" ? 1 : -1;
            selectionIndex = (selectionIndex + step + visibleCommands.length) % visibleCommands.length;
            syncSelectedRow();
        }
    } else if (key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        if (visibleCommands.length) choose(visibleCommands[selectionIndex]);
    } else if (key === "Escape" || key === "Esc") {
        event.preventDefault();
        event.stopPropagation();
        chosenCommand = null;
        palette.close("cancel");
    }
});

palette.addEventListener("cancel", () => { chosenCommand = null; });
document.getElementById("manageBtn").addEventListener("click", () => {
    chosenCommand = { type: "manage" };
    palette.close("manage");
});

// Legacy JSX scripts have their own synchronous ScriptUI / Action Manager lifecycle.
// They must not be dispatched while the UXP command invocation is still active.
// Delay is a compatibility attempt, not an officially supported UXP -> JSX bridge.
const LEGACY_SCRIPT_LAUNCH_DELAY_MS = 250;

async function reportCommandError(chosen, error) {
    console.error("Command failed:", chosen, error);
    await core.showAlert({ message:
        "Не удалось выполнить «" + chosen.label + "».\n\n" +
        (error.message || String(error)) +
        (chosen.isLegacyScript ?
            "\n\nЭто legacy JSX-скрипт, запущенный через UXP. Если он исправно работает из File > Scripts, используйте пока прямой запуск и сообщите точный текст ошибки." :
            chosen.type === "menu" ? "\n\nНекоторые команды недоступны из контекста UXP." : "")
    });
}

function launchDeferredLegacyScript(chosen) {
    // Called only after openPalette() has returned its menu handler promise.
    // This allows the UXP dialog and menu command invocation to settle first.
    setTimeout(() => {
        executeCommand(chosen)
            .then(() => remember(chosen))
            .catch(error => reportCommandError(chosen, error));
    }, LEGACY_SCRIPT_LAUNCH_DELAY_MS);
}

async function openPalette() {
    if (paletteInUse) return;
    paletteInUse = true;
    let deferredLegacyScript = null;
    try {
        let openAgain = true;
        while (openAgain) {
            openAgain = false;
            allCommands = await buildCatalog();
            chosenCommand = null;
            selectionIndex = 0;
            queryInput.value = "";
            scopeSelect.value = "all";
            statusEl.textContent = catalogStats.warning ||
                "Меню: " + catalogStats.menu +
                " · панели: " + catalogStats.panel +
                " · Actions: " + catalogStats.action;
            renderResults();

            const modalPromise = palette.uxpShowModal({
                title: "Command Palette",
                titleVisibility: "none",
                size: { width: 680, height: 500 },
                resize: "none"
            });
            setTimeout(() => { try { queryInput.focus(); } catch (_) {} }, 40);
            try { await modalPromise; } catch (e) { chosenCommand = null; }

            const chosen = chosenCommand;
            if (!chosen) break;
            if (chosen.type === "manage") {
                await showManager();
                openAgain = true;
                continue;
            }
            if (chosen.type === "menu" && chosen.isLegacyScript) {
                deferredLegacyScript = chosen;
                break;
            }
            try {
                await executeCommand(chosen);
                remember(chosen);
            } catch (error) {
                await reportCommandError(chosen, error);
            }
        }
    } catch (error) {
        console.error("Command Palette error:", error);
        await core.showAlert({ message: "Command Palette: " + (error.message || String(error)) });
    } finally {
        paletteInUse = false;
        if (deferredLegacyScript) {
            launchDeferredLegacyScript(deferredLegacyScript);
        }
    }
}

async function executeCommand(command) {
    if (command.type === "menu") {
        // Trigger after the palette has closed. Menu operations manage their
        // own Photoshop dialogs; wrapping all menu items in executeAsModal
        // can disable many of them, including modal application commands.
        // Script submenu item availability can be stale just after a UXP modal
        // closes. For File > Scripts rely on performMenuCommand's own result.
        if (!command.isLegacyScript) {
            const state = await core.getMenuCommandState({ commandID: command.commandID });
            if (state === false) {
                throw new Error("Команда сейчас недоступна (ID " + command.commandID + ").");
            }
        }
        const result = await core.performMenuCommand({ commandID: command.commandID });
        if (result === false) {
            throw new Error("Photoshop отклонил команду (ID " + command.commandID + ").");
        }
        return;
    }

    if (command.type === "action") {
        await core.executeAsModal(async () => {
            await command.actionObject.play();
        }, { commandName: command.label, interactive: true });
        return;
    }

    if (command.type === "builtin") {
        await core.executeAsModal(async () => {
            const doc = app.activeDocument;
            if (!doc) throw new Error("Сначала открой документ Photoshop.");
            switch (command.action) {
                case "deselect": await doc.selection.deselect(); break;
                case "inverseSelection": await doc.selection.inverse(); break;
                case "newLayer": await doc.createLayer(); break;
                case "duplicateLayer": {
                    const active = doc.activeLayers;
                    if (!active || !active.length) throw new Error("Нет выбранного слоя.");
                    await doc.duplicateLayers(Array.from(active));
                    break;
                }
                case "newGroup": await doc.createLayerGroup({ name: "Group" }); break;
                case "mergeVisible": await doc.mergeVisibleLayers(); break;
                case "duplicateDocument": await doc.duplicate(); break;
                case "saveDocument": await doc.save(); break;
                case "revealAll": await doc.revealAll(); break;
                default: throw new Error("Неизвестная встроенная команда: " + command.action);
            }
        }, { commandName: command.label, interactive: true });
        return;
    }
    throw new Error("Неизвестный тип команды: " + command.type);
}

function renderCustomCommands() {
    const list = document.getElementById("customList");
    while (list.firstChild) list.removeChild(list.firstChild);
    const commands = customCommands();
    if (!commands.length) {
        const empty = document.createElement("div");
        empty.className = "empty";
        empty.textContent = "Пользовательских команд пока нет";
        list.appendChild(empty);
        return;
    }
    commands.forEach((command, index) => {
        const row = document.createElement("div");
        row.className = "custom-row";
        const label = document.createElement("div");
        const title = document.createElement("div");
        title.textContent = command.label;
        const detail = document.createElement("div");
        detail.className = "small";
        detail.textContent = (command.panel ? "Панель · " : "Меню · ") + "ID " + command.commandID;
        label.appendChild(title);
        label.appendChild(detail);
        const remove = document.createElement("button");
        remove.textContent = "Удалить";
        remove.addEventListener("click", () => {
            const updated = customCommands();
            updated.splice(index, 1);
            saveArray(CUSTOM_STORAGE_KEY, updated);
            renderCustomCommands();
        });
        row.appendChild(label);
        row.appendChild(remove);
        list.appendChild(row);
    });
}

async function showManager() {
    const name = document.getElementById("cmdName");
    const id = document.getElementById("cmdId");
    const aliases = document.getElementById("cmdAliases");
    const type = document.getElementById("cmdType");
    const error = document.getElementById("managerError");
    name.value = "";
    id.value = "";
    aliases.value = "";
    type.value = "panel";
    error.textContent = "";
    renderCustomCommands();

    const promise = manager.uxpShowModal({
        title: "Управление командами",
        size: { width: 565, height: 630 },
        resize: "none"
    });
    setTimeout(() => { try { name.focus(); } catch (_) {} }, 40);
    try { await promise; } catch (_) {}
}

document.getElementById("cancelManage").addEventListener("click", () => manager.close("cancel"));
document.getElementById("saveManage").addEventListener("click", () => {
    const name = document.getElementById("cmdName").value.trim();
    const rawId = document.getElementById("cmdId").value.trim();
    const aliases = document.getElementById("cmdAliases").value;
    const type = document.getElementById("cmdType").value;
    const error = document.getElementById("managerError");
    if (!name) { error.textContent = "Введите название."; return; }
    if (!/^-?\d+$/.test(rawId) || !Number.isSafeInteger(Number(rawId)) || Number(rawId) === 0) {
        error.textContent = "commandID должен быть целым числом, отличным от нуля.";
        return;
    }
    const items = customCommands();
    items.push({
        uid: String(Date.now()) + "_" + items.length,
        label: name,
        commandID: Number(rawId),
        panel: type === "panel",
        aliases: aliases.split(",").map(v => v.trim()).filter(Boolean)
    });
    saveArray(CUSTOM_STORAGE_KEY, items);
    manager.close("saved");
});
manager.addEventListener("keydown", event => {
    if (event.key === "Escape" || event.key === "Esc") {
        event.preventDefault();
        manager.close("cancel");
    }
});

entrypoints.setup({ commands: { openPalette: openPalette } });
