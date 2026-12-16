.PHONY: install check

install:
	./scripts/install.sh

check:
	bash -n scripts/install.sh
