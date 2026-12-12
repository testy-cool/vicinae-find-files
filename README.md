# Find Files for Vicinae

Search your Linux home directory from [Vicinae](https://vicinae.com) without running a second file indexer. Find Files looks up paths in the system’s `plocate` database as you type. If you just created a file, run a live search with `fd` to find it before the next index update.

![A live search for “find-files src” in Vicinae shows the source directory and three TypeScript files in this repository.](docs/find-files.png)

## Install

You need Vicinae with extension support, [Bun](https://bun.sh), Git, `plocate` and `fd`. On Linux Mint and Ubuntu the search packages are `plocate` and `fd-find`. The extension looks for `/usr/bin/plocate` and either `/usr/bin/fdfind` or `/usr/bin/fd`.

```sh
git clone https://github.com/testy-cool/vicinae-find-files.git
cd vicinae-find-files
bun install --frozen-lockfile
bun run install:local
```

Open **Find Files** in Vicinae and type `find-files src`. If you cloned this repo under your home directory, the search should find its source files. Press **Enter** on an empty result screen to search live, or **Ctrl+R** if other matches are already visible.

**Switching from Vicinae’s built-in search?** Once you’ve checked the results, open Vicinae settings, select the built-in **Files** extension and switch off **Enabled**. This stops its indexer and disables the built-in **Search Files** command. The installer leaves that choice and your launcher shortcuts alone.

## Search

Try `project readme` to match both words anywhere in a file or folder path. Searches ignore case and treat punctuation literally. Indexed search starts at three characters. Live search also works with shorter queries. Editing the query or changing folders switches back to the index.

| Key | Action |
| --- | --- |
| Ctrl+P | Choose a folder |
| Enter | Open the selected result, or search live when the list is empty |
| Shift+Enter | Reveal the selection in your file manager |
| Ctrl+Shift+C | Copy the full path |
| Ctrl+R | Search live with a result selected |

These are Vicinae’s default Linux shortcuts on the tested version, 0.24.0. If you set an alias such as `f`, press **f** then **Space** and wait for the view to open before typing. Vicinae 0.24 can drop letters typed during that transition. You can also add Find Files to your fallback commands and pass in a query from the main launcher.

### Folders and limits

- **Home** covers your home directory. In the extension preferences, **Search folders** accepts a comma-separated list of immediate subfolder names, such as `Work, Projects, .config`. Only existing local folders appear in the menu.
- Indexed results depend on your system’s database coverage and update schedule. The extension checks that each match still exists. Live search includes hidden files and files ignored by Git. It uses two threads and stays on one filesystem.
- Both modes show symbolic links by name and skip their contents. They also exclude common caches, backups, dependencies and build directories. See the [exclusion list](src/search.ts).
- The list ranks up to 96 eligible paths and shows the best 80. **Partial results** also appears if output reaches 16 MiB or a search reaches its time limit of 2.5 seconds indexed or 8 seconds live. Add another word or choose a smaller folder.

## Update or remove

To update, run `git pull --ff-only` in the checkout, then repeat `bun install --frozen-lockfile` and `bun run install:local`. The installer saves the previous version in `vicinae/extensions-backups` under your XDG data directory.

To remove Find Files, move `~/.local/share/vicinae/extensions/find-files` out of the extensions directory. If you set `XDG_DATA_HOME`, use that directory in place of `~/.local/share`. Remove any fallback you added and re-enable the built-in indexer if you want to use it again.

## Development

Run `bun run typecheck`, `bun run test` and `bun run build` after installing dependencies. Tests use Node.js 22.22+, `fd` and `/usr/sbin/plocate-build`. They build a temporary database and leave the system index alone.

[MIT license](LICENSE)
