export interface DeletionRecoveryValueReview {source:'deletion-recovery-value-review';asOf:string;reviewAvailable:boolean;reason:string;value:string|null;maxValueBytes:number;canRestore:false;snapshotIncluded:false;historyReplay:false;reservationHeld:false;}
export interface LocalRecoveryInput {confirmation:'recover-local-value';expectedBranchId:string;expectedKeyUpdatedAt:string;expectedKeyRevision:number;expectedValueDigest:string;targetRevision:number;branch:string;locale:string;baselineVersion:number;baselineSha:string;baselineDigest:string;}
export interface RepositoryRecoveryReview extends Omit<DeletionRecoveryValueReview,'source'> {source:'repository-target-recovery-review';recovery:{expectedBranchId:string;expectedKeyUpdatedAt:string;expectedKeyRevision:number;expectedValueDigest:string}|null;repository:{targetId:string;targetRevision:number;branch:string;locale:string;baselineVersion:number;baselineSha:string;baselineDigest:string}|null;}
export interface DeletionRecoveryPreview {source:'deletion-recovery-eligibility-preview';asOf:string;eligibleNow:boolean;reason:string;canRestore:false;snapshotIncluded:false;historyReplay:false;reservationHeld:false;}
export interface DeletionAuditPage {
 source:'local-deletion-audit-metadata';
 audits:{id:string;keyId:string;keyName:string;localeCode:string;actorId:string|null;createdAt:string}[];
 nextCursor:string|null;snapshotIncluded:false;canRestore:false;
}
export interface LocalDraftChangePlan {source:'local-draft-change-plan';previewFingerprint:string;draftContentDigest:string;changes:{key:string;action:'set-value'|'remove-locale-value';expectedValue:string|null;nextValue:string|null}[];setValues:number;removeLocaleValues:number;unchangedValues:number;deletesKeys:false;touchesOtherLocales:false;canApply:false;}
export interface RepositoryResolutionDraft extends Omit<SyncResolutionDraft, 'baselineVerified'|'remoteVerified'> {localChangePlan:LocalDraftChangePlan;targetId:string;targetRevision:number;baselineVersion:number;baselineSha:string;remoteSha:string;baselineVerified:true;remoteVerified:true;}
export interface RepositorySyncPreview
  extends Omit<LocalSyncPreview, 'baselineVerified' | 'remoteVerified'> {
  targetId: string;
  targetRevision: number;
  baselineVersion: number;
  baselineSha: string;
  baselineVerified: true;
  remoteVerified: true;
}
export interface RepositoryBaseline {targetId:string;version:number;targetRevision:number;remoteSha:string;contentDigest:string;text:string;actorId:string;acceptedAt:string;}
export interface RepositoryBaselineView {targetId:string;targetRevision:number;baseline:RepositoryBaseline|null;baselineAccepted:boolean;canApply:false;}
export interface RepositoryFileSnapshot {targetId:string;targetRevision:number;json:string;remoteSha:string;contentDigest:string;remoteVerified:true;baselineAccepted:false;canApply:false;}
export interface RepositoryTargetInput { localBranch:string;locale:string;owner:string;repo:string;path:string;remoteBranch:string; }
export interface RepositoryEffectSummary {
  source: 'repository-effect-bookkeeping'; targetId: string; asOf: string;
  counts: { pending: number; leased: number; completed: number; dead: number };
  channelCheckpoints: { webhook: number; automation: number; both: number };
  expiredLeases: number; oldestPendingAt: string | null;
  deliveryConfirmed: false; syncAccepted: false;
}
export interface RepositoryTargetConfig extends RepositoryTargetInput {id:string;revision:number;}
export type SyncResolutionChoice = 'base' | 'local' | 'remote';
export interface SyncResolutionDraft {
 json:string; contentDigest:string; previewFingerprint:string;
 explicitChoices:number; outputKeys:number; absentKeys:number;
 canApply:false; baselineVerified:false; remoteVerified:false;
}
export interface SyncPreviewRecord {
 id:string;projectId:string;branch:string;locale:string;fingerprint:string;remoteSha:string;createdAt:string;
 summary:{total:number;conflict:number;manual:number};
}
export interface LocalSyncPreview {
  projectId:string; branch:string; locale:string; fingerprint:string;remoteSha:string;
  baselineVerified:false; remoteVerified:false; canApply:false; requiresManual:boolean;
  decisions: {key:string; base:string|null; local:string|null; remote:string|null; kind:string; suggested:string}[];
}
import { Injectable } from '@angular/core';

export interface ProjectLocale { code: string; }
export interface Project {
  id: string; name: string; slug: string; description: string; baseLocale: string;
  locales: ProjectLocale[]; customStatuses?: string[]; embedOrigins?: string[]; _count?: { keys: number };
}
export type TranslationStatus = string; // base UNVERIFIED/TRANSLATED/REVIEWED + project custom statuses
export interface Translation { keyId: string; localeCode: string; value: string; status: TranslationStatus; version?: number; rowId?: string; pluralForms?: Record<string, string> | null; mtScore?: number | null; mtProvider?: string | null; }
export interface HistoryEntry {
  id: string; keyId: string; localeCode: string; value: string;
  status: TranslationStatus; createdAt: string;
  changedBy: { displayName: string; email: string } | null;
}
export interface ApiTokenInfo {
  id: string; name: string; scopes: string[];
  lastUsedAt: string | null; expiresAt: string | null; createdAt: string;
}
export interface Key {
  id: string; name: string; description: string; isPlural: boolean; maxLength: number | null;
  tags: string[];
  translations: Translation[];
  _count?: { comments: number; screenshots?: number };
}
export interface LocaleProgress { locale: string; base: boolean; total: number; translated: number; untranslated: number; percent: number; byStatus: Record<string, number>; }
export interface ProgressReport { branch: string; totalKeys: number; locales: LocaleProgress[]; }

export interface AutomationRuleInfo {
  id: string; name: string; trigger: string; action: string;
  config: Record<string, unknown>; enabled: boolean; createdAt: string;
}
export interface MtProviderInfo {
  id: string; name: string; type: string; enabled: boolean; createdAt: string;
}
export interface MtPretranslateResult {
  translated: number; skippedExisting: number; skippedNoSource: number; skippedPlural: number; totalKeys: number;
  glossaryMissPolicy?: 'copy' | 'skip'; skippedGlossaryMisses?: number;
  scored: number; scoreAvg: number | null; scoreMin: number | null; scoreMax: number | null;
}
export interface OtaPublicationInfo { id: string; version: number; branch: string; createdAt: string; locales: string[]; translations: number; }
export interface OtaBundle { project:string; branch:string; locale:string; version:number; publishedAt:string; translations:Record<string,string>; pluralForms?:Record<string,Record<string,string>>|null; }
export interface WebhookDeliveryInfo { id:string; event:string; httpStatus:number|null; success:boolean; attempts:number; durationMs:number; createdAt:string; }
export interface WebhookInfo { id: string; url: string; events: string[]; active: boolean; createdAt: string; }

export interface BranchInfo { id: string; name: string; createdAt: string; _count?: { keys: number }; }

export interface MemberInfo {
  id: string;
  displayName: string;
  email: string;
  role: string;
  allowedLocales: string[];
}

export interface GroupInfo {
  id: string;
  name: string;
  role: string;
  allowedLocales: string[];
  members: { userId: string; user: { id: string; displayName: string; email: string } }[];
}

export interface SnapshotMeta {
  id: string;
  label: string;
  automatic: boolean;
  createdAt: string;
  keyCount: number;
  translationCount: number;
}

export interface ActivityEntry {
  id: string;
  action: string;
  keyName: string | null;
  localeCode: string | null;
  detail: Record<string, unknown> | null;
  createdAt: string;
  actor: { displayName: string; email: string } | null;
}

export interface TmSuggestion { sourceText: string; targetText: string; score: number; }

export interface QaIssue {
  keyId: string; key: string; locale: string;
  type: 'untranslated' | 'placeholder_mismatch' | 'max_length' | 'whitespace' | 'number_mismatch' | 'html_mismatch';
  detail: string;
  pluralCategory?: string;
}

export interface GlossaryTermItem {
  id: string; term: string; notes: string; doNotTranslate: boolean;
  translations: Record<string, string>; createdAt: string;
}

export interface TaskItem {
  id: string; title: string; description: string; status: 'OPEN' | 'IN_PROGRESS' | 'DONE';
  dueDate: string | null; createdAt: string;
  assignee: { id: string; displayName: string; email: string } | null;
  assigneeGroup: { id: string; name: string; role: string } | null;
  dependsOn: { id: string; title: string; status: string } | null;
  lockKeys: boolean;
  keys: { key: { id: string; name: string } }[];
  creator: { id: string; displayName: string; email: string } | null;
}
export interface LocaleProgress { locale: string; base: boolean; total: number; translated: number; untranslated: number; percent: number; byStatus: Record<string, number>; }
export interface ProgressReport { branch: string; totalKeys: number; locales: LocaleProgress[]; }

export interface OtaPublicationInfo { id: string; version: number; branch: string; createdAt: string; locales: string[]; translations: number; }

export interface BranchInfo { id: string; name: string; createdAt: string; _count?: { keys: number }; }

export interface MemberInfo { id: string; displayName: string; email: string; role: string; }

export interface ScreenshotMeta {
  id: string; filename: string; mimeType: string; byteSize: number; createdAt: string;
  uploader: { displayName: string; email: string } | null;
}

export interface QualityReport {
  branch: string; totalIssues: number; keysWithIssues: number;
  types: string[]; byType: Record<string, number>;
  locales: { locale: string; total: number; byType: Record<string, number> }[];
}
export interface UsageReport {
  days: number; since: string; asOf: string; timezone: 'UTC'; totalEvents: number; activeKeys: number;
  byAction: Record<string, number>;
  byDay: { day: string; count: number }[];
  topActors: { actorId: string; name: string; count: number }[];
}
export interface TaskReport {
  asOf: string; dueSoonThrough: string;
  total: number; byStatus: Record<string, number>; overdue: number; dueSoon: number;
  perAssignee: { kind: 'user' | 'group' | 'unassigned'; assigneeId: string | null; assigneeGroupId: string | null; name: string; count: number }[];
}

export interface CommentEntry {
  id: string; keyId: string; localeCode: string | null; body: string; createdAt: string;
  parentId: string | null;
  author: { displayName: string; email: string } | null;
  mentions: { user: { id: string; displayName: string; email: string } }[];
}

const TOKEN_KEY = 'ol_token';

export class ExportRequestError extends Error {
  constructor(readonly status: number) {
    super(`Export failed (HTTP ${status})`);
  }
}

export class ArbReservedKeyExportError extends ExportRequestError {
  constructor() { super(422); }
}

export class AndroidXmlExportKeyNameError extends ExportRequestError {
  constructor() { super(422); }
}

export class AndroidXmlExportPositionalError extends ExportRequestError {
  constructor() { super(422); }
}

export class Xliff20ExportKeyNameError extends ExportRequestError {
  constructor() { super(422); }
}

async function rejectExport(response: Response, format: string): Promise<never> {
  if ((format === 'arb' || format === 'android' || format === 'xliff-2.0') && response.status === 422) {
    const body: unknown = await response.json().catch(() => null);
    if (typeof body === 'object' && body !== null && 'code' in body) {
      if (format === 'arb' && body.code === 'ARB_RESERVED_KEY') throw new ArbReservedKeyExportError();
      if (format === 'android' && body.code === 'ANDROID_XML_EXPORT_KEY_NAME') throw new AndroidXmlExportKeyNameError();
      if (format === 'android' && body.code === 'ANDROID_XML_EXPORT_POSITIONAL') throw new AndroidXmlExportPositionalError();
      if (format === 'xliff-2.0' && body.code === 'XLIFF_20_EXPORT_KEY_NAME') throw new Xliff20ExportKeyNameError();
    }
  }
  throw new ExportRequestError(response.status);
}

export class PotTemplateRejection extends Error {
  constructor() { super('The server rejected a POT template with translations before writing'); }
}

export class YamlDirectiveRejection extends Error {
  constructor() { super('The server rejected a YAML declaration before writing'); }
}

export class YamlCatalogRejection extends Error {
  constructor() { super('The server rejected the YAML catalog before writing'); }
}

export class IosStringsCatalogRejection extends Error {
  constructor() { super('The server rejected the iOS .strings catalog before writing'); }
}

export class ResxWhitespaceModeRejection extends Error {
  constructor() { super('The server rejected a RESX whitespace mode before writing'); }
}

export class ResxCatalogRejection extends Error {
  constructor() { super('The server rejected the RESX catalog before writing'); }
}

export class XliffTargetLocaleMismatch extends Error {
  constructor() { super('The server rejected the XLIFF target locale before writing'); }
}

export class XliffWhitespaceModeRejection extends Error {
  constructor() { super('The server rejected an XLIFF whitespace mode before writing'); }
}

export class XliffEquivalenceModeRejection extends Error {
  constructor() { super('The server rejected an XLIFF target equivalence setting before writing'); }
}

export class XliffCatalogRejection extends Error {
  constructor() { super('The server rejected the XLIFF catalog before writing'); }
}

export class IosStringsdictCatalogRejection extends Error {
  constructor() { super('The server rejected the iOS .stringsdict catalog before writing'); }
}

export class AndroidXmlReferenceRejection extends Error {
  constructor() { super('The server rejected an Android XML reference before writing'); }
}

export class AndroidXmlApostropheRejection extends Error {
  constructor() { super('The server rejected an unescaped Android XML apostrophe before writing'); }
}

export class AndroidXmlNamespaceRejection extends Error {
  constructor() { super('The server rejected the Android XML default namespace before writing'); }
}

export class AndroidXmlCatalogRejection extends Error {
  constructor() { super('The server rejected the Android XML catalog before writing'); }
}

export class ArbLocaleRejection extends Error {
  constructor() { super('The server rejected the ARB locale before writing'); }
}

export class ArbCatalogRejection extends Error {
  constructor() { super('The server rejected the ARB catalog before writing'); }
}

export class CsvCatalogRejection extends Error {
  constructor() { super('The server rejected the CSV catalog before writing'); }
}

export class PlistCatalogRejection extends Error {
  constructor() {
    super('plist rejected');
  }
}

export class PhpCatalogRejection extends Error {
  constructor() {
    super('PHP array rejected');
  }
}

export class QtCatalogRejection extends Error {
  constructor() {
    super('Qt .ts rejected');
  }
}

export class PropertiesCatalogRejection extends Error {
  constructor() { super('The server rejected the .properties catalog before writing'); }
}

export class GettextCharsetRejection extends Error {
  constructor() { super('The server rejected the gettext charset before writing'); }
}

export class GettextCatalogRejection extends Error {
  constructor() { super('The server rejected the gettext catalog before writing'); }
}

export class PoPluralRejection extends Error {
  constructor() { super('The server rejected the PO plural mapping before writing'); }
}

export class ImportTextRejection extends Error {
  constructor() { super('The server rejected unsupported characters before writing'); }
}

export class XmlImportCharacterRejection extends Error {
  constructor() { super('The server rejected characters forbidden by XML 1.0 before writing'); }
}

export class JsonImportKeyCollision extends Error {
  constructor() { super('The server rejected colliding JSON keys before writing'); }
}

export class JsonImportDepthRejection extends Error {
  constructor() { super('The server rejected excessive JSON nesting before writing'); }
}

function isImportEntries(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const xmlImportFields = ['xml', 'stringsdict', 'xliff', 'resx'];
const textImportFields = ['csv', 'xml', 'strings', 'stringsdict', 'po', 'pot', 'xliff', 'properties', 'qt', 'php', 'plist', 'arb', 'yaml', 'xcstrings', 'ini', 'js', 'srt', 'stf', 'reactnative', 'resx'];

type ExportRepresentation = 'ascii' | 'raw';
export class ExportRepresentationError extends Error {
  constructor(readonly representation: ExportRepresentation | 'xliff-handoff' | 'xliff-2.0') { super('The server did not confirm the requested export representation'); }
}

const exportQuery = (branch?: string, representation?: ExportRepresentation) => {
  const formatQuery = representation === 'ascii' ? 'encoding=ascii' : representation === 'raw' ? 'mode=raw' : '';
  const parts = [branch ? `branch=${encodeURIComponent(branch)}` : '', formatQuery].filter(Boolean);
  return parts.length ? `?${parts.join('&')}` : '';
};
const requireExportRepresentation = (res: Response, representation?: ExportRepresentation) => {
  const header = representation === 'ascii' ? 'X-OpenLocale-Properties-Encoding' : 'X-OpenLocale-CSV-Mode';
  if (representation && res.headers.get(header) !== representation) throw new ExportRepresentationError(representation);
};

async function readConfirmedXliff20(res: Response): Promise<string> {
  if (res.headers.get('X-OpenLocale-XLIFF-Version') !== '2.0' ||
      res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/x-xliff+xml') {
    throw new ExportRepresentationError('xliff-2.0');
  }
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await res.arrayBuffer()); }
  catch { throw new ExportRepresentationError('xliff-2.0'); }
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private base = '/api';

  get token(): string | null { return localStorage.getItem(TOKEN_KEY); }
  set token(value: string | null) {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  }

  private async raw<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {};
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    const res = await fetch(`${this.base}${path}`, { ...init, headers });
    if (res.status === 401) { this.token = null; throw new Error('Unauthorized'); }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error((body as { message?: string | string[] }).message?.toString() ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
  }

  private async request<T>(path: string, init: RequestInit = {}, readResponse?: (response: Response) => Promise<T>,
    classifyError?: (status: number, body: unknown) => Error | undefined): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    const res = await fetch(`${this.base}${path}`, { ...init, headers });
    if (res.status === 401) { this.token = null; throw new Error('Unauthorized'); }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw classifyError?.(res.status, body) ?? new Error((body as { message?: string | string[] } | null)?.message?.toString() ?? `HTTP ${res.status}`);
    }
    return readResponse ? readResponse(res) : res.json() as Promise<T>;
  }

  startSamlBrowser(challenge: string) { return this.request<{ url: string }>('/auth/saml/browser/start', { method: 'POST', body: JSON.stringify({ challenge }) }); }
  redeemSamlBrowser(code: string, verifier: string) { return this.request<{ accessToken?: string; requiresTwoFactor?: boolean; pendingToken?: string; error?: string }>('/auth/saml/browser/redeem', { method: 'POST', body: JSON.stringify({ code, verifier }) }); }
  completeSaml(pendingToken: string, totpCode: string) { return this.request<{ accessToken: string }>('/auth/saml/complete', { method: 'POST', body: JSON.stringify({ pendingToken, totpCode }) }); }
  getOidcInfo() { return this.request<{ configured: boolean }>('/auth/oidc/info'); }
  async startOidcLink(password:string):Promise<{url:string}>{
    // A wrong step-up password returns401 but does not revoke the existing
    // session. Do not use request(), which clears the token on every401.
    const response=await fetch(`${this.base}/auth/oidc/start-link`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${this.token??''}`},body:JSON.stringify({password})});
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(typeof body.message==='string'?body.message:'Could not start identity linking');
    return body;
  }
  async startSamlLink(password:string,challenge:string):Promise<{url:string}>{
    // Fresh-password401 must not clear the caller's still-valid session.
    const response=await fetch(`${this.base}/auth/saml/browser/start-link`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${this.token??''}`},body:JSON.stringify({password,challenge})});
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(typeof body.message==='string'?body.message:'Could not start identity linking');
    return body;
  }
  startOidc() { return this.request<{ url: string }>('/auth/oidc/start'); }
  callbackOidc(code: string, state: string) {
    return this.request<{ accessToken?: string; requiresTwoFactor?: boolean; pendingToken?: string }>('/auth/oidc/callback', { method: 'POST', body: JSON.stringify({ code, state }) });
  }
  completeOidc(pendingToken: string, totpCode: string) {
    return this.request<{ accessToken: string }>('/auth/oidc/complete', { method: 'POST', body: JSON.stringify({ pendingToken, totpCode }) });
  }
  getRepositoryBaseline(projectId:string,id:string){return this.request<RepositoryBaselineView>(`/projects/${projectId}/sync/repository-targets/${encodeURIComponent(id)}/baseline`);}
  acceptRepositoryBaseline(projectId:string,id:string,input:{expectedRevision:number;expectedRemoteSha:string;expectedContentDigest:string;expectedBaselineVersion:number}){return this.request<{baseline:RepositoryBaseline}>(`/projects/${projectId}/sync/repository-targets/${encodeURIComponent(id)}/baseline`,{method:'POST',body:JSON.stringify(input)});}
  applyRepositoryLocal(projectId:string,id:string,input:{expectedRevision:number;expectedFingerprint:string;expectedDraftDigest:string;choices:Record<string,SyncResolutionChoice>}){return this.request<{updatedValues:number;removedValues:number;pendingEffectIntents:number;remoteWritten:false;baselineAdvanced:false;repositorySyncAccepted:false}>(`/projects/${projectId}/sync/repository-targets/${encodeURIComponent(id)}/apply-local`,{method:'POST',body:JSON.stringify(input)});}
  resolveRepositoryPreview(projectId:string,id:string,input:{expectedRevision:number;expectedFingerprint:string;choices:Record<string,SyncResolutionChoice>}){return this.request<RepositoryResolutionDraft>(`/projects/${projectId}/sync/repository-targets/${encodeURIComponent(id)}/resolve-preview`,{method:'POST',body:JSON.stringify(input)});}
  previewRepositoryTarget(
    projectId: string,
    id: string,
    expectedRevision: number,
  ) {
    return this.request<RepositorySyncPreview>(
      `/projects/${projectId}/sync/repository-targets/${encodeURIComponent(id)}/preview`,
      { method: 'POST', body: JSON.stringify({ expectedRevision }) },
    );
  }
  reviewRepositoryRecovery(projectId:string,targetId:string,auditId:string){return this.request<RepositoryRecoveryReview>(`/projects/${projectId}/sync/repository-targets/${encodeURIComponent(targetId)}/deletion-audits/${encodeURIComponent(auditId)}/recovery-review`);}
  recoverRepositoryLocal(projectId:string,targetId:string,auditId:string,input:LocalRecoveryInput){return this.request<{restoredValues:number;pendingEffectIntents:number;remoteWritten:false;baselineAdvanced:false;repositorySyncAccepted:false}>(`/projects/${projectId}/sync/repository-targets/${encodeURIComponent(targetId)}/deletion-audits/${encodeURIComponent(auditId)}/recover-local`,{method:'POST',body:JSON.stringify(input)});}
  reviewDeletionRecoveryValue(projectId:string,auditId:string){return this.request<DeletionRecoveryValueReview>(`/projects/${projectId}/sync/deletion-audits/${encodeURIComponent(auditId)}/recovery-value-review`);}
  previewDeletionRecovery(projectId:string,auditId:string){return this.request<DeletionRecoveryPreview>(`/projects/${projectId}/sync/deletion-audits/${encodeURIComponent(auditId)}/recovery-preview`);}
  listDeletionAudits(projectId:string,cursor?:string){return this.request<DeletionAuditPage>(`/projects/${projectId}/sync/deletion-audits${cursor?'?cursor='+encodeURIComponent(cursor):''}`);}
  repositoryEffectSummary(projectId: string, targetId: string) {
    return this.request<RepositoryEffectSummary>(`/projects/${projectId}/sync/repository-targets/${targetId}/effects-summary`);
  }
  readRepositoryTarget(projectId:string,id:string,expectedRevision:number){return this.request<RepositoryFileSnapshot>(`/projects/${projectId}/sync/repository-targets/${encodeURIComponent(id)}/read`,{method:'POST',body:JSON.stringify({expectedRevision})});}
  listRepositoryTargets(projectId:string){return this.request<{targets:RepositoryTargetConfig[];connected:false;canApply:false}>(`/projects/${projectId}/sync/repository-targets`);}
  saveRepositoryTarget(projectId:string,input:RepositoryTargetInput,id?:string,expectedRevision?:number){return this.request<{target:RepositoryTargetConfig}>(`/projects/${projectId}/sync/repository-targets${id?'/'+encodeURIComponent(id):''}`,{method:id?'PUT':'POST',body:JSON.stringify({...input,...(id?{expectedRevision}:{})})});}
  removeRepositoryTarget(projectId:string,id:string,expectedRevision:number){return this.request(`/projects/${projectId}/sync/repository-targets/${encodeURIComponent(id)}`,{method:'DELETE',body:JSON.stringify({expectedRevision})});}
  listSyncPreviewRecords(projectId:string){return this.request<{records:SyncPreviewRecord[];canApply:false}>(`/projects/${projectId}/sync/preview-records`);}
  previewLocalSync(projectId:string,input:{branch:string;locale:string;baselineJson:string;remoteJson:string;remoteSha:string}) { return this.request<LocalSyncPreview>(`/projects/${projectId}/sync/preview`,{method:'POST',body:JSON.stringify(input)}); }
  resolveLocalSync(projectId:string,input:{branch:string;locale:string;baselineJson:string;remoteJson:string;remoteSha:string;expectedFingerprint:string;choices:Record<string,SyncResolutionChoice>}) { return this.request<SyncResolutionDraft>(`/projects/${projectId}/sync/resolve-preview`,{method:'POST',body:JSON.stringify(input)}); }
  async unlinkIdentity(id:string,password:string):Promise<{unlinked:true;signInRequired:true}>{
    // A wrong fresh password is not a revoked session.
    const response=await fetch(`${this.base}/auth/identities/${encodeURIComponent(id)}`,{method:'DELETE',headers:{'Content-Type':'application/json',Authorization:`Bearer ${this.token??''}`},body:JSON.stringify({password})});
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(typeof body.message==='string'?body.message:'Could not unlink identity');
    return body;
  }
  listIdentities() { return this.request<{id:string;issuer:string;email:string;createdAt:string}[]>('/auth/identities'); }
  listTokens() { return this.request<ApiTokenInfo[]>('/auth/tokens'); }
  getSamlSpInfo() { return this.request<{ configured: boolean; entityId?: string; acsUrl?: string; metadataPath?: string; idpEntryPoint?: string; requestSigning?: boolean; browserEnabled?: boolean }>('/auth/saml/sp-info'); }
  get2faStatus() { return this.request<{ enabled: boolean; recoveryCodesRemaining: number }>('/auth/2fa/status'); }
  setup2fa(password: string) { return this.request<{ secret: string; otpauthUrl: string }>('/auth/2fa/setup', { method: 'POST', body: JSON.stringify({ password }) }); }
  enable2fa(password: string, code: string) { return this.request<{ enabled: boolean; recoveryCodes: string[] }>('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ password, code }) }); }
  disable2fa(password: string, code: string) { return this.request<{ enabled: boolean }>('/auth/2fa/disable', { method: 'POST', body: JSON.stringify({ password, code }) }); }
  createToken(name: string, scopes: string[]) {
    return this.request<{ id: string; name: string; token: string }>('/auth/tokens', {
      method: 'POST', body: JSON.stringify({ name, scopes }),
    });
  }
  revokeToken(id: string) {
    return this.request<{ revoked: string }>(`/auth/tokens/${id}`, { method: 'DELETE' });
  }
  signup(email: string, password: string, displayName: string) {
    return this.request<{ accessToken: string }>('/auth/signup', {
      method: 'POST', body: JSON.stringify({ email, password, displayName }),
    });
  }
  login(email: string, password: string, totpCode?: string) {
    return this.request<{ accessToken: string }>('/auth/login', {
      method: 'POST', body: JSON.stringify({ email, password, ...(totpCode ? { totpCode } : {}) }),
    });
  }
  listProjects() { return this.request<Project[]>('/projects'); }
  createProject(input: { name: string; slug: string; description?: string; baseLocale?: string; locales: string[] }) {
    return this.request<Project>('/projects', { method: 'POST', body: JSON.stringify(input) });
  }
  getProject(id: string) { return this.request<Project>(`/projects/${id}`); }
  updateProject(id: string, input: { name?: string; description?: string; customStatuses?: string[]; embedOrigins?: string[] }) {
    return this.request<Project>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
  }
  deleteProject(id: string) {
    return this.request<{ removed: string }>(`/projects/${id}`, { method: 'DELETE' });
  }
  addLocale(projectId: string, code: string) {
    return this.request<ProjectLocale>(`/projects/${projectId}/locales`, { method: 'POST', body: JSON.stringify({ code }) });
  }
  removeLocale(projectId: string, code: string) {
    return this.request<{ removed: string }>(`/projects/${projectId}/locales/${code}`, { method: 'DELETE' });
  }
  listKeys(projectId: string, filters: { search?: string; valueSearch?: string; valueMatch?: 'contains' | 'exact'; tag?: string; status?: string; locale?: string; branch?: string } = {}) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
    const q = params.toString();
    return this.request<Key[]>(`/projects/${projectId}/keys${q ? `?${q}` : ''}`);
  }
  listKeyNames(projectId: string, branch: string, signal?: AbortSignal) {
    const params = new URLSearchParams({ branch });
    return this.request<string[]>(`/projects/${encodeURIComponent(projectId)}/keys/names?${params}`, { cache: 'no-store', signal });
  }
  getProgress(projectId: string, branch?: string) {
    return this.request<ProgressReport>(`/projects/${projectId}/reports/progress${branch ? `?branch=${encodeURIComponent(branch)}` : ''}`);
  }
  listAutomationRules(projectId: string) {
    return this.request<AutomationRuleInfo[]>(`/projects/${projectId}/automations`);
  }
  createAutomationRule(projectId: string, rule: { name: string; trigger: string; action: string; config: Record<string, unknown> }) {
    return this.request<AutomationRuleInfo>(`/projects/${projectId}/automations`, { method: 'POST', body: JSON.stringify(rule) });
  }
  updateAutomationRule(projectId: string, ruleId: string, patch: { enabled?: boolean }) {
    return this.request<AutomationRuleInfo>(`/projects/${projectId}/automations/${ruleId}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  deleteAutomationRule(projectId: string, ruleId: string) {
    return this.request<{ deleted: boolean }>(`/projects/${projectId}/automations/${ruleId}`, { method: 'DELETE' });
  }
  listMtProviders(projectId: string) {
    return this.request<MtProviderInfo[]>(`/projects/${projectId}/mt/providers`);
  }
  createMtProvider(projectId: string, name: string, type: string) {
    return this.request<MtProviderInfo>(`/projects/${projectId}/mt/providers`, { method: 'POST', body: JSON.stringify({ name, type }) });
  }
  updateMtProvider(projectId: string, providerId: string, patch: { enabled?: boolean }) {
    return this.request<MtProviderInfo>(`/projects/${projectId}/mt/providers/${providerId}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  deleteMtProvider(projectId: string, providerId: string) {
    return this.request<{ deleted: boolean }>(`/projects/${projectId}/mt/providers/${providerId}`, { method: 'DELETE' });
  }
  pretranslate(projectId: string, providerId: string, locale: string, branch?: string) {
    return this.request<MtPretranslateResult>(`/projects/${projectId}/mt/pretranslate`, { method: 'POST', body: JSON.stringify({ providerId, locale, ...(branch ? { branch } : {}) }) });
  }
  async getOtaBundle(projectId:string,branch:string,version:string,locale:string,publicationId?:string,includePluralForms=false) {
    const bundle=await this.request<OtaBundle>(`/projects/${encodeURIComponent(projectId)}/ota/${encodeURIComponent(version)}/${encodeURIComponent(locale)}?branch=${encodeURIComponent(branch)}${publicationId!==undefined?`&publicationId=${encodeURIComponent(publicationId)}`:''}${includePluralForms?'&includePluralForms=true':''}`,{},async response=>{
      if(publicationId!==undefined&&response.headers.get('X-OpenLocale-Publication-Id')!==publicationId){
        throw new Error('OTA response did not confirm the requested publication');
      }
      return response.json() as Promise<OtaBundle>;
    });
    // A successful HTTP status alone does not establish that the received
    // bundle matches the branch, numbered release, and locale in the link.
    if(!bundle||bundle.branch!==(branch||'main')||bundle.locale!==locale||bundle.version!==Number(version)||
       !Number.isSafeInteger(bundle.version)||bundle.version<1||bundle.version>2147483647||
       !bundle.translations||typeof bundle.translations!=='object'||Array.isArray(bundle.translations)){
      throw new Error('OTA response did not match the requested bundle');
    }
    return bundle;
  }
  listOtaPublications(projectId: string) {
    return this.request<OtaPublicationInfo[]>(`/projects/${encodeURIComponent(projectId)}/ota`);
  }
  publishOta(projectId: string, branch?: string) {
    return this.request<OtaPublicationInfo>(`/projects/${projectId}/ota/publish`, { method: 'POST', body: JSON.stringify(branch ? { branch } : {}) });
  }
  listWebhookDeliveries(projectId:string,hookId:string) {
    return this.request<WebhookDeliveryInfo[]>(`/projects/${projectId}/webhooks/${hookId}/deliveries`);
  }
  listWebhooks(projectId: string) {
    return this.request<WebhookInfo[]>(`/projects/${projectId}/webhooks`);
  }
  createWebhook(projectId: string, input: { url: string; events: string[] }) {
    return this.request<WebhookInfo & { secret: string }>(`/projects/${projectId}/webhooks`, { method: 'POST', body: JSON.stringify(input) });
  }
  updateWebhook(projectId: string, hookId: string, input: { url?: string; events?: string[]; active?: boolean }) {
    return this.request<WebhookInfo>(`/projects/${projectId}/webhooks/${hookId}`, { method: 'PATCH', body: JSON.stringify(input) });
  }
  deleteWebhook(projectId: string, hookId: string) {
    return this.request<{ removed: string }>(`/projects/${projectId}/webhooks/${hookId}`, { method: 'DELETE' });
  }
  listBranches(projectId: string) {
    return this.request<BranchInfo[]>(`/projects/${projectId}/branches`);
  }
  createBranch(projectId: string, name: string) {
    return this.request<BranchInfo>(`/projects/${projectId}/branches`, { method: 'POST', body: JSON.stringify({ name }) });
  }
  deleteBranch(projectId: string, branchId: string) {
    return this.request<{ removed: string; keysRemoved: number }>(`/projects/${projectId}/branches/${branchId}`, { method: 'DELETE' });
  }
  previewMergeBranch(projectId: string, branchId: string, into: string) {
    return this.request<{ from: string; into: string; keysCreated: number; keysExisting: number; translationsAdded: number; translationsOverwritten: number; translationsIdentical: number; targetOnlyKeys: number; previewAt: string }>(
      `/projects/${projectId}/branches/${branchId}/merge/preview`, { method: 'POST', body: JSON.stringify({ into }) });
  }
  mergeBranch(projectId: string, branchId: string, into: string, previewedAt?: string) {
    return this.request<{ merged: string; keysMerged: number; translationsMerged: number; keysSkipped: number; translationsSkipped: number }>(
      `/projects/${projectId}/branches/${branchId}/merge`, { method: 'POST', body: JSON.stringify({ into, previewedAt }) });
  }
  listMembers(projectId: string) {
    return this.request<MemberInfo[]>(`/projects/${projectId}/members`);
  }
  addMember(projectId: string, email: string, role: string, allowedLocales: string[]) {
    return this.request<MemberInfo>(`/projects/${projectId}/members`, { method: 'POST', body: JSON.stringify({ email, role, allowedLocales }) });
  }
  updateMember(projectId: string, userId: string, input: { role?: string; allowedLocales?: string[] }) {
    return this.request<MemberInfo>(`/projects/${projectId}/members/${userId}`, { method: 'PATCH', body: JSON.stringify(input) });
  }
  removeMember(projectId: string, userId: string) {
    return this.request<{ removed: string }>(`/projects/${projectId}/members/${userId}`, { method: 'DELETE' });
  }
  listGroups(projectId: string) {
    return this.request<GroupInfo[]>(`/projects/${projectId}/groups`);
  }
  createGroup(projectId: string, name: string, role: string, allowedLocales: string[]) {
    return this.request<GroupInfo>(`/projects/${projectId}/groups`, { method: 'POST', body: JSON.stringify({ name, role, allowedLocales }) });
  }
  updateGroup(projectId: string, groupId: string, input: { name?: string; role?: string; allowedLocales?: string[] }) {
    return this.request<GroupInfo>(`/projects/${projectId}/groups/${groupId}`, { method: 'PATCH', body: JSON.stringify(input) });
  }
  deleteGroup(projectId: string, groupId: string) {
    return this.request<{ ok: boolean }>(`/projects/${projectId}/groups/${groupId}`, { method: 'DELETE' });
  }
  addGroupMember(projectId: string, groupId: string, userId: string) {
    return this.request<unknown>(`/projects/${projectId}/groups/${groupId}/members/${userId}`, { method: 'PUT' });
  }
  removeGroupMember(projectId: string, groupId: string, userId: string) {
    return this.request<{ ok: boolean }>(`/projects/${projectId}/groups/${groupId}/members/${userId}`, { method: 'DELETE' });
  }
  listSnapshots(projectId: string) {
    return this.request<SnapshotMeta[]>(`/projects/${projectId}/snapshots`);
  }
  createSnapshot(projectId: string, label: string) {
    return this.request<SnapshotMeta>(`/projects/${projectId}/snapshots`, { method: 'POST', body: JSON.stringify({ label }) });
  }
  restoreSnapshot(projectId: string, snapshotId: string) {
    return this.request<{ restored: boolean; keysRemoved: number; valuesChanged: number }>(
      `/projects/${projectId}/snapshots/${snapshotId}/restore`, { method: 'POST' });
  }
  listActivity(projectId: string, opts: { action?: string; actorId?: string; key?: string; cursor?: string; limit?: number } = {}) {
    const params = new URLSearchParams();
    if (opts.action) params.set('action', opts.action);
    if (opts.actorId) params.set('actorId', opts.actorId);
    if (opts.key) params.set('key', opts.key);
    if (opts.cursor) params.set('cursor', opts.cursor);
    if (opts.limit) params.set('limit', String(opts.limit));
    const q = params.toString();
    return this.request<{ items: ActivityEntry[]; nextCursor: string | null }>(
      `/projects/${projectId}/activity${q ? `?${q}` : ''}`);
  }
  suggestTm(projectId: string, locale: string, source: string) {
    return this.request<{ suggestions: TmSuggestion[] }>(
      `/projects/${projectId}/tm/suggest?locale=${encodeURIComponent(locale)}&source=${encodeURIComponent(source)}`);
  }
  async exportCsv(projectId: string, locale: string, mode?: 'raw', branch?: string) {
    const res = await fetch(`${this.base}/projects/${projectId}/export/${locale}/csv${exportQuery(branch, mode)}`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!res.ok) throw new ExportRequestError(res.status);
    requireExportRepresentation(res, mode);
    return res.text();
  }
  importCsv(projectId: string, locale: string, csv: string, branch?: string) {
    return this.request<{ keysCreated: number; translationsUpserted: number }>(
      `/projects/${projectId}/import/${locale}${branch ? `?branch=${encodeURIComponent(branch)}` : ''}`, { method: 'POST', body: JSON.stringify({ csv }) });
  }
  async importBundle(projectId: string, format: string, zip: Blob, branch?: string) {
    const res = await fetch(`${this.base}/projects/${projectId}/import-bundle/${format}${branch ? `?branch=${encodeURIComponent(branch)}` : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/zip', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
      body: zip,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.message ?? `Bundle import failed (HTTP ${res.status})`);
    return body as { format: string; branch: string; imported: Array<{ locale: string; keysCreated: number; translationsUpserted: number; unchangedSkipped: number; failed: number; untranslatedSkipped?: number; nonTranslatableSkipped?: number }>; skipped: Array<{ name: string; reason: string }>; failedLocales: Array<{ locale: string; status: number; error: string }> };
  }
  async exportBundle(projectId: string, format: string, branch?: string, representation?: ExportRepresentation) {
    const res = await fetch(`${this.base}/projects/${projectId}/export-bundle/${format}${exportQuery(branch, representation)}`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!res.ok) return rejectExport(res, format);
    requireExportRepresentation(res, representation);
    return res.blob();
  }
  async exportText(projectId: string, locale: string, kind: 'android' | 'ios' | 'stringsdict' | 'po' | 'pot' | 'xliff' | 'properties' | 'qt' | 'php' | 'plist' | 'arb' | 'yaml' | 'xcstrings' | 'ini' | 'js' | 'srt' | 'stf' | 'reactnative' | 'resx', branch?: string, encoding?: 'ascii', xliffVersion?: '2.0') {
    const query = exportQuery(branch, encoding);
    const explicitly20 = kind === 'xliff' && xliffVersion === '2.0';
    const versionQuery = explicitly20 ? `${query ? '&' : '?'}version=2.0` : '';
    const res = await fetch(`${this.base}/projects/${projectId}/export/${locale}/${kind}${query}${versionQuery}`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!res.ok) return rejectExport(res, explicitly20 ? 'xliff-2.0' : kind);
    requireExportRepresentation(res, encoding);
    return explicitly20 ? readConfirmedXliff20(res) : res.text();
  }
  async exportXliffHandoff(projectId: string, locale: string, branch?: string, xliffVersion?: '2.0') {
    const query = new URLSearchParams({ includeUntranslated: 'true' });
    if (branch) query.set('branch', branch);
    if (xliffVersion === '2.0') query.set('version', '2.0');
    const res = await fetch(`${this.base}/projects/${projectId}/export/${encodeURIComponent(locale)}/xliff?${query}`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!res.ok) return rejectExport(res, xliffVersion === '2.0' ? 'xliff-2.0' : 'xliff');
    if (res.headers.get('X-OpenLocale-XLIFF-Include-Untranslated') !== 'true') throw new ExportRepresentationError('xliff-handoff');
    return xliffVersion === '2.0' ? readConfirmedXliff20(res) : res.text();
  }
  async exportTmx(projectId: string, locale: string) {
    const res = await fetch(`${this.base}/projects/${projectId}/tm/${encodeURIComponent(locale)}/tmx`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!res.ok) throw new ExportRequestError(res.status);
    return res.text();
  }

  importPayload(projectId: string, locale: string, payload: Record<string, unknown>, branch?: string, dryRun = false) {
    const q = [branch ? `branch=${encodeURIComponent(branch)}` : '', dryRun ? 'dryRun=true' : ''].filter(Boolean).join('&');
    return this.request<{ keysCreated: number; translationsUpserted: number; unchangedSkipped: number; failed: number; failures?: string[]; error?: string; dryRun?: boolean; importId?: string; locale?: string; branch?: string; untranslatedSkipped?: number; nonTranslatableSkipped?: number }>(
      `/projects/${projectId}/import/${locale}${q ? `?${q}` : ''}`, { method: 'POST', body: JSON.stringify(payload) }, undefined,
      (status, body) => {
        if (status !== 400 || typeof body !== 'object' || body === null || !('code' in body)) return undefined;
        if (body.code === 'POT_TRANSLATIONS_NOT_ALLOWED' && typeof payload['pot'] === 'string') return new PotTemplateRejection();
        if (body.code === 'YAML_DIRECTIVE_REJECTED' && typeof payload['yaml'] === 'string') return new YamlDirectiveRejection();
        if (body.code === 'YAML_CATALOG_REJECTED' && typeof payload['yaml'] === 'string') return new YamlCatalogRejection();
        if (body.code === 'IOS_STRINGS_CATALOG_REJECTED' && typeof payload['strings'] === 'string') return new IosStringsCatalogRejection();
        if (body.code === 'RESX_WHITESPACE_MODE_REJECTED' && typeof payload['resx'] === 'string') return new ResxWhitespaceModeRejection();
        if (body.code === 'RESX_CATALOG_REJECTED' && typeof payload['resx'] === 'string') return new ResxCatalogRejection();
        if (body.code === 'XLIFF_TARGET_LOCALE_MISMATCH' && typeof payload['xliff'] === 'string') return new XliffTargetLocaleMismatch();
        if (body.code === 'XLIFF_WHITESPACE_MODE_REJECTED' && typeof payload['xliff'] === 'string') return new XliffWhitespaceModeRejection();
        if (body.code === 'XLIFF_EQUIVALENCE_MODE_REJECTED' && typeof payload['xliff'] === 'string') return new XliffEquivalenceModeRejection();
        if (body.code === 'XLIFF_CATALOG_REJECTED' && typeof payload['xliff'] === 'string') return new XliffCatalogRejection();
        if (body.code === 'IOS_STRINGSDICT_CATALOG_REJECTED' && typeof payload['stringsdict'] === 'string') return new IosStringsdictCatalogRejection();
        if (body.code === 'ANDROID_XML_REFERENCE_REJECTED' && typeof payload['xml'] === 'string') return new AndroidXmlReferenceRejection();
        if (body.code === 'ANDROID_XML_APOSTROPHE_REJECTED' && typeof payload['xml'] === 'string') return new AndroidXmlApostropheRejection();
        if (body.code === 'ANDROID_XML_NAMESPACE_REJECTED' && typeof payload['xml'] === 'string') return new AndroidXmlNamespaceRejection();
        if (body.code === 'ANDROID_XML_CATALOG_REJECTED' && typeof payload['xml'] === 'string') return new AndroidXmlCatalogRejection();
        if (body.code === 'ARB_LOCALE_REJECTED' && typeof payload['arb'] === 'string') return new ArbLocaleRejection();
        if (body.code === 'ARB_CATALOG_REJECTED' && typeof payload['arb'] === 'string') return new ArbCatalogRejection();
        if (body.code === 'CSV_CATALOG_REJECTED' && typeof payload['csv'] === 'string') return new CsvCatalogRejection();
        if (body.code === 'PROPERTIES_CATALOG_REJECTED' && typeof payload['properties'] === 'string') return new PropertiesCatalogRejection();
        if (body.code === 'QT_CATALOG_REJECTED' && typeof payload['qt'] === 'string') return new QtCatalogRejection();
        if (body.code === 'PHP_CATALOG_REJECTED' && typeof payload['php'] === 'string') return new PhpCatalogRejection();
        if (body.code === 'PLIST_CATALOG_REJECTED' && typeof payload['plist'] === 'string') return new PlistCatalogRejection();
        if (body.code === 'GETTEXT_CHARSET_REJECTED' && (typeof payload['po'] === 'string' || typeof payload['pot'] === 'string')) return new GettextCharsetRejection();
        if (body.code === 'GETTEXT_CATALOG_REJECTED' && (typeof payload['po'] === 'string' || typeof payload['pot'] === 'string')) return new GettextCatalogRejection();
        if (body.code === 'PO_PLURAL_REJECTED' && typeof payload['po'] === 'string') return new PoPluralRejection();
        if (body.code === 'XML_IMPORT_CHARACTERS_REJECTED' && xmlImportFields.some(field => typeof payload[field] === 'string')) return new XmlImportCharacterRejection();
        if (body.code === 'JSON_IMPORT_DEPTH_EXCEEDED' && isImportEntries(payload['entries'])) return new JsonImportDepthRejection();
        if (body.code === 'JSON_IMPORT_KEY_COLLISION' && isImportEntries(payload['entries'])) return new JsonImportKeyCollision();
        if (body.code === 'IMPORT_TEXT_REJECTED' && (isImportEntries(payload['entries']) ||
          textImportFields.some(field => typeof payload[field] === 'string'))) return new ImportTextRejection();
        return undefined;
      });
  }
  runQa(projectId: string, locale?: string, branch?: string) {
    const query=new URLSearchParams();if(locale)query.set('locale',locale);if(branch)query.set('branch',branch);
    return this.request<{ issues: QaIssue[] }>(`/projects/${projectId}/qa${query.size ? '?'+query.toString() : ''}`);
  }
  listGlossary(projectId: string) {
    return this.request<GlossaryTermItem[]>(`/projects/${projectId}/glossary`);
  }
  createGlossaryTerm(projectId: string, input: { term: string; notes?: string; doNotTranslate?: boolean; translations?: Record<string, string> }) {
    return this.request<GlossaryTermItem>(`/projects/${projectId}/glossary`, { method: 'POST', body: JSON.stringify(input) });
  }
  updateGlossaryTerm(projectId: string, termId: string, input: Record<string, unknown>) {
    return this.request<GlossaryTermItem>(`/projects/${projectId}/glossary/${termId}`, { method: 'PATCH', body: JSON.stringify(input) });
  }
  deleteGlossaryTerm(projectId: string, termId: string) {
    return this.request<{ removed: string }>(`/projects/${projectId}/glossary/${termId}`, { method: 'DELETE' });
  }
  listTasks(projectId: string, status?: string, mine?: boolean) {
    const q = [status ? `status=${status}` : '', mine ? 'assignee=me' : ''].filter(Boolean).join('&');
    return this.request<TaskItem[]>(`/projects/${projectId}/tasks${q ? `?${q}` : ''}`);
  }
  createTask(projectId: string, input: { title: string; description?: string; dueDate?: string; assigneeId?: string; assigneeGroupId?: string; dependsOnId?: string; lockKeys?: boolean; keyIds?: string[] }) {
    return this.request<TaskItem>(`/projects/${projectId}/tasks`, { method: 'POST', body: JSON.stringify(input) });
  }
  updateTask(projectId: string, taskId: string, input: Record<string, unknown>) {
    return this.request<TaskItem>(`/projects/${projectId}/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(input) });
  }
  deleteTask(projectId: string, taskId: string) {
    return this.request<{ removed: string }>(`/projects/${projectId}/tasks/${taskId}`, { method: 'DELETE' });
  }
  listScreenshots(projectId: string, keyId: string) {
    return this.request<ScreenshotMeta[]>(`/projects/${projectId}/keys/${keyId}/screenshots`);
  }
  uploadScreenshot(projectId: string, keyId: string, file: File) {
    const form = new FormData();
    form.append('file', file);
    return this.raw<ScreenshotMeta>(`/projects/${projectId}/keys/${keyId}/screenshots`, { method: 'POST', body: form });
  }
  deleteScreenshot(projectId: string, keyId: string, screenshotId: string) {
    return this.request<{ removed: string }>(`/projects/${projectId}/keys/${keyId}/screenshots/${screenshotId}`, { method: 'DELETE' });
  }
  async screenshotUrl(projectId: string, keyId: string, screenshotId: string): Promise<string> {
    const headers: Record<string, string> = {};
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    const res = await fetch(`${this.base}/projects/${projectId}/keys/${keyId}/screenshots/${screenshotId}`, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return URL.createObjectURL(await res.blob());
  }
  listComments(projectId: string, keyId: string, locale?: string) {
    const q = locale ? `?locale=${encodeURIComponent(locale)}` : '';
    return this.request<CommentEntry[]>(`/projects/${projectId}/keys/${keyId}/comments${q}`);
  }
  addComment(projectId: string, keyId: string, body: string, locale?: string, parentId?: string) {
    return this.request<CommentEntry>(`/projects/${projectId}/keys/${keyId}/comments`, {
      method: 'POST', body: JSON.stringify({ body, ...(locale ? { locale } : {}), ...(parentId ? { parentId } : {}) }),
    });
  }
  getQuality(projectId: string, branch?: string) {
    const q = branch ? `?branch=${encodeURIComponent(branch)}` : '';
    return this.request<QualityReport>(`/projects/${projectId}/reports/quality${q}`);
  }
  getUsage(projectId: string, days?: number) {
    const q = days ? `?days=${days}` : '';
    return this.request<UsageReport>(`/projects/${projectId}/reports/usage${q}`);
  }
  getTaskReport(projectId: string) {
    return this.request<TaskReport>(`/projects/${projectId}/reports/tasks`);
  }
  deleteComment(projectId: string, keyId: string, commentId: string) {
    return this.request<{ removed: string }>(`/projects/${projectId}/keys/${keyId}/comments/${commentId}`, { method: 'DELETE' });
  }
  setTags(projectId: string, keyId: string, tags: string[]) {
    return this.request<Key>(`/projects/${projectId}/keys/${keyId}/tags`, {
      method: 'PATCH', body: JSON.stringify({ tags }),
    });
  }
  createKey(projectId: string, input: { name: string; description?: string; branch?: string; maxLength?: number; isPlural?: boolean }) {
    return this.request<Key>(`/projects/${projectId}/keys`, { method: 'POST', body: JSON.stringify(input) });
  }
  deleteKey(projectId: string, keyId: string) {
    return this.request<{ removed: string }>(`/projects/${projectId}/keys/${keyId}`, { method: 'DELETE' });
  }
  upsertTranslation(projectId: string, keyId: string, locale: string, value: string, pluralForms?: Record<string, string>, expectedVersion?: number, expectedRowId?: string) {
    return this.request<Translation>(`/projects/${projectId}/keys/${keyId}/translations`, {
      method: 'PUT', body: JSON.stringify({ locale, value, ...(pluralForms !== undefined ? { pluralForms } : {}), ...(expectedVersion !== undefined ? { expectedVersion } : {}), ...(expectedRowId !== undefined ? { expectedRowId } : {}) }),
    });
  }
  bulkSetStatus(projectId: string, input: { locale: string; status: string; from?: string; search?: string; tag?: string; branch?: string; dryRun?: boolean; notChangedSince?: string }) {
    return this.request<{ matched: number; updated: number; previewAt: string | null }>(`/projects/${projectId}/review/bulk-status`, { method: 'POST', body: JSON.stringify(input) });
  }
  setStatus(projectId: string, keyId: string, locale: string, status: TranslationStatus, expectedVersion?: number, expectedRowId?: string) {
    return this.request<Translation>(`/projects/${projectId}/keys/${keyId}/translations/${locale}/status`, {
      method: 'PATCH', body: JSON.stringify({ status, ...(expectedVersion !== undefined ? { expectedVersion } : {}), ...(expectedRowId !== undefined ? { expectedRowId } : {}) }),
    });
  }
  getHistory(projectId: string, keyId: string, locale: string) {
    return this.request<HistoryEntry[]>(`/projects/${projectId}/keys/${keyId}/translations/${locale}/history`);
  }
  exportJson(projectId: string, locale: string, branch?: string) {
    return this.request<Record<string, unknown>>(`/projects/${projectId}/export/${locale}${branch ? `?branch=${encodeURIComponent(branch)}` : ''}`);
  }
  importJson(projectId: string, locale: string, entries: Record<string, unknown>) {
    return this.request<{ keysCreated: number; translationsUpserted: number }>(
      `/projects/${projectId}/import/${locale}`,
      { method: 'POST', body: JSON.stringify({ locale, entries }) },
    );
  }
}
