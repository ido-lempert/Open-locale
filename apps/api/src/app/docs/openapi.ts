// Hand-maintained OpenAPI 3.0 spec for the public REST API v1.
// Every route below mirrors a real controller route; docs checks assert the
// count stays in sync with the implemented surface.
const json = { schema: { type: 'object', additionalProperties: true } };
const p = (summary: string, tag: string, body = false) => ({
  summary,
  tags: [tag],
  security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
  ...(body ? { requestBody: { required: true, content: { 'application/json': json } } } : {}),
  responses: {
    '2XX': { description: 'Success', content: { 'application/json': json } },
    '401': { description: 'Missing or invalid credentials' },
    '403': { description: 'Authenticated but not permitted (scope or role)' },
  },
});
const pub = (summary: string, tag: string, body = false) => {
  const d = p(summary, tag, body) as Record<string, unknown>;
  delete d.security;
  return d;
};

const invalidXmlExport = { description: 'The selected XML output would contain a character forbidden by XML 1.0. No file is returned and saved text is unchanged.' };
const xmlExport = (summary: string, tag = 'import/export') => ({
  ...p(summary, tag), responses: { ...p(summary, tag).responses, '422': invalidXmlExport },
});

const localeExport = (summary: string, xml = false, unavailable = invalidXmlExport) => {
  const op = xml ? xmlExport(summary) : p(summary, 'import/export');
  return { ...op, responses: { ...op.responses, ...(xml ? {'422': unavailable} : {}), '404': { description: 'Project, branch or exact configured locale unavailable' } } };
};

const BUNDLE_FORMATS = ['json', 'csv', 'android', 'ios', 'stringsdict', 'po', 'pot', 'xliff', 'resx', 'properties', 'ini', 'js', 'srt', 'stf', 'reactnative', 'qt', 'php', 'plist', 'arb', 'yaml', 'xcstrings', 'xlsx'];
const bundleFormat = { name: 'format', in: 'path', required: true, description: 'Bundle format; unknown values reject 400.', schema: { type: 'string', enum: BUNDLE_FORMATS } };
const rawCsvReceipt = {
  'X-OpenLocale-CSV-Mode': { schema: { type: 'string', enum: ['raw'] },
    description: 'Present on a successful CSV or CSV ZIP export requested with mode=raw.' },
};
const csvModeParam = { name: 'mode', in: 'query', required: false,
  description: 'CSV only: raw is for lossless interchange, not spreadsheet use. Default is spreadsheet-safe. Single string only.',
  schema: { type: 'string' } };
const propertiesEncodingReceipt = {
  'X-OpenLocale-Properties-Encoding': { schema: { type: 'string', enum: ['ascii'] },
    description: 'Present on successful ASCII properties file or ZIP exports. Available to cross-origin browser clients.' },
};
const propertiesEncodingParam = { name: 'encoding', in: 'query', required: false,
  description: 'Java properties only. Use ascii for Java Unicode escapes instead of literal UTF-8. Single value only.',
  schema: { type: 'string', enum: ['utf8', 'ascii'], default: 'utf8' } };
const branchParam = { name: 'branch', in: 'query', required: false, description: 'Single branch name; empty or absent uses main.', schema: { type: 'string' } };
const otaPluralParam = { name: 'includePluralForms', in: 'query', required: false, description: 'Include published plural forms for this locale. Older publications without captured plural forms return null. Defaults to false.', schema: { type: 'boolean', default: false } };
const XML_ENTITIES = ' Numeric character references (&#65; / &#x41;) are decoded when they name a legal XML 1.0 character within the supported lexical subset, and are decoded in a single pass. XLIFF and RESX reject entries with unresolvable references; Android XML keeps unresolvable references as literal text.';

const otaProjectParam = { name: 'projectId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };
const otaVersionSchema = { type: 'integer', format: 'int32', minimum: 1, maximum: 2147483647 };
const otaPublicationSchema = {
  type: 'object', required: ['id', 'version', 'branch', 'createdAt', 'locales', 'translations'],
  properties: {
    id: { type: 'string', format: 'uuid' }, version: otaVersionSchema, branch: { type: 'string' },
    createdAt: { type: 'string', format: 'date-time' }, locales: { type: 'array', items: { type: 'string' } },
    translations: { type: 'integer', minimum: 0, description: 'Count across the locales stored in this release, not bundle contents.' },
  },
};
const otaSharedPullParams = [
  branchParam, otaPluralParam,
  { name: 'publicationId', in: 'query', required: false, schema: { type: 'string' }, description: 'Pin the exact publication ID from a release listing or a pull response. An empty or mismatched pin does not select a bundle.' },
  { name: 'If-None-Match', in: 'header', required: false, schema: { type: 'string' }, description: 'Revalidate using a previously returned ETag. Access and any publication pin are checked before a 304.' },
];
const otaResponseHeaders = {
  ETag: { schema: { type: 'string' }, description: 'Weak validator for this project, branch, version, locale and representation.' },
  'X-OpenLocale-Bundle-SHA256': { schema: { type: 'string', pattern: '^[0-9a-f]{64}$' }, description: 'SHA-256 of the exact JSON bytes served for this representation. Not an authenticity signature.' },
  'X-OpenLocale-Publication-Id': { schema: { type: 'string', format: 'uuid' }, description: 'ID of the selected publication, present on 200 and 304.' },
  'Cache-Control': { schema: { type: 'string', enum: ['private, no-cache'] }, description: 'Private cache only, with server revalidation before reuse.' },
};
const otaPullResponses = {
  '200': { description: 'Immutable bundle for the selected publication and locale', headers: otaResponseHeaders, content: { 'application/json': { schema: {
    type: 'object', required: ['project', 'branch', 'locale', 'version', 'publishedAt', 'translations'],
    properties: {
      project: { type: 'string', description: 'Project slug' }, branch: { type: 'string' }, locale: { type: 'string' },
      version: otaVersionSchema, publishedAt: { type: 'string', format: 'date-time' },
      translations: { type: 'object', additionalProperties: { type: 'string' } },
      pluralForms: { type: 'object', nullable: true, additionalProperties: { type: 'object', additionalProperties: { type: 'string' } }, description: 'Only included on request. Null means the release did not store plural forms; an empty map means none exist for this locale.' },
    },
  } } } },
  '304': { description: 'Not modified; no response body. Validators describe the selected representation.', headers: otaResponseHeaders },
  '400': { description: 'Invalid project ID, version or query shape' },
  '401': { description: 'Missing or invalid credentials' },
  '403': { description: 'Authenticated but not permitted' },
  '404': { description: 'Project, branch, locale or pinned publication unavailable' },
};

const mtProviderConfig = {
  type: 'object',
  description: 'These settings apply to the offline glossary provider. Both are optional.',
  properties: {
    glossary: {
      type: 'object',
      description: 'Target locale to source/translation map. Source matches use canonical Unicode, case and outer whitespace normalization. Configured translations are kept verbatim and must not be blank.',
      additionalProperties: {
        type: 'object',
        additionalProperties: { type: 'string', minLength: 1, pattern: '\\S' },
      },
    },
    skipUnmatched: {
      type: 'boolean', default: false,
      description: 'When true, leave unmatched targets unchanged. When false or omitted, copy the source on a miss.',
    },
  },
};
const mtCount = { type: 'integer', minimum: 0 };
const mtScore = { type: 'integer', minimum: 0, maximum: 100, nullable: true };
const mtProjectParam = { name: 'projectId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };
const mtProviderParam = { name: 'providerId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };
const mtInvalidProviderConfig = { description: 'Invalid provider settings, such as a blank glossary translation or a non-boolean skipUnmatched value.' };

export const OPENAPI = {
  openapi: '3.0.3',
  info: {
    title: 'Open-locale API',
    version: '1.0.0',
    description:
      'REST API v1. Authenticate with a session JWT (`Authorization: Bearer ...`) ' +
      'or a scoped API token (`X-Api-Key: ol_...`). API tokens carry read and/or write ' +
      'scopes; read-only tokens are limited to GET/HEAD. Token management endpoints ' +
      'require a session JWT.',
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      apiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-Api-Key' },
    },
  },
  paths: {
    '/api/openapi.json': { get: pub('This OpenAPI document', 'meta') },
    '/api/live': { get: {
      ...pub('Liveness probe: HTTP serving only', 'meta'),
      description: 'Unauthenticated and no-store. Does not query the database or indicate readiness.',
      responses: { '200': { description: 'API process is serving HTTP', content: { 'application/json': { example: { status: 'ok' } } } } },
    } },
    '/api/health': { get: {
      ...pub('Readiness probe: HTTP serving plus a live database round-trip', 'meta'),
      description: 'Unauthenticated and no-store. Does not expose database error details.',
      responses: {
        '200': { description: 'Database check passed', content: { 'application/json': { example: { status: 'ok', db: 'up' } } } },
        '503': { description: 'Database check failed', content: { 'application/json': { example: { status: 'unavailable', db: 'down' } } } },
      },
    } },
    '/api/auth/signup': { post: pub('Create an account', 'auth', true) },
    '/api/auth/login': { post: pub('Log in and receive a session JWT', 'auth', true) },
    '/api/auth/2fa/setup': { post: p('Generate a pending TOTP secret (session only; not enabled until verified)', 'auth') },
    '/api/auth/oidc/info': { get: pub('Whether OIDC sign-in is configured (no provider secrets)', 'auth') },
    '/api/auth/oidc/start': { get: pub('Begin SSO login (authorization-code + PKCE); returns the issuer authorization URL', 'auth', true) },
    '/api/auth/oidc/start-link': { post: p('Begin SSO identity linking for the signed-in account (session only, fresh password required)', 'auth', true) },
    '/api/auth/oidc/callback': { post: pub('Exchange authorization code + state; may return requiresTwoFactor', 'auth', true) },
    '/api/auth/oidc/complete': { post: pub('Finish an SSO login with the account TOTP code', 'auth', true) },
    '/api/auth/saml/login': { get: pub('Begin SAML SSO login; returns the IdP redirect URL (configured IdP only)', 'auth', true) },
    '/api/auth/saml/start-link': { post: p('Begin SAML identity linking for the signed-in account (session only, fresh password required)', 'auth', true) },
    '/api/auth/saml/metadata': { get: pub('SAML SP metadata XML (entity ID, ACS, signing certificate when configured)', 'auth') },
    '/api/auth/saml/browser/start-link': { post: p('Start verifier-protected browser SAML identity linking (session only, fresh password required)', 'auth', true) },
    '/api/auth/saml/browser/start': { post: pub('Start browser SAML with verifier challenge', 'auth', true) },
    '/api/auth/saml/browser/redeem': { post: pub('Consume one-use browser SAML handoff with verifier', 'auth', true) },
    '/api/auth/saml/sp-info': { get: pub('SAML configuration status for display (public values only, no secrets)', 'auth') },
    '/api/auth/saml/acs': { post: pub('SAML assertion consumer (POST binding); may return requiresTwoFactor', 'auth', true) },
    '/api/auth/saml/complete': { post: pub('Finish a SAML SSO login with the account TOTP code', 'auth', true) },
    '/api/auth/2fa/enable': { post: p('Verify a TOTP code and enable 2FA; returns one-use recovery codes once (session only)', 'auth') },
    '/api/auth/2fa/disable': { post: p('Disable 2FA with a valid TOTP or recovery code (session only)', 'auth') },
    '/api/auth/2fa/status': { get: p('Two-factor status and remaining recovery codes (session only)', 'auth') },
    '/api/auth/identities/{id}': { delete: p('Unlink own identity with fresh local password; revoke all sessions and require sign-in', 'auth', true) },
    '/api/auth/identities': { get: p('List only the signed-in account identities (session and current second factor required)', 'auth') },
    '/api/auth/tokens': {
      post: p('Create a scoped API token (session only; raw token returned once)', 'auth', true),
      get: p('List API token metadata (session only; never includes raw tokens)', 'auth'),
    },
    '/api/auth/tokens/{id}': { delete: p('Revoke an API token (session only)', 'auth') },
    '/api/projects': {
      get: p('List projects for the current user', 'projects'),
      post: p('Create a project', 'projects', true),
    },
    '/api/projects/{id}': {
      get: p('Get a project', 'projects'),
      patch: p('Update a project', 'projects', true),
      delete: p('Delete a project', 'projects'),
    },
    '/api/projects/{id}/members': {
      get: p('List project members with roles and locale access', 'projects'),
      post: p('Add a member by email with role and locale restriction (admin)', 'projects', true),
    },
    '/api/projects/{id}/members/{userId}': {
      patch: p('Change a member role or locale access (admin; owner immutable)', 'projects', true),
      delete: p('Remove a member (admin; owner cannot be removed)', 'projects'),
    },
    '/api/projects/{id}/groups': {
      get: p('List team groups with their members', 'projects'),
      post: p('Create a group granting a role and locale access (admin; cannot grant at or above own role)', 'projects', true),
    },
    '/api/projects/{id}/groups/{groupId}': {
      patch: p('Update a group name, role or locale access (admin above the group role; applies immediately)', 'projects', true),
      delete: p('Delete a group (admin above the group role)', 'projects'),
    },
    '/api/projects/{id}/groups/{groupId}/members/{userId}': {
      put: p('Add a team member to a group (admin above the group role)', 'projects', true),
      delete: p('Remove a user from a group; access loss applies immediately (admin above the group role)', 'projects'),
    },
    '/api/projects/{id}/locales': { post: p('Add a target locale', 'projects', true) },
    '/api/projects/{id}/locales/{code}': { delete: p('Remove a target locale', 'projects') },
    '/api/projects/{projectId}/branches': {
      get: p('List branches with key counts (session only)', 'branches'),
      post: p('Create an empty branch (admin, session only; branches do not copy another branch)', 'branches', true),
    },
    '/api/projects/{projectId}/branches/{branchId}': {
      delete: p('Delete a branch and its keys (admin; main cannot be deleted)', 'branches'),
    },
    '/api/projects/{projectId}/branches/{branchId}/merge/preview': {
      post: p('Preview a merge: diff counts including overwrites, plus previewAt for the optimistic guard (admin)', 'branches', true),
    },
    '/api/projects/{projectId}/branches/{branchId}/merge': {
      post: p('Merge a branch into another: pre-merge snapshot, copy keys and translations with history attribution, target-only keys kept, post-preview edits skipped (admin)', 'branches', true),
    },
    '/api/projects/{projectId}/automations': {
      get: p('List automation rules (explicit trigger/action whitelist, internal effects only)', 'automations'),
      post: p('Create an automation rule (admin). Triggers: key.created, translation.value (base locale, main branch). Actions: pretranslate, task.create, notify (project webhooks)', 'automations', true),
    },
    '/api/projects/{projectId}/automations/{ruleId}': {
      patch: p('Update a rule (admin): rename, enable/disable, config', 'automations', true),
      delete: p('Delete a rule (admin)', 'automations', true),
    },
    '/api/projects/{projectId}/mt/providers': {
      get: { ...p('List machine-translation providers for the project', 'mt'), parameters: [mtProjectParam] },
      post: {
        ...p('Create an offline MT provider (admin)', 'mt', true),
        parameters: [mtProjectParam],
        responses: { ...p('', 'mt').responses, '400': mtInvalidProviderConfig },
        description: 'Use pseudo for generated localization test data or glossary for configured whole-string lookups. Neither driver calls an external service.',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: {
            type: 'object',
            required: ['name', 'type'],
            properties: {
              name: { type: 'string', maxLength: 120 },
              type: { type: 'string', enum: ['pseudo', 'glossary'] },
              config: mtProviderConfig,
              enabled: { type: 'boolean', default: true },
            },
          } } },
        },
      },
    },
    '/api/projects/{projectId}/mt/providers/{providerId}': {
      patch: {
        ...p('Update an MT provider (admin): rename, enable/disable, config', 'mt', true),
        parameters: [mtProjectParam, mtProviderParam],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object',
          description: 'Omit unchanged fields. If supplied, config replaces the saved config; it is not merged.',
          properties: {
            name: { type: 'string', maxLength: 120 },
            config: mtProviderConfig,
            enabled: { type: 'boolean' },
          },
        } } } },
        responses: { ...p('', 'mt').responses, '400': mtInvalidProviderConfig, '404': { description: 'Provider not found in this project' } },
      },
      delete: { ...p('Delete an MT provider (admin)', 'mt'), parameters: [mtProjectParam, mtProviderParam] },
    },
    '/api/projects/{projectId}/mt/pretranslate': {
      post: {
        ...p('Fill empty target cells with the selected offline provider (branch-scoped, max 200 keys, writes are UNVERIFIED)', 'mt', true),
        parameters: [mtProjectParam],
        description: 'Pseudo produces localization test data. Glossary uses the configured whole-string match for the target locale. On a miss it copies the source by default, or leaves the target unchanged when skipUnmatched is true. Plural keys and non-empty target cells are skipped. Scores measure structural preservation, not linguistic quality.',
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['providerId', 'locale'],
          properties: {
            providerId: { type: 'string', format: 'uuid' },
            locale: { type: 'string', description: 'Target locale in this project; must differ from the source locale.' },
            sourceLocale: { type: 'string', description: 'Defaults to the project base locale.' },
            branch: { type: 'string', default: 'main' },
            keyIds: {
              type: 'array', maxItems: 200, items: { type: 'string', format: 'uuid' },
              description: 'Narrow to these IDs on the chosen branch. An empty list selects no keys. Omit to consider the whole branch, still subject to the batch limit.',
            },
          },
        } } } },
        responses: {
          '201': { description: 'Completed run receipt', content: { 'application/json': { schema: {
            type: 'object',
            required: ['translated', 'skippedExisting', 'skippedNoSource', 'skippedPlural', 'totalKeys', 'scored', 'scoreAvg', 'scoreMin', 'scoreMax'],
            properties: {
              translated: mtCount, skippedExisting: mtCount, skippedNoSource: mtCount, skippedPlural: mtCount, totalKeys: mtCount,
              scored: mtCount, scoreAvg: mtScore, scoreMin: mtScore, scoreMax: mtScore,
              glossaryMissPolicy: { type: 'string', enum: ['copy', 'skip'], description: 'Present only for an offline glossary run.' },
              skippedGlossaryMisses: { ...mtCount, description: 'Present only for an offline glossary run. Counts eligible misses left unchanged; zero under the copy policy.' },
            },
          } } } },
          '400': { description: 'Invalid provider settings, selection, or batch size' },
          '401': { description: 'Missing or invalid credentials' },
          '403': { description: 'Authenticated but not permitted (scope, role, or target locale)' },
          '404': { description: 'Project or provider not found' },
        },
      },
    },
    '/api/projects/{projectId}/ota': {
      get: {
        ...p('List OTA publications (version, branch, locales, counts)', 'ota'), parameters: [otaProjectParam],
        description: 'Lists retained publication metadata across all branches of the project; does not retrieve translation bundles.',
        responses: { ...p('', 'ota').responses, '200': { description: 'Retained publications', content: { 'application/json': { schema: { type: 'array', items: otaPublicationSchema } } } } },
      },
    },
    '/api/projects/{projectId}/ota/publish': {
      post: {
        ...p('Publish an immutable OTA bundle for a branch (admin, session only)', 'ota', true), parameters: [otaProjectParam],
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', properties: { branch: { type: 'string', maxLength: 40, default: 'main' } },
        } } } },
        responses: { ...p('', 'ota').responses, '201': { description: 'New publication metadata', content: { 'application/json': { schema: otaPublicationSchema } } } },
      },
    },
    '/api/projects/{projectId}/ota/latest': {
      get: {
        ...p('Pull the latest OTA bundle for a locale/branch (ETag, 304 on If-None-Match; authenticated, never public)', 'ota'),
        parameters: [otaProjectParam, { name: 'locale', in: 'query', required: true, schema: { type: 'string' } }, ...otaSharedPullParams],
        responses: otaPullResponses,
      },
    },
    '/api/projects/{projectId}/ota/{version}/{locale}': {
      get: {
        ...p('Pull a specific OTA bundle version for a locale (immutable)', 'ota'),
        parameters: [otaProjectParam, { name: 'version', in: 'path', required: true, schema: otaVersionSchema },
          { name: 'locale', in: 'path', required: true, schema: { type: 'string' } }, ...otaSharedPullParams],
        responses: otaPullResponses,
      },
    },
    '/api/projects/{projectId}/reports/progress': {
      get: p('Translation progress per locale for a branch: translated/untranslated counts, percent, and per-status breakdown (read scope)', 'reports'),
    },
    '/api/projects/{projectId}/keys': {
      get: p('List keys (supports key-name search, tag, status and branch filters; optional valueSearch up to 200 characters requires a current project locale and matches literal case-insensitive saved base values only, not plural forms or editor drafts; optional valueMatch contains or exact selects substring or whole-value matching and requires valueSearch)', 'keys'),
      post: p('Create a key', 'keys', true),
    },
    '/api/projects/{projectId}/keys/names': {
      get: {
        ...p('List only current key names on one project branch. No translations or key metadata are returned.', 'keys'),
        parameters: [otaProjectParam, { name: 'branch', in: 'query', schema: { type: 'string', default: 'main', maxLength: 40 } }],
        responses: {
          '200': { description: 'Current key names, sorted by name', content: { 'application/json': { schema: { type: 'array', items: { type: 'string' } } } } },
          '400': { description: 'Invalid branch selector' },
          '404': { description: 'Project is not accessible, or the branch does not exist' },
        },
      },
    },
    '/api/projects/{projectId}/keys/{keyId}': {
      patch: p('Update a key', 'keys', true),
      delete: p('Delete a key', 'keys'),
    },
    '/api/projects/{projectId}/keys/{keyId}/tags': { patch: p('Replace key tags', 'keys', true) },
    '/api/projects/{projectId}/keys/{keyId}/comments': {
      get: p('List key comments', 'keys'),
      post: p('Add a key comment', 'keys', true),
    },
    '/api/projects/{projectId}/keys/{keyId}/comments/{commentId}': {
      delete: p('Delete a comment', 'keys'),
    },
    '/api/projects/{projectId}/keys/{keyId}/screenshots': {
      get: p('List key screenshots', 'keys'),
      post: p('Attach a screenshot', 'keys', true),
    },
    '/api/projects/{projectId}/keys/{keyId}/screenshots/{screenshotId}': {
      get: p('Get a screenshot', 'keys'),
      delete: p('Detach a screenshot', 'keys'),
    },
    '/api/projects/{projectId}/keys/{keyId}/translations': {
      put: p('Upsert a translation for a key and locale (value; for plural keys an optional pluralForms object validated against the locale CLDR categories)', 'translations', true),
    },
    '/api/projects/{projectId}/review/bulk-status': {
      post: p('Bulk-set one status for translations in a locale (review queue; requires locale write access)', 'translations', true),
    },
    '/api/projects/{projectId}/keys/{keyId}/translations/{locale}/status': {
      patch: p('Set the translation status for a locale (base statuses + project custom statuses)', 'translations', true),
    },
    '/api/projects/{projectId}/keys/{keyId}/translations/{locale}/history': {
      get: p('Translation history for a key and locale', 'translations'),
    },
    '/api/projects/{projectId}/export/{locale}': { get: localeExport('Export a locale as nested JSON, where a plural key with stored forms is an object of its CLDR categories (json_string shape) and every other key is its value; if a stored key is a dot-prefix of another or nesting would exceed100 levels, returns the complete flat map to avoid data loss (flat=true or format=flat always returns flat with one value per key)') },
    '/api/projects/{projectId}/export/{locale}/csv': { get: {
      ...localeExport('Export a locale as CSV'), parameters: [branchParam, csvModeParam],
      responses: { ...localeExport('').responses, '2XX': { description: 'CSV export', headers: rawCsvReceipt,
        content: { 'text/csv': { schema: { type: 'string' } } } } },
    } },
    '/api/projects/{projectId}/export/{locale}/android': { get: localeExport('Export a locale as Android strings.xml (plural keys with stored forms as <plurals> CLDR-quantity items; plural keys without forms as plain <string>)', true, { description: invalidXmlExport.description + ' Invalid Android resource names are rejected with code ANDROID_XML_EXPORT_KEY_NAME. Plain strings with multiple substitutions that fail the default positional check are rejected with code ANDROID_XML_EXPORT_POSITIONAL.' }) },
    '/api/projects/{projectId}/export/{locale}/stringsdict': { get: localeExport('Export plural keys with stored forms as an iOS .stringsdict (one-level NSStringPluralRuleType entries; plural keys without forms are omitted)', true) },
    '/api/projects/{projectId}/export/{locale}/xcstrings': { get: localeExport('Export a locale as an Apple .xcstrings catalog (version 1.0 with sourceLanguage from the project base locale; one stringUnit per entry, or variations.plural with the CLDR categories the key has stored forms for; a plural key without forms exports as a plain stringUnit)') },
    '/api/projects/{projectId}/export/{locale}/ios': { get: localeExport('Export a locale as iOS .strings; a plural key with stored forms carries them as one JSON object value (json_string shape)') },
    '/api/projects/{projectId}/export/{locale}/po': { get: localeExport('Export a locale as PO (gettext); plural keys with stored forms emit msgid_plural entries when the locale has a verified Plural-Forms table entry, otherwise a plain entry from value (lossy)') },
    '/api/projects/{projectId}/export/{locale}/xliff': { get: {
      ...localeExport('Export a locale as XLIFF 1.2 by default (xml:space=preserve) or XLIFF 2.0 with version=2.0 (original data for supported inline codes stays in its unit); a plural key with stored forms carries them as one JSON object value in the target (json_string shape)', true),
      parameters: [branchParam, { name: 'includeUntranslated', in: 'query', required: false,
        description: 'Include keys with saved base-locale text and no target row, as source-only units. Saved empty targets remain explicit. Defaults to false.',
        schema: { type: 'boolean', default: false } }, { name: 'version', in: 'query', required: false,
        description: 'Selects the XLIFF 2.0 subset. Empty 2.0 exports contain an empty group and no units. Omit for the default XLIFF 1.2 dialect.',
        schema: { type: 'string', enum: ['2.0'] } }],
      responses: { ...localeExport('', true).responses,
        '2XX': { description: 'XLIFF export', headers: {
          'X-OpenLocale-XLIFF-Include-Untranslated': {
            schema: { type: 'string', enum: ['true'] }, description: 'Confirms the source-only option. Only present for includeUntranslated=true.',
          },
          'X-OpenLocale-XLIFF-Version': {
            schema: { type: 'string', enum: ['2.0'] }, description: 'Confirms the explicit XLIFF 2.0 selection. Not present for the default 1.2 export.',
          },
        }, content: { 'application/x-xliff+xml': { schema: { type: 'string' } } } },
        '400': { description: 'branch must be a single string, includeUntranslated a single true or false, and version 2.0 or omitted' },
        '422': { description: invalidXmlExport.description + ' XLIFF 2.0 also rejects selected keys that are not XML name tokens, with code XLIFF_20_EXPORT_KEY_NAME. Keys are never changed.' } },
    } },
    '/api/projects/{projectId}/export/{locale}/resx': { get: localeExport('Export a locale as RESX (.NET XML resources); a plural key with stored forms carries them as one JSON object value (json_string shape)', true) },
    '/api/projects/{projectId}/export/{locale}/pot': { get: localeExport('Export a locale as a POT (gettext template) with empty msgstr values') },
    '/api/projects/{projectId}/export/{locale}/reactnative': { get: localeExport('Export a locale as a React Native i18n module (export default with the nested key tree, plural keys as CLDR category objects)') },
    '/api/projects/{projectId}/export/{locale}/stf': { get: localeExport('Export a locale as a bilingual Salesforce Translation file (TRANSLATED section of KEY, LABEL, TRANSLATION, OUT OF DATE rows with the base-locale text as the label, an empty UNTRANSLATED section, and the Language code line set to the locale); a key holding a tab or line break rejects the export (code STF_EXPORT_KEY_NAME)') },
    '/api/projects/{projectId}/export/{locale}/srt': { get: localeExport('Export a locale as SubRip subtitles (one cue per key, keyed by its timecode line, renumbered in timecode order); a key that is not a SubRip timecode line rejects the export (code SRT_EXPORT_KEY_NAME). SubRip has no placeholders and no plurals') },
    '/api/projects/{projectId}/export/{locale}/js': { get: localeExport('Export a locale as a JavaScript module (export default with a flat object of quoted keys and double-quoted string values, sorted keys); a plural key with stored forms carries them as one JSON string value (json_string shape)') },
    '/api/projects/{projectId}/export/{locale}/ini': { get: localeExport('Export a locale as a PHP .ini language file (flat key = value lines, quoted values with the backslash, quote, newline, tab and carriage-return escapes, sorted keys); a plural key with stored forms carries them as one JSON object value (json_string shape)') },
    '/api/projects/{projectId}/export/{locale}/properties': { get: {
      ...localeExport('Export a locale as Java .properties; a plural key with stored forms carries them as one JSON object value (json_string shape)'),
      parameters: [branchParam, propertiesEncodingParam],
      responses: { ...localeExport('').responses, '2XX': { ...p('', 'import/export').responses['2XX'], headers: propertiesEncodingReceipt },
        '400': { description: 'Invalid branch or encoding query value' } },
    } },
    '/api/projects/{projectId}/export/{locale}/plist': { get: localeExport('Export a locale as an Apple XML property list (one dict of key/string pairs, sorted keys); a plural key with stored forms carries them as one JSON object value (json_string shape)') },
    '/api/projects/{projectId}/export/{locale}/php': { get: localeExport('Export a locale as a Laravel-style PHP array file (<?php return [ ... ];, single-quoted keys and values, sorted keys)') },
    '/api/projects/{projectId}/export/{locale}/qt': { get: localeExport('Export a locale as a Qt Linguist .ts document (single context named Open-locale; each message source is the key name, so a re-import maps back to the same key; a plural key is exported as a numerus message with one form per CLDR category the locale can reach, and as a plain message when a category has no form)') },
    '/api/projects/{projectId}/export/{locale}/xlsx': { get: { ...p('Export a locale as an Excel .xlsx workbook (one sheet, Key/Value columns; a plural key is one row per CLDR category the locale can reach, name[category], the same shape CSV uses)', 'import/export'), responses: { ...p('', 'import/export').responses, '2XX': { description: 'XLSX workbook', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } }, '404': { description: 'Project, branch or exact configured locale unavailable' }, '422': invalidXmlExport }, parameters: [branchParam] } },
    '/api/projects/{projectId}/export/{locale}/arb': { get: {
      ...localeExport('Export a locale as Flutter ARB (plural keys with stored forms emit one ICU plural message, variable name normalized to count)'),
      responses: { ...localeExport('').responses, '422': { description: 'A translation key starts with @, reserved for ARB metadata (code ARB_RESERVED_KEY). No file is returned and saved text is unchanged.' } },
    } },
    '/api/projects/{projectId}/export/{locale}/yaml': { get: localeExport('Export a locale as YAML (Rails-style subset; complete flat map for dot-prefix collisions, nonempty names with empty dot segments or names beyond 100 nested map levels; a plural key with stored forms carries them as one JSON object value, json_string shape)') },
    '/api/projects/{projectId}/export-bundle/{format}': { get: { ...p('Export all locales as one store-only zip (one entry per locale; same read boundary as single-locale exports). XLIFF entries declare xml:space=preserve. The xlsx entries are binary workbooks. Formats: ' + BUNDLE_FORMATS.join(', '), 'import/export'), responses: { ...p('', 'import/export').responses, '2XX': { description: 'Store-only ZIP', headers: { ...propertiesEncodingReceipt, ...rawCsvReceipt }, content: { 'application/zip': { schema: { type: 'string', format: 'binary' } } } }, '400': { description: 'Unsupported format, branch, mode or encoding query' }, '422': { description: 'A selected locale cannot be represented in the requested format: an XML 1.0 character is invalid, an ARB key uses a reserved @ prefix (code ARB_RESERVED_KEY), an Android resource name is invalid (code ANDROID_XML_EXPORT_KEY_NAME), or an Android plain string fails the positional check (code ANDROID_XML_EXPORT_POSITIONAL). No ZIP is returned.' } }, parameters: [bundleFormat, branchParam, propertiesEncodingParam, csvModeParam] } },
    '/api/projects/{projectId}/import-bundle/{format}': { post: { ...p('Import a bundle zip (application/zip body; STORE-ONLY subset - compressed/deflated archives are rejected, not decompressed): one entry per locale, per-locale partial results with skips and failures reported; entry text must be valid UTF-8, except iOS .strings entries also accept BOM-marked UTF-16 and .xlsx entries are binary workbooks (invalid bytes report locale400, never replacement-decoded); JSON entries require valid object roots (invalid syntax/root reports locale400). Formats: ' + BUNDLE_FORMATS.join(', '), 'import/export', true), parameters: [bundleFormat, branchParam] } },
    '/api/projects/{projectId}/import/{locale}': {
      post: {
        ...p('Import translations with per-key partial results (JSON, CSV, Excel .xlsx, Android XML, iOS strings/.stringsdict, PO/POT, XLIFF, .properties, Qt .ts, PHP array, Apple plist, ARB, YAML, Apple .xcstrings, PHP .ini, JavaScript, SubRip, Salesforce Translation, React Native or RESX). A React Native catalog is one exported object whose values are strings or nested objects of strings; nested keys flatten with dots like the JSON format, a plural key imports from an object of CLDR categories, and arrays, numbers, booleans, null, template literals, concatenation, spread, an unquoted dotted key, a duplicate name, an unknown escape and more than 100 nesting levels reject the file. A Salesforce Translation file is the bilingual shape: comment lines starting with #, optional Language and Type metadata, a TRANSLATED section of KEY, LABEL, TRANSLATION, OUT OF DATE rows and an UNTRANSLATED section of KEY, LABEL rows separated by tabs, with tab, newline and carriage return inside a value written as a backslash escape. A data row before a section marker, a row with too few columns, an empty key, a duplicate key and a Language code that does not match the import locale reject the file; a translated row with an empty translation counts as untranslated. A SubRip catalog is cue blocks of index line, timecode line and text: the timecode line is the key and the text is the value, inline markup and bracketed notes stay as written, and a zero or non-numeric index, a malformed timecode, empty text and a duplicate timecode reject the file. A JavaScript catalog is a flat object exported as module.exports = { ... } or export default { ... }: keys are bare identifiers or quoted strings, values are single- or double-quoted strings, comments outside strings are ignored, and nested objects, template literals, concatenation, spread, unknown escapes and duplicate keys reject the file. A PHP .ini catalog is flat key = value lines: a value is a double-quoted string with the backslash, quote, newline, tab and carriage-return escapes, or bare text with no quote or semicolon, comments start with a semicolon, and sections, array keys, unknown escapes and duplicate keys reject the file. An Apple .xcstrings catalog imports one version 1.0 catalog with sourceLanguage and a strings map: an entry may carry only comment, extractionState, shouldTranslate and localizations, each localization either one stringUnit (state is read as metadata and never sets review status) or variations.plural with CLDR categories, a shouldTranslate false entry and a string the catalog has no localization for are counted as skipped, and other catalog versions, duplicate object names, substitutions, device variations and non-CLDR categories reject the file. An .xlsx workbook travels base64-encoded in the xlsx field and is read from its first worksheet: column A is the key, column B the value, shared and inline strings both accepted. CSV and XLSX carry a plural key as one row per CLDR category the locale can reach (name[one], name[other]); a key that is both a plain row and a plural group rejects, and so does a plural group with no other row. A JSON entry whose value is an object of CLDR categories including other imports as one plural key with those forms (the json_string plural shape the reference product uses), and so does such a value in .properties, RESX, plist, iOS .strings, XLIFF or YAML; any other object still imports as nested keys. Qt .ts accepts one source/translation pair per message and uses the source as the key; a message marked numerus imports when it carries one <numerusform> per CLDR category of the target locale, and obsolete or vanished messages, duplicate sources, a form count that does not match the locale, and unknown elements reject the whole file. CDATA is recognized as XML text in direct RESX string values and plain resource comments (comments are not stored), XLIFF 1.2 source and target fields, and Android strings and plural items. For XLIFF, RESX and Android XML:' + XML_ENTITIES + ' RESX accepts allowlisted System.String declarations, including supported versioned mscorlib and System.Private.CoreLib spellings, without loading assemblies; a resource with any other type or a MIME declaration is skipped as nonTranslatableSkipped rather than failing the file. A string resource permits only one value and an optional plain comment, with XML whitespace between them. Root <metadata> sections and <assembly> aliases are ignored as file annotation. Direct metadata value and comment elements and direct resource header values may contain CDATA without adding translation rows. The standard Microsoft msdata schema annotation namespace can be declared on the root; the schema is not processed. The root may declare an empty default namespace; nonempty default namespaces are unsupported. XLIFF files must share a target locale with unique unit IDs across the document. XLIFF 1.2 keeps empty <x/>/<ph/> placeholders, isolated <it/> tags, balanced <g> and <mrk mtype> wrappers, and <bpt>/<ept>/<ph> code elements whose escaped code is stored as an equiv attribute and written back as the element, where bpt and ept may also carry the optional rid that links the two halves; <bx>/<ex> replacement codes are kept as written; all four pair by rid when both halves carry one and by id when neither does, must nest inside one source or target, and accept ctype on bx and bpt only; every supported inline element may also carry the annotations its own 1.2 schema allows (ctype, xid, clone, crc, rid, equiv-text) in any order, kept exactly as written and rejected when the element does not allow one or repeats one; 2.0 keeps <pc>, <sc>/<ec> and <ph>, including supported references to plain-text items in the unit-local originalData block, <cp hex> for a character XML cannot carry (one UTF-16 code unit that is not a legal XML character; a legal character must be written as text), the <sm>/<em> annotation markers, whose ids share the inline id space and whose end marker must close a start marker in the same value, and the <mrk> spanning annotation, which nests with <pc> and carries the same type and translate limits. Those items may use CDATA, xml:space=preserve and the explicit dir=auto default. Child markup and forced directions are not supported. XLIFF 2.0 accepts xml:space at the root, file, unit, source and target; it validates the mode without trimming text. Explicit source and target xml:lang values must match their declared languages (or the import locale for a target when trgLang is omitted). Other inline markup rejects. Plain groups in the body may set inherited translate values and carry datatype, restype, resname and xml:space metadata. Plain notes in units or before group children, including CDATA notes, are accepted as metadata and not stored. A target phase-name is accepted as metadata without resolving the phase or setting review status. Target equiv-trans accepts yes or no as metadata and does not set review status or change the target text. Target resname is accepted as metadata, not as a replacement for the unit id. XLIFF units with an effective translate=no and Android strings or plurals marked translatable=false are counted as nonTranslatableSkipped, separately from translatable XLIFF units with no target. XLIFF 2.0 accepts plain nested groups with id, optional name, xml:space and translate. Unit names and valid segment ids are accepted as import annotations without renaming or splitting keys. Leading plain-text notes at file, group and unit scope are validated and ignored, not stored or exported. In 2.0 inline IDs must be unique within one source or target and different from the segment ID, and an ec marker must close a prior sc marker exactly once in the same source or target; nested and overlapping pairs keep their original order. Inline IDs and unit-local original-data IDs can use valid XML name tokens, not only numeric inline IDs. Supported plain inline codes accept either XML quote style and XML attribute whitespace; export uses a canonical spelling. Each 2.0 catalog needs a file section, and each file must have a unique XML name-token ID. The 2.0 single-segment subset validates the standard segment state and accepts a qualified custom subState only with an explicit state. Neither annotation sets review status or appears on export. Target order may only be omitted or specify position 1. File, group, unit and segment canResegment accept yes or no as import-only metadata. Import does not split or merge text. Qualified group and unit types are validated import annotations and are not stored or exported. File, group and unit srcDir and trgDir may be omitted or set to auto. Paired and split inline codes may use dir=auto, but ph does not accept dir. Explicit direction overrides cannot be imported. Inline canCopy, canDelete and canReorder are accepted only if omitted or explicitly set to their default yes. Split-code markers can explicitly set their defaults canOverlap=yes and isolated=no; other explicit overlap or isolation settings are not supported. A group or unit inherits the parent translate value unless it sets its own mode; the file defaults to yes. Groups organize the import but do not rename keys or appear on export. Android protected strings can use formatted=false; writable strings with formatted=false are rejected because the mode is not stored. Android XML resource and theme references in translatable text reject rather than becoming literal strings. Android tools:ignore annotations with the declared tools namespace do not affect import behavior or output. iOS .strings accepts single- or double-quoted text and simple unquoted Apple tokens in semicolon-terminated string entries. POT requires empty translation values outside the metadata header; use PO to import translations. YAML accepts one map with optional standalone document markers and literal (|) and folded (>) block strings with chomping, not multiple documents. A single %YAML 1.2 declaration is accepted only before a standalone opening marker without changing scalar typing. Spaces or tabs may align the colon after a quoted key. dryRun=true previews without writes, snapshots or import runs. Both preview and single-file write responses return the resolved branch name and locale', 'import/export', true),
        parameters: [
          { name: 'dryRun', in: 'query', required: false,
            description: 'Single scalar only; repeated values reject400. true previews; false, empty or absent imports. Other values reject400 after write permission checks.',
            schema: { type: 'string', enum: ['true', 'false', ''] } },
          { name: 'branch', in: 'query', required: false,
            description: 'Single branch name; repeated values reject400. Empty or absent uses main. Unknown branch rejects404.',
            schema: { type: 'string' } },
        ],
        responses: { ...p('', 'import/export').responses,
          '400': { description: 'Invalid body (provide only one non-null format field; parsed names, values and plural forms must not contain NUL; flattened key names, CSV row keys decoded iOS .strings/.stringsdict keys and Android resource names must be unique; JSON object nesting depth at most100), repeated scalar query or unsupported dryRun value; no import dispatched for invalid query selectors or ambiguous formats. A populated POT returns code POT_TRANSLATIONS_NOT_ALLOWED before writes. An invalid YAML declaration returns YAML_DIRECTIVE_REJECTED before writes. Other YAML catalog violations return YAML_CATALOG_REJECTED before writes. Malformed iOS .strings files and duplicate decoded .strings keys return IOS_STRINGS_CATALOG_REJECTED before writes. Unsupported XLIFF xml:space values on document, file, body, group, unit, source or target return XLIFF_WHITESPACE_MODE_REJECTED before writes. Unsupported XLIFF target equiv-trans values return XLIFF_EQUIVALENCE_MODE_REJECTED before writes. RESX ignores metadata and assembly only as direct root records; nested records reject the catalog before writes. Unsupported RESX xml:space values on root, data or value return RESX_WHITESPACE_MODE_REJECTED before writes.' },
          '404': { description: 'Project or branch unavailable' },
        },
      },
    },
    '/api/projects/{projectId}/imports': { get: p('List import runs', 'import/export') },
    '/api/projects/{projectId}/tm/suggest': {
      get: {
        ...p('Translation memory suggestions', 'translations'),
        description: 'Looks up saved pairs from the project base locale to the selected target locale, across branches. An exact stored source is returned first. The fuzzy comparison is limited to the latest 500 candidates; its similarity score does not assess translation quality.',
        parameters: [
          { name: 'projectId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'locale', in: 'query', required: true, schema: { type: 'string' }, description: 'One configured target locale other than the project base locale.' },
          { name: 'source', in: 'query', required: false, schema: { type: 'string' }, description: 'Exact local source text. An empty, blank or omitted source returns no suggestions.' },
        ],
        responses: {
          ...p('', 'translations').responses,
          '200': { description: 'Up to five saved pairs ordered by relevance', content: { 'application/json': { schema: {
            type: 'object', required: ['suggestions'], properties: {
              suggestions: { type: 'array', maxItems: 5, items: {
                type: 'object', required: ['sourceText', 'targetText', 'score'],
                properties: {
                  sourceText: { type: 'string', description: 'Original stored source, not normalized.' },
                  targetText: { type: 'string', description: 'Original stored translation.' },
                  score: { type: 'number', minimum: 0, maximum: 1, description: 'Source similarity; a fuzzy pair can also score 1.' },
                },
              } },
            },
          } } } },
          '400': { description: 'Malformed project ID, repeated query input, or unavailable target locale' },
        },
      },
    },
    '/api/projects/{projectId}/tm/{locale}/tmx': { get: xmlExport('Export the translation memory for a locale as TMX 1.4 (export-only)', 'translations') },
    '/api/projects/{projectId}/glossary': {
      get: p('List glossary terms', 'glossary'),
      post: p('Create a glossary term', 'glossary', true),
    },
    '/api/projects/{projectId}/glossary/{termId}': {
      patch: p('Update a glossary term', 'glossary', true),
      delete: p('Delete a glossary term', 'glossary'),
    },
    '/api/projects/{projectId}/tasks': {
      get: p('List tasks', 'tasks'),
      post: p('Create a task', 'tasks', true),
    },
    '/api/projects/{projectId}/tasks/{taskId}': {
      patch: p('Update a task', 'tasks', true),
      delete: p('Delete a task', 'tasks'),
    },
    '/api/projects/{projectId}/webhooks': {
      get: p('List webhooks', 'webhooks'),
      post: p('Create a webhook (signed HMAC delivery, pinned egress)', 'webhooks', true),
    },
    '/api/projects/{projectId}/webhooks/{hookId}/deliveries': {
      get: p('Recent delivery journal for this webhook (newest first, bounded retention)', 'webhooks'),
    },
    '/api/projects/{projectId}/webhooks/{hookId}': {
      patch: p('Update a webhook', 'webhooks', true),
      delete: p('Delete a webhook', 'webhooks'),
    },
    '/api/projects/{projectId}/snapshots': {
      get: p('List snapshots (manual and automatic pre-import)', 'snapshots'),
      post: p('Capture a snapshot of all keys and translations', 'snapshots', true),
    },
    '/api/projects/{projectId}/snapshots/{snapshotId}/restore': {
      post: p('Restore the project to a snapshot (atomic point-in-time recovery; fields added after a snapshot was taken - e.g. pluralForms in older snapshots - are left untouched, so a restore is not an exact historical reconstruction)', 'snapshots'),
    },
    '/api/projects/{projectId}/activity': { get: p('Project activity feed', 'projects') },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}/deletion-audits/{auditId}/recover-local': {
      post:{...p('Explicitly recover one archived flat locale value locally (session direct-admin only)','sync',true),security:[{bearerAuth:[]}],description:'No-store. Requires confirmation=recover-local-value plus reviewed expectedBranchId,expectedKeyUpdatedAt (UTC millisecond ISO),expectedKeyRevision,expectedValueDigest,targetRevision,branch,locale,baselineVersion,baselineSha,baselineDigest. Actor/project/target/audit come from authenticated session/path,never request body. Archived value must be at most32768UTF8bytes,matching review;forged bindings cannot bypass the bound. No fresh review or retry. One Serializable transaction rechecks direct admin,target/baseline/key/removal generations and absence,then creates fresh unverified row,new history/activity/TM and one pending effect intent atomically. Archive retained,no history replay. Malformed/unsupported400;stale,backlog,serialization or per-lock2s busy409;unknown fault500 with rollback. Returns restoredValues=1,rowId,pendingEffectIntents=1,historyReplayed=false,remoteWritten=false,baselineAdvanced=false,repositorySyncAccepted=false. No remote read/write,baseline advance or enabled worker. Replay409. Web UI requires separate prepare/confirm local recovery;value-only reviews remain read-only.'},
    },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}/deletion-audits/{auditId}/recovery-review': {
      get:{...p('Review target-scoped archived value and current recovery bindings (session direct-admin only)','sync'),security:[{bearerAuth:[]}],description:'UUID parameters,no-store,DB READ ONLY RepeatableRead with snapshot authorization. Returns asOf,reviewAvailable,reason,value (up to32768UTF8bytes or null),recovery and repository scopes (null on denial),maxValueBytes=32768,canRestore=false,reservationHeld=false,snapshotIncluded=false,historyReplay=false. Scopes bind current session actor,audit/key revision/branch/value digest and current target revision/baseline version/SHA/digest. These are review facts,not secrets or execution tokens. No history,full snapshot,baseline bytes,remote read or mutation. Review can become stale immediately;separate explicit recover-local POST revalidates all bindings.'},
    },
    '/api/projects/{projectId}/sync/deletion-audits/{auditId}/recovery-value-review': {
      get:{...p('Read eligible archived flat value for review (session admin only)','sync'),security:[{bearerAuth:[]}],description:'No-store,read-only RepeatableRead snapshot with effective admin recheck. Returns asOf,reviewAvailable,reason,value (up to32768UTF8bytes or null),maxValueBytes plus canRestore=false,snapshotIncluded=false,historyReplay=false,reservationHeld=false. Denied or oversized values remain null. No full snapshot,history,internal digest/revision,restore token,reservation or mutation.'},
    },
    '/api/projects/{projectId}/sync/deletion-audits/{auditId}/recovery-preview': {
      get:{...p('Inspect current deletion recovery eligibility without archived bytes (session admin only)','sync'),security:[{bearerAuth:[]}],description:'No-store,read-only RepeatableRead diagnostic snapshot. Returns database transaction snapshot asOf timestamp,eligibleNow/reason plus canRestore=false,snapshotIncluded=false,historyReplay=false,reservationHeld=false. No value,digest,history,write authorization or row reservation. Missing or cross-project audit returns audit-unavailable. No mutation from this preview.'},
    },
    '/api/projects/{projectId}/sync/deletion-audits': {
      get: {...p('List paginated local deletion audit metadata (session admin only)', 'sync'),security:[{bearerAuth:[]}],parameters:[{name:'cursor',in:'query',required:false,schema:{type:'string',maxLength:160},description:'Opaque nextCursor from previous page;null ends list. Invalid cursor400.'}],description:'No-store. Up to50 rows;nextCursor or null. Keyset not frozen snapshot;concurrent older inserts/deletes may change later pages. Project-scoped,createdAt descending then id descending. Returns id,keyId,keyName,localeCode,actorId,createdAt only;no stored snapshot,translation value or history. Metadata survives key deletion. Not a restore grant;canRestore=false,snapshotIncluded=false. No mutation.'},
    },
    '/api/projects/{projectId}/sync/preview-records': {
      get: { ...p('List latest 50 diagnostic preview records (session admin only)', 'sync'), security: [{ bearerAuth: [] }] },
      post: { ...p('Explicitly record a recomputed local-file preview summary, not file values (session admin only)', 'sync', true), security: [{ bearerAuth: [] }],
        description: 'Same input as /sync/preview. Stores scope, actor, fingerprint, caller SHA and counts only. Not an accepted baseline, executable job, provider verification or permission to apply. Existing /sync/preview remains non-persistent.' },
    },
    '/api/projects/{projectId}/sync/resolve-preview': {
      post: {
        ...p('Resolve a reviewed flat JSON preview into draft bytes only (session admin)', 'sync', true),
        security: [{ bearerAuth: [] }],
        description: 'Same file/scope input as preview plus expectedFingerprint (64 lowercase hex characters) and choices mapping every differing key to base, local or remote. Re-reads stored local data. Stale project/branch/locale/row-generation fingerprint returns 409. Missing/extra/invalid choices return 400. Explicit absence omits a key from draft JSON only. Returns json, contentDigest, counts and canApply=false. No persistence, repository verification or apply authority. No-store response.',
      },
    },
    '/api/projects/{projectId}/sync/repository-targets': {
      get: {...p('List repository target configurations (session admin, not connected)', 'sync'),security:[{bearerAuth:[]}]},
      post: {...p('Store repository coordinates only (session admin)', 'sync',true),security:[{bearerAuth:[]}],description:'localBranch, locale, owner, repo, path, remoteBranch required. Existing local scope required. Max100/project, unique local branch/locale. No secrets accepted; no remote read/write, credential grant, connected status or baseline. No-store.'},
    },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}/preview': {
      post: {...p('Compare accepted baseline, stored local scope and fresh repository bytes (session admin)', 'sync',true),security:[{bearerAuth:[]}],description:'Requires expectedRevision and accepted baseline. No caller file data. Fresh verified remote read and bounded local snapshot, repository/target/baseline/local-row-generation fingerprint. Rechecks admin,target,baseline after read. No-store, canApply=false. No import, remote write, baseline advance or sync record. Conflicts/deletions remain manual.'},
    },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}/resolve-preview': {
      post: {...p('Resolve reviewed repository comparison into draft bytes only (session admin)', 'sync',true),security:[{bearerAuth:[]}],description:'Requires expectedRevision, expectedFingerprint (64 lowercase hex), choices mapping exactly every differing key to base/local/remote. Re-reads accepted baseline, stored local snapshot and fresh verified repository bytes. Changed scoped fingerprint409; missing/extra/invalid choices400. Returns exact draft JSON, SHA256 digest, counts and localChangePlan (set-value/remove-locale-value with expected/next values, scoped fingerprint and exact draft digest). Local plan also carries complete local key-set preconditions from the same snapshot (project/branch/locale, key identity/update generation/maxLength, translation rowId/version/value or null). These are evidence, not locks or apply authority. No project-key deletion or other-locale effects; materialization only with verified comparison provenance but canApply=false. Explicit absent selection omits key only in draft. No-store; no import, remote write, baseline advance, diagnostic record or apply authority. No UI yet.'},
    },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}/apply-local': {
      post: {...p('Apply exact reviewed repository draft to existing local locale values (session admin)', 'sync',true),security:[{bearerAuth:[]}],description:'Requires expectedRevision, expectedFingerprint (64 lowercase hex), expectedDraftDigest (SHA256 exact resolved draft bytes), choices mapping every differing key to base/local/remote. Recomputes fresh authorized repository/baseline/local sources, then locks/revalidates in Serializable transaction. Existing-key locale set/removal only; new remote-only keys unsupported. Values/history/TM/deletion audit/effect intents commit atomically. Stale reviewed binding409; malformed input400; unsupported local operation/length/deletion-audit limits400; changed locked local scope, backlog full or serialization conflict409. Each database lock wait bounded to2seconds; lock busy55P03 returns409, not a bound on total request time. Unexpected transaction/storage faults500 with no partial write. No remote write, baseline advance or accepted sync. Returns updatedValues, removedValues, pendingEffectIntents and explicit remoteWritten=false/baselineAdvanced=false/repositorySyncAccepted=false. Replay must review a fresh local snapshot. Worker defaultOFF. Remote bytes verified at read time, not reserved against later changes. No-store. UI requires a separate reviewed local-apply confirmation.'},
    },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}/effects-summary': {
      get: {...p('Repository target effect bookkeeping summary (session admin)', 'sync'),security:[{bearerAuth:[]}],description:'No-store. Returns targetId,asOf,counts pending/leased/completed/dead,expiredLeases,oldestPendingAt or null,channelCheckpoints webhook/automation/both counts across all states. Checkpoints are handler bookkeeping,not receiver receipts. Includes historical target revisions;terminal retention may remove counts after seven days. Counts only,no payload/actor/token/error text. No dispatch or mutation;deliveryConfirmed=false,syncAccepted=false. Worker enablement is not inferred.'},
    },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}/baseline': {
      get: {...p('Read explicitly accepted remote baseline (session admin)', 'sync'),security:[{bearerAuth:[]}],description:'Current accepted remote bytes/actor/version or null. No-store, project scoped. Not proof local translations equal remote or sync completed.'},
      post: {...p('Accept reviewed remote snapshot as baseline (session admin)', 'sync',true),security:[{bearerAuth:[]}],description:'Requires expectedRevision, expectedRemoteSha, expectedContentDigest, expectedBaselineVersion (0 initially). Fresh verified remote read must match. Atomically versioned acceptance under project lock; stale snapshot/target/baseline409. Stores remote bytes and actor only, no local translation or remote file write. Coordinate updates invalidate baseline. No-store, canApply=false.'},
    },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}/read': {
      post: {...p('Read current flat JSON from configured repository target (session admin)', 'sync',true),security:[{bearerAuth:[]}],description:'Requires expectedRevision and deployment-managed GITHUB_READ_OWNER/REPO/TOKEN matching exact repository. No caller token accepted. Reads fixed GitHub API, bounded JSON, verifies blob SHA and checks admin/revision again after network. No baseline acceptance, local import, remote write or sync job. Missing scoped read access503, upstream invalid/failure502, stale revision409. No-store.'},
    },
    '/api/projects/{projectId}/sync/repository-targets/{targetId}': {
      put: {...p('Replace target coordinates with expectedRevision (session admin)', 'sync',true),security:[{bearerAuth:[]}],description:'Same fields as creation plus positive expectedRevision. Stale revision409, unknown target404. Revision increments atomically. Configuration only, no remote work.'},
      delete: {...p('Remove target configuration with expectedRevision (session admin)', 'sync',true),security:[{bearerAuth:[]}],description:'JSON body expectedRevision required. Stale revision409, wrong project/unknown target404. Does not remove repository files or translations.'},
    },
    '/api/projects/{projectId}/sync/apply-plan': {
      post: {
        ...p('Simulate a reviewed two-way sync plan (session admin only)', 'sync', true),
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        description: 'Use the same input and fingerprint as POST /sync/preview. The remote SHA must be the Git blob SHA of the exact supplied remoteJson bytes; this verifies byte consistency, not GitHub provenance. Resolve every manual decision (conflict or proposed deletion) with local or remote, and provide no other choices; send {} if there are no manual decisions. No-store. Simulation only: remote and baseline are caller snapshots, the stored local branch/locale snapshot is re-read, and no persistent writes, baseline advance, repository acceptance or background jobs occur. Returns proposedJson and wouldPushKeys/wouldPullValues/wouldRemoveLocalValues, not proof that those operations can be executed.',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: {
            type: 'object',
            required: ['branch', 'locale', 'baselineJson', 'remoteJson', 'remoteSha', 'expectedFingerprint', 'resolutions'],
            properties: {
              branch: { type: 'string', pattern: '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$' },
              locale: { type: 'string', minLength: 1, maxLength: 64 },
              baselineJson: { type: 'string', maxLength: 32768 },
              remoteJson: { type: 'string', maxLength: 32768 },
              remoteSha: { type: 'string', pattern: '^[a-f0-9]{40}$' },
              expectedFingerprint: { type: 'string', pattern: '^[a-f0-9]{64}$' },
              resolutions: { type: 'object', additionalProperties: { type: 'string', enum: ['local', 'remote'] } },
            },
          } } },
        },
        responses: {
          '200': { description: 'No-store simulation (mode=simulation-only; status=planned or no-changes; canApply=false)', content: { 'application/json': json } },
          '400': { description: 'Malformed or out-of-bounds data, inconsistent file SHA, or incorrect manual resolutions' },
          '401': { description: 'Missing or invalid credentials' },
          '403': { description: 'A signed-in project admin is required' },
          '404': { description: 'Project or branch unavailable' },
          '409': { description: 'Reviewed preview changed; request a fresh preview' },
        },
      },
    },
    '/api/projects/{projectId}/sync/preview': {
      post: {
        ...p('Preview caller-supplied flat JSON against stored branch/locale data (session admin only; no writes or remote verification)', 'sync', true),
        security: [{ bearerAuth: [] }],
        description: 'Requires explicit branch, locale, baselineJson, remoteJson and remoteSha. JSON file fields are raw strings, each max 32768 characters. Rejects duplicates, nested or plural data. Baseline and remote are unverified caller input. Response canApply=false; fingerprint is diagnostic, not an execution token.',
      },
    },
    '/api/projects/{projectId}/qa': { get: p('Run QA checks over translations. Category-specific findings include optional pluralCategory alongside the readable detail.', 'qa') },
    '/api/projects/{projectId}/reports/quality': { get: p('Quality dashboard: QA findings aggregated by type and locale', 'projects') },
    '/api/projects/{projectId}/reports/usage': { get: {...p('Usage dashboard: activity volume over a trailing window', 'projects'),description:'Project ID must be a UUID (malformed400,unavailable404). Optional days is a decimal safe integer; defaults to30 and clamps to1..90. Malformed,non-finite,fractional or unsafe values return400. Successful report responses use Cache-Control:no-store. Returns since/asOf captured trailing-window bounds and timezone=UTC;all aggregates exclude future events and byDay uses UTC calendar dates. Separate reads are not one database snapshot.'} },
    '/api/projects/{projectId}/reports/tasks': { get: p('Task dashboard: status/deadline totals with ISO asOf and inclusive dueSoonThrough; workload is read separately', 'projects') },
  },
};
