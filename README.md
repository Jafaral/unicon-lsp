# Unicon Helper

This extension provides support for the Unicon Programming Language using:
- Syntax highlighting for Unicon and ucode
- Language Server Protocol (LSP)
- Language Server Index Format (LSIF)
- Code Snippets

Syntax highlighting, LSIF support and code snippets are baked into the extension itself. LSP requires running
Unicon Language Server which is shipped with Unicon sources.
See LSP Requirements below.

To use code snippets, see example below:

![SnippetsDemo1](snippets/Demo1.gif)

You can tab through each option in order like this:

![SnippetsDemo2](snippets/Demo2.gif)

Brought to you by:
- Mark Stowell
- Max Streeter
- Nathan Shapiro
- Jafar Al-Gharaibeh

Syntax highlighting comes from Margret Riegert's Unicon Syntax extension
(github.com/Jafaral/unicon-vscode-syntax), which this extension replaces;
uninstall Unicon Syntax once this one is installed.

## LSIF database

The extension ships an LSIF database of Unicon's own libraries in
`data/unicon.lsif`, and uses it when the workspace is a Unicon source tree.
To regenerate it with the `ulsp` of a built Unicon source tree:

    make lsif UNICON=/path/to/unicon

## LSP Requirement

- download and build the latest source of Unicon
- install or add unicon/bin to your system path

The extension starts `ulsp` and talks to it over standard input and output.
If `ulsp` is not on your path, set `uniconHelper.serverPath` to its full path.
A `ulsp` too old to take `--stdio` can still be used by setting
`uniconHelper.transport` to `socket` (TCP port 7979, one window at a time).
