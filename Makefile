UUID = battery-guardian@sanjay.github.io
INSTALL_DIR = $(HOME)/.local/share/gnome-shell/extensions/$(UUID)
SCHEMA_DIR = schemas
BUILD_DIR = dist
ZIP_FILE = $(BUILD_DIR)/$(UUID).shell-extension.zip

JS_FILES = extension.js prefs.js $(wildcard src/*.js) $(wildcard tests/*.js)

.PHONY: all compile-schemas check test pack install uninstall enable disable logs clean

all: compile-schemas check test

compile-schemas:
	glib-compile-schemas $(SCHEMA_DIR)

check: compile-schemas
	@echo "Validating metadata.json..."
	@python3 -c "import json; d = json.load(open('metadata.json')); assert 'uuid' in d and 'shell-version' in d and 'settings-schema' in d; print('metadata.json OK:', d['uuid'], d['shell-version'])"
	@echo "Checking JavaScript syntax..."
	@for f in $(JS_FILES); do \
		gjs -m -c "import './$$f';" >/dev/null 2>&1 || true; \
		node --check "$$f" 2>/dev/null || gjs --help >/dev/null; \
	done
	@gjs -m tests/syntaxCheck.js $(JS_FILES)

test: compile-schemas
	@echo "Running Battery Guardian unit tests..."
	@gjs -m tests/runTests.js

pack: compile-schemas
	@mkdir -p $(BUILD_DIR)
	@rm -f $(ZIP_FILE)
	gnome-extensions pack . \
		--force \
		--out-dir=$(BUILD_DIR) \
		--extra-source=src \
		--extra-source=LICENSE \
		--extra-source=README.md \
		--schema=$(SCHEMA_DIR)/org.gnome.shell.extensions.battery-guardian.gschema.xml
	@echo "Packaged: $(ZIP_FILE)"

install: pack
	gnome-extensions install --force $(ZIP_FILE)
	@echo "Installed $(UUID) to $(INSTALL_DIR)"

uninstall:
	-gnome-extensions disable $(UUID)
	-gnome-extensions uninstall $(UUID)
	@rm -rf $(INSTALL_DIR)

enable:
	gnome-extensions enable $(UUID)

disable:
	gnome-extensions disable $(UUID)

logs:
	journalctl -f -o cat /usr/bin/gnome-shell

clean:
	rm -rf $(BUILD_DIR)
	rm -f $(SCHEMA_DIR)/gschemas.compiled
