// Filter the list as the user types; arrows move the highlight while typing.
const rows = () => Array.from(document.querySelectorAll('#list label'));
const radio = row => row.querySelector('input');

function choose(row) {
	rows().forEach(r => { radio(r).checked = r === row; });
	if (row) row.scrollIntoView({ block: 'nearest' });
}

document.addEventListener('input', event => {
	if (event.target.id !== 'q') return;
	const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean);
	// Indent like the sidebar while browsing; show the parent path while searching.
	document.getElementById('list').classList.toggle('searching', words.length > 0);
	rows().forEach(r => { r.hidden = !words.every(w => r.dataset.path.toLowerCase().includes(w)); });
	choose(rows().find(r => !r.hidden));
});

document.addEventListener('keydown', event => {
	const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
	if (!step || event.target.id !== 'q') return;
	event.preventDefault();
	const visible = rows().filter(r => !r.hidden);
	const at = visible.findIndex(r => radio(r).checked);
	choose(visible[Math.max(0, Math.min(visible.length - 1, at + step))]);
});

// Keep the cursor in the search box when a row is clicked, so Enter still moves.
document.addEventListener('mousedown', event => {
	if (event.target.closest('#list label')) event.preventDefault();
});

// Joplin swaps the dialog HTML without reloading this script, so focus each new search box.
let focused = null;
setInterval(() => {
	const box = document.getElementById('q');
	if (box && box !== focused && box.offsetParent) {
		box.focus();
		focused = box;
	}
}, 100);
