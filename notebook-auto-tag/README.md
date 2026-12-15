# Notebook Auto Tag

Adds tags to every note created in, or moved into, a notebook you choose. Sub-notebooks are included.

## Use

Open **Tools → Notebook Auto Tag: set tags for notebooks**.

- Search the notebook list on the right and pick a notebook. The path of the target is shown above the Tags field.
- Type its tags, separated by commas. Edits save on their own.
- The left list shows every notebook that has tags. Click one to edit it, or click × to remove its rule.

Removing a rule does not remove tags from notes that already have them.

## Install

Tools → Options → Plugins → gear → Install from file, then restart Joplin.

## Build

```powershell
node test.js
tar --format=ustar -cf local.brent.notebook-auto-tag.jpl manifest.json index.js dialog.js dialog.css
```
