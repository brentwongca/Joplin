const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(`${__dirname}/index.js`, 'utf8');

async function setup() {
    let folder = { id: 'A' };
    let handler;
    let now = 0;
    let nextHandle = 0;
    const scheduled = new Map();
    const calls = [];
    const context = vm.createContext({ console, joplin: { plugins: { register() {} } } });
    vm.runInContext(source, context);
    const api = {
        workspace: {
            selectedFolder: async () => folder,
            onNoteSelectionChange: async callback => { handler = callback; },
        },
        commands: { execute: async command => { calls.push({ command, folder: folder.id }); } },
    };
    const timers = {
        setTimeout(callback, delay) { const id = ++nextHandle; scheduled.set(id, { callback, at: now + delay }); return id; },
        clearTimeout(id) { scheduled.delete(id); },
        setInterval(callback) { timers.poll = callback; return ++nextHandle; },
        clearInterval() { timers.poll = () => {}; },
    };
    const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
    const watcher = context.createNotebookWatcher(api, timers);
    await watcher.start();
    return {
        api, calls, watcher,
        setFolder(id) { folder = id ? { id } : null; },
        async poll() { timers.poll(); await flush(); },
        async event(value) { handler({ value }); await flush(); },
        async advance(delay) {
            now += delay;
            for (const [id, entry] of [...scheduled]) {
                if (entry.at > now) continue;
                scheduled.delete(id);
                entry.callback();
                await flush();
            }
        },
    };
}

test('startup uses public API without Electron remote or focus changes', async () => {
    const s = await setup();
    await s.poll();
    await s.advance(1000);
    assert.deepEqual(s.calls, []);
    assert.doesNotMatch(source, /require\s*\(|executeJavaScript|__reactFiber/);
});

test('folder change reveals after render delay and repeats once', async () => {
    const s = await setup();
    s.setFolder('B');
    await s.poll();
    await s.advance(119);
    assert.equal(s.calls.length, 0);
    await s.advance(1);
    assert.deepEqual(s.calls, [{ command: 'focusElementSideBar', folder: 'B' }]);
    await s.advance(300);
    assert.equal(s.calls.length, 2);
    await s.advance(1000);
    assert.equal(s.calls.length, 2);
});

test('empty notebook is detected without note-selection event', async () => {
    const s = await setup();
    s.setFolder('empty');
    await s.poll();
    await s.advance(120);
    assert.equal(s.calls[0].folder, 'empty');
});

test('normal note movement in same notebook does not steal focus', async () => {
    const s = await setup();
    await s.event(['note1']);
    await s.event(['note2']);
    await s.advance(1000);
    assert.equal(s.calls.length, 0);
});

test('same notebook reselect is handled when Joplin clears selected notes', async () => {
    const s = await setup();
    await s.event([]);
    await s.event(['note1']);
    await s.advance(120);
    assert.equal(s.calls[0].folder, 'A');
});

test('rapid navigation cancels stale reveal', async () => {
    const s = await setup();
    s.setFolder('B');
    await s.poll();
    s.setFolder('C');
    await s.poll();
    await s.advance(120);
    assert.deepEqual(s.calls, [{ command: 'focusElementSideBar', folder: 'C' }]);
});

test('selection is rechecked before scheduled focus', async () => {
    const s = await setup();
    s.setFolder('B');
    await s.poll();
    s.setFolder('C');
    await s.advance(120);
    assert.equal(s.calls.length, 0);
});

test('unchanged folder never repeatedly schedules focus', async () => {
    const s = await setup();
    s.setFolder('B');
    await s.poll();
    await s.advance(120);
    await s.advance(300);
    for (let i = 0; i < 5; i++) await s.poll();
    await s.advance(1000);
    assert.equal(s.calls.length, 2);
});

test('no selected folder does not crash', async () => {
    const s = await setup();
    s.setFolder(null);
    await s.poll();
    await s.event([]);
    await s.advance(1000);
    assert.equal(s.calls.length, 0);
});

test('stop cancels pending work', async () => {
    const s = await setup();
    s.setFolder('B');
    await s.poll();
    s.watcher.stop();
    await s.advance(1000);
    assert.equal(s.calls.length, 0);
});
