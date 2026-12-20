# 1215: Mark the language of in-context translation previews

- Developer: Set the frame document language to English. Set a preview's locale only when it contains actual source or translated text. Empty or missing notices inherit English, including after rerenders.
- Product: Assistive technology can distinguish the English interface from translated text in saved-value comparisons and save conflicts. A missing or empty value does not present its English notice as a translation.
- Designer: Inspected the conflict view with Hebrew server text, English controls, and an unchanged draft. Text direction still follows the text; no visual relayout.
- Security: Only DOM metadata changed. Translation text is still inserted as text and never sent in host replies. No extra reads, writes, or permission changes.
- QA/integration: Uncached API build, 176 Chrome/PostgreSQL editor checks, 70 embed checks, and five docs checks passed. Dropping only the conflict's locale tag failed exactly its regression, then the restored build passed. Tests verify DOM language inheritance, not spoken output from a screen reader. No Compose or worker change; coverage unchanged.
