# 1350: Validate Android resource names on import and export

- Developer: Apply the Android identifier rule with JavaScript Unicode XID properties, allowing an initial underscore and later dots and dashes. The tested AAPT2 2.20 build rejects supplementary characters and join controls in resource names, so this supported subset excludes them. Unicode property tables may differ between compiler releases.
- Product: Reject names such as a leading digit or embedded slash before importing a file or returning an invalid Android download. Supported non-ASCII names remain accepted and values can still contain emoji. JSON still keeps other saved names exactly.
- Designer: Inspected fresh desktop and mobile blocked-export screens. The text now says the names are not valid Android resource names, offers JSON and shows that nothing downloaded. It leaves the unsaved draft visible.
- Security: The resource-name check runs after XML entity decoding on import. Preview/write reject the whole file, and file/ZIP export emits no attachment or private key names on rejection. The separate XML 1.0 character rejection remains intact.
- QA/integration: Two focused tests failed before validation. Uncached API and production web builds, 708 API tests (15 real AAPT2 tests), 39 web tests, 794 format checks, 38 Chrome export-scope checks and five docs checks passed. The browser verified valid export before seeding the invalid saved name, then blocked both file and ZIP and verified the exact JSON fallback.

Reference: [AOSP AAPT2 Unicode identifier rules](https://android.googlesource.com/platform/frameworks/base/+/55269f757e44b25706e26977ca3f69ce079490f5/tools/aapt2/text/Unicode.cpp).
