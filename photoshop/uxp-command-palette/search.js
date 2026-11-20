/* Pure search/ranking helper. No Photoshop API dependencies. */
function normalize(value) {
    return String(value == null ? "" : value)
        .toLocaleLowerCase()
        .replace(/ё/g, "е")
        .replace(/[–—_:/\\.]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function subsequenceScore(haystack, needle) {
    var start = 0;
    var gaps = 0;
    for (var i = 0; i < needle.length; i++) {
        var found = haystack.indexOf(needle.charAt(i), start);
        if (found === -1) return -1;
        gaps += found - start;
        start = found + 1;
    }
    return Math.max(2, 27 - Math.min(24, gaps));
}

function tokenScore(text, token) {
    if (!text) return -1;
    if (text === token) return 140;
    if (text.indexOf(token) === 0) return 105;
    var words = text.split(" ");
    for (var i = 0; i < words.length; i++) {
        if (words[i].indexOf(token) === 0) return 85;
    }
    if (text.indexOf(token) >= 0) return 65;
    return subsequenceScore(text, token);
}

function scoreCommand(command, query) {
    var q = normalize(query);
    if (!q) return 0;
    var fields = [normalize(command.label || "")];
    var aliases = command.aliases || [];
    for (var a = 0; a < aliases.length; a++) fields.push(normalize(aliases[a]));
    fields.push(normalize(command.category || ""));

    var tokens = q.split(" ");
    var total = 0;
    for (var t = 0; t < tokens.length; t++) {
        var best = -1;
        for (var f = 0; f < fields.length; f++) {
            var score = tokenScore(fields[f], tokens[t]);
            if (score > best) best = score;
        }
        if (best < 0) return -1;
        total += best;
    }
    if (normalize(command.label) === q) total += 30;
    return total;
}

function rankCommands(commands, query, recentKeys) {
    var recents = recentKeys || [];
    var queryValue = normalize(query);
    return commands.map(function (command, index) {
        var score = scoreCommand(command, queryValue);
        var recentPosition = recents.indexOf(command.key);
        if (queryValue && recentPosition >= 0) score += Math.max(0, 12 - recentPosition);
        if (!queryValue && recentPosition >= 0) score = 100 - recentPosition;
        if (!queryValue && recentPosition < 0) score = 0;
        return { command: command, score: score, index: index };
    }).filter(function (item) {
        return item.score >= 0;
    }).sort(function (a, b) {
        if (a.score !== b.score) return b.score - a.score;
        return a.index - b.index;
    }).map(function (item) { return item.command; });
}

module.exports = {
    normalize: normalize,
    scoreCommand: scoreCommand,
    rankCommands: rankCommands
};
