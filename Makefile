# Unicon Helper (unicon-lsp)
#
#   make            package unicon-lsp-<version>.vsix
#   make compile    compile TypeScript into out/
#   make publish    publish that package (uses $VSCE_PAT, or prompts)
#   make clean      remove out/ and the vsix

NAME := $(shell node -p "require('./package.json').name")
VERSION := $(shell node -p "require('./package.json').version")
VSIX := $(NAME)-$(VERSION).vsix

.PHONY: all deps compile package publish clean

all: package

deps:
	npm install

compile: deps
	npm run compile

package: deps
	vsce package

publish: package
	vsce publish --packagePath $(VSIX)

clean:
	npm run clean
	rm -f $(VSIX)
