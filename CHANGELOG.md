# Changelog

All notable changes to Octavo. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/). Until 1.0.0, a minor version adds features and a patch version fixes bugs.

## [Unreleased]

### Added
- Export to HTML and PDF, from the Export button in the toolbar, Export › in a tab's menu, or shortcuts you set in Settings › Shortcuts. The export shows the document as its tab does, unsaved edits included, always in the light theme, under its title (its top heading, or else its file name), its properties and a Contents list of its headings. The HTML file holds its local images, formulas and diagrams, so it opens anywhere on its own; the PDF is A4 with page numbers, and keeps code blocks, tables, images and diagrams on one page where they fit
- Footnotes show their note beside the number, when the pointer rests on it, it gets the keyboard focus or, in Edit, it is selected. Links in the preview work, its text can be selected and a long note scrolls. In the reading view, clicking a number goes to its note, and the note's ↩ goes back to the number you came from, as does Back (Alt+Left)

### Changed
- Documents with many formulas open faster in the reading view, also with Done, in another tab and where you left off after a restart, and saving edits no longer draws them again
- Mermaid diagrams are drawn with Mermaid 12.2, which sizes circles in diagrams a little differently

### Fixed
- Formulas in the reading view and in exports show as they do in Edit: superscripts, subscripts and limits at their right size and place, `\boxed` with its box, and `\tag` at the right edge
- Edits made while a save is still writing are no longer lost when you press Done, switch the view or the tab, close the tab or the window, or use Save as
- The place where a dragged tab or file will land is light blue in the light theme instead of pink

## [0.6.1] - 2026-11-30

### Added
- Find has Match case (Alt+C), Whole word (Alt+W) and Regular expression (Alt+R) in the reading view, Edit and Source; they stay set until the app closes. Regular expressions use JavaScript syntax, and an invalid one shows its error in the find bar
- Find and replace while editing (Ctrl+H, or the arrow beside the find field): Replace changes the current match and goes to the next, Replace all changes every match in one undo step. With a regular expression, `$1`, `$<name>`, `$&` and `$$` work in the replacement. Replaced text keeps its formatting, and the save still rewrites only the blocks that changed

### Changed
- Source mode uses the same find bar as the reading view and Edit, in place of its own
- Find while editing matches formulas by their source, also before they are drawn, and replaces text inside them
- The match count stops at 1000+ on very long documents

### Fixed
- Task boxes in the reading view can be ticked when the item's text starts with formatting, a link or code
- Windows' list of installed apps shows the right publisher for Octavo instead of "github"

## [0.6.0] - 2026-11-10

### Added
- Task boxes can be ticked in the reading view: a click or Space ticks or unticks a box and saves the file at once, changing only that character. Turn it off with Tick task boxes while reading in Settings › Reading

### Changed
- Edit opens faster on long documents: the editor no longer lays out the document while it loads, draws formulas as they come into view, and skips its check of a file it has already checked, also after a restart. Documents with many `$` prices also open faster for reading

## [0.5.0] - 2026-11-07

The first release of Octavo, a Markdown reader and editor for Windows. Free and open source under the MIT license.

### Added
- Reading view: GitHub Flavored Markdown with tables, task lists and footnotes, math, Mermaid diagrams, images, sanitized HTML and highlighted code with a Copy button; frontmatter shows as properties. Diagrams, images and tables open large over the window, where diagrams and images zoom and can be dragged
- An outline that follows your place, in the sidebar or beside the text on the left or the right; find in document; back and forward between linked files; and a right-click menu with Copy, Select all and the addresses of links and images
- Reading settings: theme, font, text size, line width, wide tables and distraction-free mode; table columns can be resized and are remembered per file
- Editing in place (Ctrl+E) with a formatting bar and floating bar, editing of tables, links, images, math, Mermaid diagrams and properties, and a Preview of the edits
- Source mode (Ctrl+Shift+M) for the document's Markdown, with line numbers and find and replace
- Saving that rewrites only the blocks you edited and keeps the file's line endings, with autosave, a backup before the first save, Revert to original, and a choice with Compare when the file changes on disk
- Tabs that come back on the next launch, can be dragged into a new order, shrink to fit, have a right-click menu and a list of every open tab, and Reopen closed tab (Ctrl+Shift+T)
- Workspaces: a folder's documents as a tree in the Files tab, Pinned documents, and workspaces of your own; each workspace keeps its own tabs, and Quick open (Ctrl+P) finds its documents by name
- Home: workspaces as cards, with covers drawn from the app's colors or a picture of your own, Open file… and Open folder…, and recent documents
- Settings › Colors sets the primary, secondary and accent colors and each of the app's colors for the light and the dark theme, warns when text becomes hard to read, and exports and imports `.octavo-theme.json` theme files
- Settings › Shortcuts: every shortcut can be changed, searched and reset, and keys shared by two actions are shown with a way to fix it
- The app's own dialogs, tooltips, checkboxes and scrollbars in both themes, one keyboard focus ring everywhere, and support for Windows high-contrast mode
- Octavo opens at the window size and position it had when it was closed, keeps its data in `%APPDATA%\Octavo`, and lists the open-source licenses it is built from in Settings › About
- Updates: Octavo checks for a new release when it starts, downloads it in the background and installs it when you restart; What's new shows the changes in each release
