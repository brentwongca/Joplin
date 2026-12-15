# Move to notebook (full path)

Replaces Joplin's **Move to notebook** dialog with a searchable list that shows each notebook's full path, so notebooks with the same name can be told apart.

- Search by any part of the path; indentation follows the sidebar while browsing.
- Works from the right-click menu and the keyboard shortcut, for notes and notebooks.
- Notebooks can also be moved to the top level.

The plugin registers a command named `moveToFolder`, the same name as the built-in one, so every existing menu entry and shortcut opens this dialog. Disable the plugin to get the built-in dialog back.

## Install

Tools → Options → Plugins → search "Move to notebook (full path)", or Install from file, then restart Joplin.

## Build

```powershell
npm test
npm run dist
```
