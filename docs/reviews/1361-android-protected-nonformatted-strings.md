# 1361: Skip protected Android strings with formatting disabled

- Developer: Accept valid `formatted="false"` only when an ordinary or typed string is already protected by `translatable="false"`. Both flags still use the strict Android boolean parser. Plural flag handling and Android export stay unchanged.
- Product: A file can contain internal Android strings with non-format text without blocking valid sibling translations. Active `formatted="false"` resources still reject the file because the store cannot preserve that setting. Protected units are neither written nor recreated on export.
- Designer: Inspected a fresh 390px preview showing one key to create, one translation to update, zero unchanged and three protected skips, and a 1278px receipt showing one imported key/translation and three skips. The receipt does not list skipped content.
- Security: Protected markup and invalid flag values still reject. Duplicate identity is checked across writable and protected names. PostgreSQL checks confirm preview changes no keys/import runs/snapshots and importing does not overwrite or create protected values. ZIP reports a skip rather than importing the protected item.
- QA/integration: The direct parser and real AAPT2 conformance probes both failed on the previous code after compilation succeeded, then passed with the change. Uncached API build, 745 API tests including 19 real AAPT2 checks, 805 HTTP/PostgreSQL format checks, 145 Chrome import checks and five docs checks passed. The format coverage row remains partial.

Source: [AAPT2 resource parser](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/tools/aapt2/ResourceParser.cpp).
