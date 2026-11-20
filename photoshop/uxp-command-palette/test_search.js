// Run: node test_search.js
const assert = require('assert');
const {scoreCommand, rankCommands} = require('./search.js');
const catalog = [
  {key:'a',label:'New Layer',aliases:['новый слой'],category:'Слои'},
  {key:'b',label:'Inverse Selection',aliases:['инвертировать выделение'],category:'Selection'},
  {key:'c',label:'Gaussian Blur',aliases:['гаусс размытие'],category:'Filter'},
  {key:'d',label:'Smart Object',aliases:['смарт объект'],category:'Layers'}
];
assert(scoreCommand(catalog[0], 'слой') > 0);
assert(scoreCommand(catalog[2], 'гаус') > 0);
assert(scoreCommand(catalog[3], 'smrt obj') > 0);
assert(scoreCommand(catalog[0], 'no such command') < 0);
assert.strictEqual(rankCommands(catalog, 'gaussian')[0].key,'c');
assert.strictEqual(rankCommands(catalog,'', ['d'])[0].key,'d');
console.log('Search tests OK');
