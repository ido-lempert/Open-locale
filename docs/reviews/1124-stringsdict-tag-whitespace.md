# 1124: Accept whitespace before .stringsdict tag endings

- Developer: Allow XML spaces, tabs and normalized line breaks before the ends of dictionary, key and string tags in the existing bounded reader. Do not trim the text inside a key or string or broaden the plural shape.
- Product: Existing supported plural files no longer need tag formatting edits before preview or import. Export stays canonical, and saved plural wording is unchanged.
- Designer: No screen change. Preview and import use existing receipts. An independent Python plist parser confirmed that spacing inside the tag boundaries leaves the parsed dictionary unchanged.
- Security: No attributes, extra field types, unrestricted DTD processing or new writes are allowed. Non-XML whitespace inside a tag remains invalid.
- QA/integration: Old build failed only the new spaced-tag fixture. Uncached API build, 54 focused format tests, and 613 live API/PostgreSQL format checks passed. The preview did not write; import retained both forms; and unit tests confirmed text padding and rejected unsupported attributes. Full Compose runtime, deployment and coverage unchanged.
