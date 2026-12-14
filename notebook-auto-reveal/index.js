'use strict';

// Use the Joplin plugin API only. No Electron remote or React internals.
function createNotebookWatcher(api, timers = globalThis) {
    let currentId = null;
    let generation = 0;
    let checking = false;
    let checkAgain = false;
    let forceAgain = false;
    let reportedError = false;
    let stopped = false;
    const pendingTimers = new Set();

    const report = error => {
        if (reportedError) return;
        reportedError = true;
        console.warn('[Notebook Auto Reveal]', error.message || String(error));
    };
    const later = (callback, delay) => {
        const handle = timers.setTimeout(() => {
            pendingTimers.delete(handle);
            void callback().catch(report);
        }, delay);
        pendingTimers.add(handle);
    };
    const scheduleReveal = id => {
        const request = ++generation;
        const reveal = async retry => {
            if (stopped || request !== generation) return;
            const folder = await api.workspace.selectedFolder();
            if (stopped || request !== generation || !folder || folder.id !== id) return;
            await api.commands.execute('focusElementSideBar');
            // React can still be updating a newly expanded ancestor tree during
            // the first call. Repeat once after the selection has settled.
            if (retry && !stopped && request === generation) later(() => reveal(false), 300);
        };
        later(() => reveal(true), 120);
    };
    const check = async (force = false) => {
        if (stopped) return;
        if (checking) {
            checkAgain = true;
            forceAgain = forceAgain || force;
            return;
        }
        checking = true;
        try {
            const folder = await api.workspace.selectedFolder();
            if (stopped) return;
            const id = folder && folder.id;
            if (id && (id !== currentId || force)) {
                currentId = id;
                scheduleReveal(id);
            }
            reportedError = false;
        } catch (error) {
            report(error);
        } finally {
            checking = false;
            if (checkAgain) {
                const nextForce = forceAgain;
                checkAgain = false;
                forceAgain = false;
                void check(nextForce);
            }
        }
    };
    let interval;
    return {
        async start() {
            const folder = await api.workspace.selectedFolder();
            currentId = folder && folder.id;
            await api.workspace.onNoteSelectionChange(event => {
                // FOLDER_SELECT clears selected notes, even when reselecting the
                // same notebook. Ordinary note-to-note movement must not refocus.
                void check(Array.isArray(event.value) && event.value.length === 0);
            });
            // Empty notebooks may produce no note-selection event.
            interval = timers.setInterval(() => { void check(); }, 250);
            await check();
        },
        stop() {
            stopped = true;
            generation++;
            timers.clearInterval(interval);
            for (const handle of pendingTimers) timers.clearTimeout(handle);
            pendingTimers.clear();
        },
    };
}

joplin.plugins.register({
    onStart: async function () {
        const watcher = createNotebookWatcher(joplin);
        await watcher.start();
        console.info('[Notebook Auto Reveal] 1.0.1 started (plugin API).');
    },
});
