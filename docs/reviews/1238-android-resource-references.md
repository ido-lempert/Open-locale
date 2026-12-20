# 1238: Reject active Android references in plain-text imports

- Developer: Check XML-decoded text for recognized Android resource and theme references and null/empty markers before interpreting string escapes. Apply this to supported strings and plural forms being imported. Quoted or escaped markers remain literal text; protected resources are still skipped.
- Product: Import no longer turns a resource alias into a literal string that changes behavior when exported to an Android app. The error tells users to provide the resolved text or escape a literal marker. An unsupported reference rejects the whole import.
- Designer: No visual layout change. The import API gives a specific error for this distinction and the README documents how to keep a marker literal.
- Security: No resource resolution or file access is added. The check only distinguishes structured values from literal text. The real HTTP preview and import test verifies that rejecting a reference cannot partially replace another resource in the upload.
- QA/integration: Uncached API build, 264 translation checks including two tests with the real Android AAPT2 compiler, 693 real HTTP/PostgreSQL format checks, and five docs checks passed. Removing the plural reference check failed exactly the new parser regression; restoring it passed. No coverage, worker, or Compose change.

References: [Android Developers, alias resources](https://developer.android.com/guide/topics/resources/providing-resources?authuser=1) and [AAPT2 reference parsing](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/tools/aapt2/ResourceUtils.cpp).
