# Unicon Helper (unicon-lsp)
#
#   make                 package unicon-lsp-<version>.vsix
#   make compile         compile TypeScript into out/
#   make publish         publish that package to both marketplaces
#   make publish-vscode  only to the VS Code Marketplace (uses $VSCE_PAT, or prompts)
#   make publish-ovsx    only to Open VSX (uses $OVSX_PAT)
#   make clean           remove out/ and the vsix
#
# PUBLISH_FLAGS is passed to both publishers; the tag workflow sets it to
# --skip-duplicate so a rerun skips a marketplace that already has the version.

NAME := $(shell node -p "require('./package.json').name")
VERSION := $(shell node -p "require('./package.json').version")
VSIX := $(NAME)-$(VERSION).vsix
OVSX ?= npx --yes ovsx
PUBLISH_FLAGS ?=

.PHONY: all deps compile package publish publish-vscode publish-ovsx clean

all: package

deps:
	npm install

compile: deps
	npm run compile

package: deps
	vsce package

publish: package
	vsce publish --packagePath $(VSIX) $(PUBLISH_FLAGS)
	$(OVSX) publish --packagePath $(VSIX) $(PUBLISH_FLAGS)

publish-vscode: package
	vsce publish --packagePath $(VSIX) $(PUBLISH_FLAGS)

publish-ovsx: package
	$(OVSX) publish --packagePath $(VSIX) $(PUBLISH_FLAGS)

clean:
	npm run clean
	rm -f $(VSIX)
