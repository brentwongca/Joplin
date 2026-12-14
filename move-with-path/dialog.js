// Filter the list as the user types; arrows move the highlight while typing.
let all = null; // every option of the dialog currently shown
let source = null; // the <select> they came from

function list() {
	const select = document.getElementById('folder');
	if (select && select !== source) {
		source = select;
		all = Array.from(select.options).map(o => ({ value: o.value, text: o.text }));
	}
	return select;
}

document.addEventListener('input', event => {
	const select = list();
	if (event.target.id !== 'q' || !select) return;
	const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean);
	const matches = all.filter(o => words.every(w => o.text.toLowerCase().includes(w)));
	select.replaceChildren(...matches.map(o => new Option(o.text, o.value)));
	select.selectedIndex = matches.length ? 0 : -1;
});

document.addEventListener('keydown', event => {
	const select = list();
	const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
	if (!step || event.target.id !== 'q' || !select || !select.options.length) return;
	event.preventDefault();
	select.selectedIndex = Math.max(0, Math.min(select.options.length - 1, select.selectedIndex + step));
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
