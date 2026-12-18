# 1141: Leave unchanged glossary results unscored

- Developer: Treat an unchanged glossary output as unscored even when it contains placeholders. Changed glossary results and the pseudo provider still use the existing structural score.
- Product: Copying the source because the glossary has no match should not count as a perfect result. A configured translation identical to the source is also unscored. Existing persisted scores are not recalculated.
- Designer: No screen changes. Existing summaries use their current unscored path, so copied rows no longer inflate the scored count. The README distinguishes structural scores from language quality.
- Security: No new provider, authorization, network calls or write paths. Source fallback, unverified status, and provider provenance are unchanged.
- QA/integration: The old build failed the regression where a missing glossary match had placeholders. Uncached API build, 30 provider unit checks and 63 real API/PostgreSQL MT checks passed. The integration test verified the unchanged text persisted with no score, the real hit kept its score and only one result counted as scored. Full Compose runtime, deployment and coverage unchanged.
