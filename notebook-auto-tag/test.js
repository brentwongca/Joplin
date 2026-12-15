const assert = require('assert');
const vm = require('vm');
const { parseTags, folderPaths, tagsFor, dialogHtml } = require('./index.js');

const folders = [
	{ id: 'w', title: '.Work', parent_id: '' },
	{ id: 'wi', title: 'Inbox', parent_id: 'w' },
	{ id: 'p', title: 'Inbox', parent_id: '' },
	{ id: 'loop1', title: 'A', parent_id: 'loop2' },
	{ id: 'loop2', title: 'B', parent_id: 'loop1' },
];

assert.deepStrictEqual(parseTags(' a, B ,,a,b '), ['a', 'B']);
assert.deepStrictEqual(parseTags(undefined), []);

// Rules are by id, so same-named notebooks stay apart and sub-notebooks inherit.
const rules = { w: 'Work, shared', wi: 'todo, work', p: 'other', gone: 'x' };
assert.deepStrictEqual(tagsFor(folders, 'w', rules), ['Work', 'shared']);
assert.deepStrictEqual(tagsFor(folders, 'wi', rules), ['todo', 'work', 'shared']);
assert.deepStrictEqual(tagsFor(folders, 'p', rules), ['other']);
assert.deepStrictEqual(tagsFor(folders, 'loop1', { loop1: 'x', loop2: 'y' }), ['x', 'y']);
assert.deepStrictEqual(tagsFor(folders, 'missing', rules), []);

const paths = folderPaths(folders);
assert.strictEqual(paths.find(f => f.id === 'wi').path, 'Work / Inbox');
const first = paths[0]; // the first notebook is preselected
const html = dialogHtml(paths, { [first.id]: '<b>, "x"', wi: 'todo' });
assert.ok(html.includes('&lt;b&gt;, &quot;x&quot;'));
assert.ok(html.includes(`Tags for: ${first.path}`)); // names the target notebook
assert.ok(new RegExp(`value="${first.id}" checked`).test(html) && /name="tags"[^>]*value="&lt;b&gt;/.test(html));
// The left list holds only notebooks that have tags, in sidebar order.
const left = [...html.matchAll(/class="rule" data-folder="(\w+)"/g)].map(m => m[1]);
assert.deepStrictEqual(left, paths.map(f => f.id).filter(id => id === first.id || id === 'wi'));
assert.ok(html.includes('class="del"'));
assert.ok(/id="norules" hidden/.test(html) && !/id="norules" hidden/.test(dialogHtml(paths, {})));
assert.match(require('fs').readFileSync(`${__dirname}/dialog.css`, 'utf8'), /#joplin-plugin-content \{ width: \d+px/);
console.log('ok');

// Dialog and event flow against a fake Joplin.
(async () => {
	const db = {
		folders: folders.slice(0, 3),
		notes: { n0: { id: 'n0', parent_id: 'p' } },
		tags: [{ id: 't1', title: 'work' }],
		noteTags: { n0: [] },
		settings: { rules: JSON.stringify({ p: 'legacy', gone: 'x' }), ruleIds: '[]' }, // a 1.1.0 rule to migrate
	};
	const rows = {}; // public settings would show up in Options: there must be none
	const htmls = [];
	let onChange, onStart, manage, send;
	const page = items => ({ items, has_more: false });
	const joplin = {
		plugins: { register: o => { onStart = o.onStart; } },
		settings: {
			registerSection: async () => { throw new Error('no Options page wanted'); },
			registerSettings: async defs => { for (const [k, d] of Object.entries(defs)) { if (d.public) rows[k] = d.label; if (!(k in db.settings)) db.settings[k] = d.value; } },
			value: async k => db.settings[k],
			values: async ks => Object.fromEntries(ks.map(k => [k, db.settings[k]])),
			setValue: async (k, v) => { assert.ok(k in db.settings, 'unregistered setting ' + k); db.settings[k] = v; },
		},
		commands: { register: async c => { manage = c.execute; } },
		views: {
			menuItems: { create: async () => {} },
			dialogs: { create: async () => 'dlg', addScript: async () => {}, setButtons: async () => {}, setHtml: async (d, h) => { htmls.push(h); }, open: async () => ({ id: 'close' }) },
			panels: { onMessage: async (dlg, cb) => { assert.strictEqual(dlg, 'dlg'); send = cb; } },
		},
		workspace: { onNoteChange: async cb => { onChange = cb; } },
		data: {
			get: async path => {
				if (path[0] === 'folders') return page(db.folders);
				if (path[0] === 'tags') return page(db.tags);
				if (path.length === 3) return page((db.noteTags[path[1]] || []).map(id => db.tags.find(t => t.id === id)));
				if (path.length === 2) { if (!db.notes[path[1]]) throw new Error('gone'); return db.notes[path[1]]; }
				return page(Object.values(db.notes));
			},
			post: async (path, q, body) => {
				if (path.length === 1) { const t = { id: 't' + (db.tags.length + 1), title: body.title }; db.tags.push(t); return t; }
				(db.noteTags[body.id] = db.noteTags[body.id] || []).push(path[1]);
				return {};
			},
		},
	};
	const ctx = vm.createContext({ joplin, console, module: {} });
	vm.runInContext(require('fs').readFileSync('./index.js', 'utf8'), ctx);
	await onStart();
	// The 1.1.0 rule moved to its own private setting; rules for deleted notebooks were dropped.
	assert.deepStrictEqual(rows, {});
	assert.strictEqual(db.settings.rule_p, 'legacy');
	assert.strictEqual(db.settings.rules, '{}');
	assert.strictEqual(db.settings.ruleIds, '["p"]');
	const settle = () => new Promise(r => setTimeout(r, 20));
	const titles = id => (db.noteTags[id] || []).map(t => db.tags.find(x => x.id === t).title).sort();

	await manage();
	assert.strictEqual(htmls.length, 1);
	assert.ok(htmls[0].includes('data-folder="p"') && htmls[0].includes('legacy')); // migrated rule is in the left list
	await send({ type: 'save', folder: 'w', tags: ' Work,shared ,, ' }); // autosave from the dialog
	assert.deepStrictEqual(rows, {});
	assert.strictEqual(db.settings.rule_w, 'Work, shared');
	assert.strictEqual(db.settings.ruleIds, '["p","w"]');
	await send({ type: 'save', folder: 'w', tags: 'Work, shared, more' });
	assert.strictEqual(db.settings.rule_w, 'Work, shared, more');
	await send({ type: 'save', folder: 'w', tags: ' ' }); // empty tags removes the rule
	assert.strictEqual(db.settings.rule_w, '');
	assert.strictEqual(db.settings.ruleIds, '["p","w"]'); // no duplicate id
	await send({ type: 'save', folder: 'nope', tags: 'x' }); // unknown notebook is ignored
	await send({ type: 'other' });
	assert.ok(!('rule_nope' in db.settings));
	db.settings.rule_w = 'Work, shared'; // as if edited in Options
	db.settings.rule_p = '';

	onChange({ id: 'n0', event: 2 }); await settle(); // edited, same notebook as before
	assert.deepStrictEqual(titles('n0'), []);
	db.notes.n0.parent_id = 'wi'; // moved into Work / Inbox
	onChange({ id: 'n0', event: 2 }); await settle();
	assert.deepStrictEqual(titles('n0'), ['shared', 'work']);
	assert.strictEqual(db.tags.length, 2); // existing "work" reused, only "shared" created
	onChange({ id: 'n0', event: 2 }); await settle(); // no duplicates on later edits
	assert.strictEqual(db.noteTags.n0.length, 2);
	db.notes.n1 = { id: 'n1', parent_id: 'w' }; // created straight in Work
	onChange({ id: 'n1', event: 1 }); await settle();
	assert.deepStrictEqual(titles('n1'), ['shared', 'work']);
	onChange({ id: 'gone', event: 2 }); await settle(); // deleted note must not throw
	console.log('flow ok');
})().catch(e => { console.error(e); process.exit(1); });
