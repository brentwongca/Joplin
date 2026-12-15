// Tags every note that is created in, or moved into, a notebook you picked.

// Leading dots only order notebooks in the sidebar, so display ignores them.
const displayName = title => String(title).replace(/^[.\s]+/, '') || String(title);

function parseTags(text) {
	const seen = new Map();
	for (const tag of String(text || '').split(',').map(t => t.trim()).filter(Boolean)) {
		if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
	}
	return [...seen.values()];
}

// Notebooks with a display path, in sidebar order.
function folderPaths(folders) {
	const byId = new Map(folders.map(f => [f.id, f]));
	return folders.map(folder => {
		const chain = [];
		const seen = new Set(); // synced data can contain parent loops
		for (let f = folder; f && !seen.has(f.id); f = byId.get(f.parent_id)) {
			seen.add(f.id);
			chain.unshift(f.title);
		}
		const names = chain.map(displayName);
		return { id: folder.id, name: names[names.length - 1], parent: names.slice(0, -1).join(' / '), path: names.join(' / '), depth: names.length - 1, chain };
	}).sort((a, b) => {
		for (let i = 0; i < Math.min(a.chain.length, b.chain.length); i++) {
			const order = a.chain[i].localeCompare(b.chain[i]);
			if (order) return order;
		}
		return a.chain.length - b.chain.length;
	});
}

// Tags for a notebook: its own rule plus the rules of every notebook above it.
// rules is { notebookId: "tag, tag" }.
function tagsFor(folders, folderId, rules) {
	const byId = new Map(folders.map(f => [f.id, f]));
	const seen = new Set();
	const tags = [];
	for (let f = byId.get(folderId); f && !seen.has(f.id); f = byId.get(f.parent_id)) {
		seen.add(f.id);
		tags.push(...parseTags(rules[f.id]));
	}
	return parseTags(tags.join(','));
}

const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The search box stays outside the <form> so it is not part of the saved values.
// Left: notebooks that already have tags. Right: pick a notebook, edit its tags (dialog.js saves them).
function dialogHtml(paths, rules) {
	const selected = paths[0];
	const rows = paths.map(f => `<label style="--depth:${f.depth}" data-path="${escapeHtml(f.path)}" data-tags="${escapeHtml(rules[f.id] || '')}">
<input type="radio" name="folder" value="${f.id}"${f === selected ? ' checked' : ''}>
<span class="name">${escapeHtml(f.name)}</span><span class="parent">${escapeHtml(f.parent)}</span><span class="tags">${escapeHtml(rules[f.id] || '')}</span></label>`).join('');
	const added = paths.map((f, i) => rules[f.id] && `<div class="rule" data-folder="${f.id}" data-index="${i}" title="${escapeHtml(f.path)}"><span class="rname">${escapeHtml(f.path)}</span><span class="rtags">${escapeHtml(rules[f.id])}</span><span class="del" title="Remove">&times;</span></div>`).filter(Boolean).join('');
	return `<div id="picker"><div id="rules"><div class="title">Added notebooks</div><div id="rulelist">${added}</div><div id="norules"${added ? ' hidden' : ''}>None yet. Pick a notebook and type its tags.</div></div>
<div id="main"><div class="search"><span>Notebook:</span><input type="text" id="q" autocomplete="off"></div>
<form name="rule"><div id="list">${rows}</div>
<div id="chosen">${selected ? 'Tags for: ' + escapeHtml(selected.path) : ''}</div>
<div class="tagrow"><span>Tags:</span><input type="text" id="tags" name="tags" autocomplete="off" value="${escapeHtml(selected ? rules[selected.id] || '' : '')}"></div></form>
<div class="hint">Tags save as you type, separated by commas. They are added to notes created in or moved into this notebook and its sub-notebooks. Clear the field to remove the rule.</div></div></div>`;
}

async function all(path, fields) {
	const items = [];
	let page = 1;
	let result;
	do {
		result = await joplin.data.get(path, { fields, page: page++ });
		items.push(...result.items);
	} while (result.has_more);
	return items;
}

// Each notebook with a rule is one private setting: "rule_<notebook id>" holds its tags.
// "ruleIds" lists those notebooks, since a plugin must register its settings on every start.
const ruleKey = id => `rule_${id}`;
const parseJson = (text, fallback) => { try { return JSON.parse(text) || fallback; } catch (e) { return fallback; } };

async function loadRules() {
	const ids = parseJson(await joplin.settings.value('ruleIds'), []);
	const values = await joplin.settings.values(ids.map(ruleKey));
	const rules = {};
	for (const id of ids) if (parseTags(values[ruleKey(id)]).length) rules[id] = values[ruleKey(id)];
	return rules;
}

async function addTags(noteId, parentId) {
	const tags = tagsFor(await all(['folders'], ['id', 'title', 'parent_id']), parentId, await loadRules());
	if (!tags.length) return;
	const have = new Set((await all(['notes', noteId, 'tags'], ['id', 'title'])).map(t => t.title.toLowerCase()));
	const known = new Map((await all(['tags'], ['id', 'title'])).map(t => [t.title.toLowerCase(), t.id]));
	for (const title of tags) {
		const key = title.toLowerCase();
		if (have.has(key)) continue;
		const id = known.get(key) || (await joplin.data.post(['tags'], null, { title })).id;
		await joplin.data.post(['tags', id, 'notes'], null, { id: noteId });
	}
}

async function start() {
	// type 2 = string. All private: the rules show up only in the Tools menu dialog, not in Options.
	// "rules" is the 1.1.0 store, only read to migrate it.
	await joplin.settings.registerSettings({
		ruleIds: { value: '[]', type: 2, public: false, label: 'Rule notebooks' },
		rules: { value: '{}', type: 2, public: false, label: 'Rules' },
	});

	const registered = new Set();
	const registerRule = (id, path) => {
		registered.add(id);
		return joplin.settings.registerSettings({ [ruleKey(id)]: { value: '', type: 2, public: false, label: path } });
	};
	const saveRule = async (id, path, tags) => {
		if (!registered.has(id)) {
			await registerRule(id, path);
			const ids = parseJson(await joplin.settings.value('ruleIds'), []);
			if (!ids.includes(id)) await joplin.settings.setValue('ruleIds', JSON.stringify([...ids, id]));
		}
		await joplin.settings.setValue(ruleKey(id), tags);
	};

	const startPaths = folderPaths(await all(['folders'], ['id', 'title', 'parent_id']));
	for (const [id, tags] of Object.entries(parseJson(await joplin.settings.value('rules'), {}))) {
		const folder = startPaths.find(f => f.id === id);
		if (folder) await saveRule(id, folder.path, tags);
	}
	await joplin.settings.setValue('rules', '{}');
	for (const id of parseJson(await joplin.settings.value('ruleIds'), [])) {
		const folder = startPaths.find(f => f.id === id);
		if (folder && !registered.has(id)) await registerRule(id, folder.path);
	}

	const dialog = await joplin.views.dialogs.create('notebookAutoTagDialog');
	await joplin.views.dialogs.addScript(dialog, './dialog.js');
	await joplin.views.dialogs.addScript(dialog, './dialog.css');
	await joplin.views.dialogs.setButtons(dialog, [{ id: 'close', title: 'Close' }]);
	let opened = 0;

	await joplin.commands.register({
		name: 'notebookAutoTag.manage',
		label: 'Notebook Auto Tag: set tags for notebooks',
		execute: async () => {
			const paths = folderPaths(await all(['folders'], ['id', 'title', 'parent_id']));
			if (!paths.length) return;
			// The comment makes the HTML differ each time, so a reopened dialog starts fresh.
			await joplin.views.dialogs.setHtml(dialog, `${dialogHtml(paths, await loadRules())}<!-- ${opened++} -->`);
			await joplin.views.dialogs.open(dialog);
		},
	});
	// dialog.js sends every tag edit here, so nothing needs a Save button.
	let saving = Promise.resolve();
	await joplin.views.panels.onMessage(dialog, message => {
		if (!message || message.type !== 'save') return;
		saving = saving.then(async () => {
			const folder = folderPaths(await all(['folders'], ['id', 'title', 'parent_id'])).find(f => f.id === message.folder);
			if (folder) await saveRule(folder.id, folder.path, parseTags(message.tags).join(', '));
		}).catch(error => console.warn('Notebook Auto Tag:', error));
		return saving;
	});
	await joplin.views.menuItems.create('notebookAutoTagMenu', 'notebookAutoTag.manage', 'tools');

	// Where each note was last seen, so an update only counts when the notebook changed.
	const parents = new Map();
	for (const note of await all(['notes'], ['id', 'parent_id'])) parents.set(note.id, note.parent_id);

	let queue = Promise.resolve(); // one note at a time, so a new tag is never created twice
	await joplin.workspace.onNoteChange(({ id, event }) => {
		if (event === 3) { parents.delete(id); return; } // ItemChangeEventType.Delete
		queue = queue.then(async () => {
			const note = await joplin.data.get(['notes', id], { fields: ['parent_id'] }).catch(() => null);
			if (!note) return;
			const before = parents.get(id);
			parents.set(id, note.parent_id);
			if (event === 1 || before !== note.parent_id) await addTags(id, note.parent_id);
		}).catch(error => console.warn('Notebook Auto Tag:', error));
	});
}

if (typeof joplin !== 'undefined') joplin.plugins.register({ onStart: start });
else module.exports = { parseTags, folderPaths, tagsFor, dialogHtml };
