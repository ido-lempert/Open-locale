# 1183: Confirm raw CSV representation in the JavaScript SDK

- Developer: Keep both existing public methods and types. Require the server's raw-mode response header for opted-in CSV files and ZIPs. For raw text, require CSV media type and decode UTF-8 without replacement or removal of a received BOM.
- Product: The SDK no longer silently treats a spreadsheet-safe response as lossless. Default and explicit safe CSV still work without a receipt. Older servers without the receipt require safe mode or an upgrade for the raw helpers.
- Designer: Explain the compatibility requirement in the SDK docs. Errors distinguish unconfirmed raw mode and invalid text without quoting the download. No UI change or screenshot.
- Security: Keep the existing path and ZIP envelope checks, and do not introduce spreadsheet parsing. Raw exports are for interchange, not spreadsheet use. Real API receipts are visible under CORS for both endpoints.
- QA/integration: 186 SDK contracts, strict type/package and runtime checks, and 957 local PostgreSQL/API SDK checks passed. The safe ZIP kept the protective prefix and the verified raw ZIP kept the original value. Removing the receipt guard let the malformed success through and failed the targeted contract; restored before the final run. No registry, worker, Compose or coverage change.
