// Left: notebooks that have tags. Right: filter the notebook list, edit tags. Edits save themselves.
const rows = () => Array.from(document.querySelectorAll('#list label'));
const radio = row => row.querySelector('input');
const tagsBox = () => document.getElementById('tags');
let current = null; // the notebook row whose tags are in the box
let timer = null;

// Keep the left list in step with a row's tags.
function updateRule(row, tags) {
	const id = radio(row).value;
	let entry = Array.from(document.querySelectorAll('.rule')).find(e => e.dataset.folder === id);
	if (!tags) {
		if (entry) entry.remove();
	} else {
		if (!entry) {
			entry = document.createElement('div');
			entry.className = 'rule';
			entry.dataset.folder = id;
			entry.dataset.index = rows().indexOf(row);
			entry.title = row.dataset.path;
			entry.innerHTML = '<span class="rname"></span><span class="rtags"></span><span class="del" title="Remove">\u00d7</span>';
			entry.querySelector('.rname').textContent = row.dataset.path;
			const after = Array.from(document.querySelectorAll('.rule')).find(e => Number(e.dataset.index) > Number(entry.dataset.index));
			document.getElementById('rulelist').insertBefore(entry, after || null);
		}
		entry.querySelector('.rtags').textContent = tags;
	}
	document.getElementById('norules').hidden = !!document.querySelector('.rule');
}

function save() {
	clearTimeout(timer);
	if (!current) return;
	const tags = tagsBox().value.split(',').map(t => t.trim()).filter(Boolean).join(', ');
	if (tags === current.dataset.tags) return;
	current.dataset.tags = tags;
	current.querySelector('.tags').textContent = tags;
	updateRule(current, tags);
	webviewApi.postMessage({ type: 'save', folder: radio(current).value, tags });
}

// Show the full path of the notebook the tags will go to, so a wrong pick is easy to spot.
function show(row) {
	save(); // while `current` is still the old row
	current = row;
	tagsBox().value = row ? row.dataset.tags : '';
	document.getElementById('chosen').textContent = row ? `Tags for: ${row.dataset.path}` : 'No notebook matches';
}

function choose(row) {
	rows().forEach(r => { radio(r).checked = r === row; });
	show(row);
	if (row) row.scrollIntoView({ block: 'nearest' });
}

document.addEventListener('input', event => {
	if (event.target.id === 'tags') {
		clearTimeout(timer);
		timer = setTimeout(save, 700);
		return;
	}
	if (event.target.id !== 'q') return;
	const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean);
	// Indent like the sidebar while browsing; show the parent path while searching.
	document.getElementById('list').classList.toggle('searching', words.length > 0);
	rows().forEach(r => { r.hidden = !words.every(w => r.dataset.path.toLowerCase().includes(w)); });
	choose(rows().find(r => !r.hidden));
});

document.addEventListener('change', event => {
	if (event.target.name === 'folder') show(event.target.closest('label'));
	if (event.target.id === 'tags') save();
});
document.addEventListener('focusout', event => { if (event.target.id === 'tags') save(); });

document.addEventListener('click', event => {
	const entry = event.target.closest('.rule');
	if (!entry) return;
	const q = document.getElementById('q');
	q.value = '';
	document.getElementById('list').classList.remove('searching');
	rows().forEach(r => { r.hidden = false; });
	choose(rows().find(r => radio(r).value === entry.dataset.folder));
	if (event.target.closest('.del')) { // × removes the rule: same as clearing its tags
		tagsBox().value = '';
		save();
	} else {
		tagsBox().focus();
	}
});

document.addEventListener('keydown', event => {
	if (event.target.id === 'tags' && event.key === 'Enter') save();
	if (event.target.id !== 'q') return;
	if (event.key === 'Enter') { // Done searching: go write the tags.
		event.preventDefault();
		event.stopPropagation();
		tagsBox().focus();
		return;
	}
	const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
	if (!step) return;
	event.preventDefault();
	const visible = rows().filter(r => !r.hidden);
	const at = visible.findIndex(r => radio(r).checked);
	choose(visible[Math.max(0, Math.min(visible.length - 1, at + step))]);
}, true);

// Keep the cursor in the search box when a notebook row is clicked.
document.addEventListener('mousedown', event => {
	if (event.target.closest('#list label')) event.preventDefault();
});

// Joplin swaps the dialog HTML without reloading this script, so set up each new one.
let focused = null;
setInterval(() => {
	const box = document.getElementById('q');
	if (box && box !== focused && box.offsetParent) {
		box.focus();
		focused = box;
		const picked = document.querySelector('#list input:checked');
		current = picked && picked.closest('label');
		if (picked) current.scrollIntoView({ block: 'center' });
	}
}, 100);
