const assert = require('node:assert/strict');
const { folderPaths, dialogHtml, targets } = require('./index.js');

const paths = folderPaths([
	{ id: 'a', title: 'Econ', parent_id: '' },
	{ id: 'b', title: 'Terms', parent_id: 'a' },
	{ id: 'c', title: 'Terms', parent_id: '' },
	{ id: 'x', title: 'Loop1', parent_id: 'y' },
	{ id: 'y', title: 'Loop2', parent_id: 'x' },
]);
assert.equal(paths.find(f => f.id === 'b').path, 'Econ / Terms');
assert.equal(paths.find(f => f.id === 'c').path, 'Terms');
assert.equal(paths.find(f => f.id === 'x').path, 'Loop2 / Loop1');
assert.ok(dialogHtml([{ id: 'a', name: '<b>&', path: '<b>&' }]).includes('&lt;b&gt;&amp;'));
const tree = [
	{ id: 'a', title: 'A', parent_id: '' },
	{ id: 'b', title: 'B', parent_id: 'a' },
	{ id: 'c', title: 'C', parent_id: '' },
];
assert.deepEqual(targets(tree, ['note1']).map(f => f.id), ['a', 'b', 'c']);
assert.deepEqual(targets(tree, ['a']).map(f => f.id), ['top', 'c']);
const dotted = folderPaths([
	{ id: 'b', title: '...Later', parent_id: '' },
	{ id: 'a', title: '......First', parent_id: '' },
	{ id: 'c', title: '..Sub', parent_id: 'a' },
]);
assert.deepEqual(dotted.map(f => f.path), ['First', 'First / Sub', 'Later']);
assert.equal(dotted[1].parent, 'First');
assert.equal(dotted[1].depth, 1);
console.log('ok');
// Without this the dialog stays 200px wide and clips the list.
assert.match(require('fs').readFileSync(`${__dirname}/dialog.css`, 'utf8'), /#joplin-plugin-content \{ width: \d+px/);
