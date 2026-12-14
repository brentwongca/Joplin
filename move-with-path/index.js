// Replaces "Move to notebook" with a picker that shows each notebook's full path.

// Leading dots are only there to order notebooks in the sidebar; don't show them.
const displayName = title => String(title).replace(/^[.\s]+/, '') || String(title);

// [{id, title, parent_id}] -> [{id, name, parent, path, depth}] in tree order.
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
		return {
			id: folder.id,
			name: names[names.length - 1],
			parent: names.slice(0, -1).join(' / '),
			path: names.join(' / '),
			depth: names.length - 1,
			chain, // raw titles: the sort key, so the dots still order the list
		};
	}).sort((a, b) => {
		for (let i = 0; i < Math.min(a.chain.length, b.chain.length); i++) {
			const order = a.chain[i].localeCompare(b.chain[i]);
			if (order) return order;
		}
		return a.chain.length - b.chain.length;
	});
}

const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The search box stays outside the <form>: inside it, Enter would submit twice.
function dialogHtml(paths) {
	const rows = paths.map((f, i) => `<label style="--depth:${f.depth || 0}" data-path="${escapeHtml(f.path)}">
<input type="radio" name="folder" value="${f.id}"${i === 0 ? ' checked' : ''}>
<span class="name">${escapeHtml(f.name)}</span><span class="parent">${escapeHtml(f.parent || '')}</span></label>`).join('');
	return `<div id="picker"><div class="search"><span>Move to notebook:</span><input type="text" id="q" autocomplete="off"></div>
<form name="move"><div id="list">${rows}</div></form></div>`;
}

async function allFolders() {
	const folders = [];
	let page = 1;
	let result;
	do {
		result = await joplin.data.get(['folders'], { fields: ['id', 'title', 'parent_id'], page: page++ });
		folders.push(...result.items);
	} while (result.has_more);
	return folders;
}

// Where the items may go. Notebooks can't move into themselves or their own
// children, and may also go to the top level; notes may not.
function targets(folders, itemIds) {
	const items = new Set(itemIds);
	const byId = new Map(folders.map(f => [f.id, f]));
	const insideItems = id => {
		const seen = new Set();
		for (let f = byId.get(id); f && !seen.has(f.id); f = byId.get(f.parent_id)) {
			if (items.has(f.id)) return true;
			seen.add(f.id);
		}
		return false;
	};
	const paths = folderPaths(folders).filter(f => !insideItems(f.id));
	return itemIds.every(id => byId.has(id)) ? [{ id: 'top', name: '(top level)', path: '(top level)' }, ...paths] : paths;
}

async function register() {
	const dialog = await joplin.views.dialogs.create('movePathDialog');
	await joplin.views.dialogs.addScript(dialog, './dialog.js');
	await joplin.views.dialogs.addScript(dialog, './dialog.css');
	await joplin.views.dialogs.setButtons(dialog, [{ id: 'ok', title: 'Move' }, { id: 'cancel' }]);
	let opened = 0;

	const move = async (itemIds) => {
		// Menus pass the ids; a keyboard shortcut passes none. Sidebar menus pass notebook ids.
		const ids = itemIds && itemIds.length ? itemIds : await joplin.workspace.selectedNoteIds();
		if (!ids.length) return;
		const folders = await allFolders();
		// The comment makes the HTML differ each time, so a reopened dialog starts fresh.
		await joplin.views.dialogs.setHtml(dialog, `${dialogHtml(targets(folders, ids))}<!-- ${opened++} -->`);
		const result = await joplin.views.dialogs.open(dialog);
		const choice = result.id === 'ok' && result.formData && result.formData.move && result.formData.move.folder;
		if (!choice) return;
		const folderIds = new Set(folders.map(f => f.id));
		const parentId = choice === 'top' ? '' : choice;
		for (const id of ids) {
			await joplin.data.put([folderIds.has(id) ? 'folders' : 'notes', id], null, { parent_id: parentId });
		}
	};

	// Same name as the built-in command, so every existing menu and shortcut runs this one.
	const takeOver = () => joplin.commands.register({ name: 'moveToFolder', label: 'Move to notebook', execute: move });
	await takeOver();
	// ponytail: Joplin puts its own runtime back when the main screen remounts (e.g. after
	// Options) and no plugin event says so, hence re-registering on a timer.
	await joplin.workspace.onNoteSelectionChange(() => { void takeOver(); });
	setInterval(() => { void takeOver(); }, 5000);
}

if (typeof joplin !== 'undefined') joplin.plugins.register({ onStart: register });
else module.exports = { folderPaths, dialogHtml, targets };
