import { DatePipe } from '@angular/common';
import { Component, computed, Inject, LOCALE_ID, OnDestroy, OnInit, Optional, signal, WritableSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { hintsForTarget, GlossaryHint } from '../glossary-match';
import { detectImportFormat, IoFormat } from '../import-format';
import { hasDuplicateJsonNames } from '../json-object-names';
import { mergeFormsForSave, pluralCategories } from '../plural-forms';
import { AndroidXmlApostropheRejection, AndroidXmlCatalogRejection, AndroidXmlExportKeyNameError, AndroidXmlExportPositionalError, AndroidXmlNamespaceRejection, AndroidXmlReferenceRejection, ApiService, ArbCatalogRejection, ArbLocaleRejection, ArbReservedKeyExportError, BranchInfo, CsvCatalogRejection, ExportRepresentationError, ExportRequestError, GettextCatalogRejection, GettextCharsetRejection, ImportTextRejection, IosStringsCatalogRejection, IosStringsdictCatalogRejection, JsonImportDepthRejection, JsonImportKeyCollision, PoPluralRejection, PotTemplateRejection, PhpCatalogRejection, PlistCatalogRejection, PropertiesCatalogRejection, QtCatalogRejection, ResxCatalogRejection, ResxWhitespaceModeRejection, ScreenshotMeta, TmSuggestion, GlossaryTermItem, CommentEntry, HistoryEntry, Key, Project, TranslationStatus, Xliff20ExportKeyNameError, XliffCatalogRejection, XliffEquivalenceModeRejection, XliffTargetLocaleMismatch, XliffWhitespaceModeRejection, XmlImportCharacterRejection, YamlCatalogRejection, YamlDirectiveRejection } from '../api.service';

interface ImportScope { generation: number; keysGeneration: number; branch: string; locale: string; format: IoFormat; }

interface CellState {
  value: string; saved: string;
  // Per-CLDR-category text for plural keys; {} for plain keys.
  forms: Record<string, string>; savedForms: Record<string, string>;
  version?: number; rowId?: string; needsReload?: boolean; reviewing?: boolean;
  status: 'idle' | 'saving' | 'saved' | 'error';
  errorMsg: string;
  review: TranslationStatus;
  // MT provenance of the saved value; null after any human save.
  mtScore: number | null; mtProvider: string | null;
}

@Component({
  selector: 'ol-editor',
  styles: [`.notice.import-warning { color: #854d0e; }
    .grid tr[data-linked-qa-key]:focus, .grid td[data-linked-qa-locale]:focus, .grid [data-linked-qa-category]:focus { outline:2px solid #2563eb; outline-offset:-2px; }
    .plural-field:has([name=pluralLengthGuidance]) { flex-wrap:wrap; }
  .plural-field [name=pluralLengthGuidance] { flex-basis:100%; }
  .length-guidance { white-space:normal; overflow-wrap:anywhere; margin:.3rem 0; }
  .key-create { display:grid; grid-template-columns:minmax(8rem,1fr) minmax(10rem,2fr) minmax(8rem,1fr) auto; gap:.5rem; align-items:start; }
  .key-create label { min-width:0; }
  .key-create .plural-create { grid-column:1/-1; grid-row:3; display:flex; gap:.5rem; align-items:center; }
  .key-create .plural-create input { width:auto; }
  .key-create input,.key-create textarea { width:100%; box-sizing:border-box; }
  .key-create [name=newKeyDescriptionScope] { grid-column:1/-1; grid-row:2; }
  .key-create button { grid-column:4; grid-row:1; justify-self:start; }
  @media(max-width:760px) { .key-create { grid-template-columns:minmax(0,1fr); } .key-create button,.key-create [name=newKeyDescriptionScope],.key-create .plural-create { grid-column:1; grid-row:auto; } }
  [name=newKeyDescriptionRules],[name=newKeyDescriptionInvalid] { display:block; margin-top:.3rem; }
  .key-description { white-space:pre-wrap; overflow-wrap:anywhere; margin:.4rem 0; }
  .collapsed-grid-scope { overflow-wrap:anywhere; }
  .comment-form { flex-wrap:wrap; }
  .comment-form input { min-width:0; }
  .comment-rules { flex-basis:100%; white-space:normal; overflow-wrap:anywhere; margin:.3rem 0; }
  .tag-rules { flex-basis:100%; white-space:normal; overflow-wrap:anywhere; }
  .toolbar[hidden] { display:none; }
  .toolbar [name=branch] { max-width:100%; }
  .export-encoding { display:inline-flex; flex-wrap:wrap; align-items:center; gap:.35rem .5rem; max-width:100%; }
  .export-encoding select { max-width:100%; }
  .toolbar [name=newLocaleInvalid],.toolbar [name=newBranchInvalid] { flex-basis:100%; }
  .grid td.key { white-space: normal; max-width: 22rem; }
  @media (max-width: 760px) {
    .grid td.key { max-width: none; }
    .tags { display: flex; margin: .35rem 0; max-width: 100%; }
    .tag-edit { width: 100%; min-width: 0; flex: 1 1 100%; }
  }`],
  imports: [FormsModule, RouterLink],
  template: `
    <header class="bar">
      <a routerLink="/projects" class="back">&larr; Projects</a>
      <h1>{{ project()?.name ?? (projectError() ? 'Project unavailable' : 'Loading…') }}</h1>
      <a [routerLink]="['/projects', projectId, 'qa']" [queryParams]="qaBranchLink()" class="qa-link">QA</a>
      <a [routerLink]="['/projects', projectId, 'reports']" class="reports-link">Progress</a>
      <a [routerLink]="['/projects', projectId, 'glossary']" class="glossary-link">Glossary</a>
      <a [routerLink]="['/projects', projectId, 'tasks']" class="tasks-link">Tasks</a>
      <a [routerLink]="['/projects', projectId, 'activity']" class="activity-link">Activity</a>
      <a [routerLink]="['/projects', projectId, 'snapshots']" class="snapshots-link">Snapshots</a>
      <a [routerLink]="['/projects', projectId, 'sync']" class="sync-link">File sync preview</a>
      <a [routerLink]="['/projects', projectId, 'settings']" class="settings-link">Settings</a>
      <span class="muted">{{ keys().length }} keys</span>
    </header>
    <main>
      @if (projectLoading()) { <p class="muted" role="status" name="projectLoading">Loading project and branches.</p> }
      @else if (projectError()) { <p class="error" role="alert" name="projectError">Project unavailable. Check your access or connection, then retry.</p><button type="button" name="retryProject" (click)="loadProject()">Retry project</button> }
      @else if (linkedBranchUnavailable()) {
        <p class="error" role="alert" name="editorLinkedBranchUnavailable">The linked branch is unavailable. No other branch was opened.</p>
        <a [routerLink]="['/projects',projectId,'qa']">Choose a branch in QA</a>
        <button type="button" (click)="loadProject()">Retry linked branch</button>
      }
      @if (project(); as p) {
        @if (linkedQaScopeReady()) {
          @if (linkedQaKey(); as key) {
            <p class="muted">QA finding for <code>{{key.name}}</code> on branch {{branch()}}.
              @if (linkedQaLocale(); as locale) {
                @if (linkedQaCategory(); as category) {
                  <button type="button" name="jumpToQaLinkedKey" (mousedown)="$event.preventDefault()" (click)="jumpToQaKey(keyGrid)">Go to {{locale}} {{category}} form</button>
                } @else if (!hasLinkedQaCategory()) {
                  <button type="button" name="jumpToQaLinkedKey" (mousedown)="$event.preventDefault()" (click)="jumpToQaKey(keyGrid)">Go to {{locale}} translation</button>
                }

              } @else if (!hasLinkedQaLocale() && !hasLinkedQaCategory()) {
                <button type="button" name="jumpToQaLinkedKey" (mousedown)="$event.preventDefault()" (click)="jumpToQaKey(keyGrid)">Go to key</button>
              }
            </p>
            @if (hasLinkedQaLocale() && !linkedQaLocale()) {
              <p class="muted" role="status" name="linkedQaLocaleUnavailable">The linked QA locale is not in the current grid. No other translation was selected.</p>
            }
            @if (hasLinkedQaCategory() && !linkedQaCategory() && (!hasLinkedQaLocale() || linkedQaLocale())) {
              <p class="muted" role="status" name="linkedQaCategoryUnavailable">The linked QA plural form is not in the current grid. No other form was selected.</p>
            }
          } @else {
            <p class="muted" role="status" name="linkedQaKeyUnavailable">The linked QA key is not in the current grid. No other key was selected.</p>
          }
        }
        <button type="button" name="toggleEditorTools" (mousedown)="$event.preventDefault()" [attr.aria-expanded]="editorToolsExpanded()" aria-controls="editorTools" (click)="toggleEditorTools()">{{editorToolsExpanded()?'Hide editor tools':'Show editor tools'}}</button>
        @if(!editorToolsExpanded()){<p class="muted" name="editorToolsCollapsed">Editor tools and their action feedback are hidden. Pending work can still finish. Show editor tools to check creation, import, export and branch feedback. Hiding tools does not save, cancel or discard work.</p>}
        @if(!editorToolsExpanded()){
          @if(loadedGridScope(); as scope){<p class="muted collapsed-grid-scope" name="collapsedGridScope">Last successful grid read: branch {{scope.branch}}; key search: {{scope.search===null?'any':scope.search}}; tag: {{scope.tag===null?'any':scope.tag}}; status: {{scope.status===null?'any':scope.status}}; status locale: {{scope.locale===null?'not applied':scope.locale}}. Read scope only, not save confirmation or current toolbar choices.</p>}
          @else{<p class="muted collapsed-grid-scope" name="collapsedGridScope">Last successful grid scope is unavailable. Show editor tools to check current choices; those choices do not identify retained values.</p>}
        }
        <section class="toolbar" id="editorTools" [hidden]="!editorToolsExpanded()">
          <select #branchPicker aria-label="Branch" [disabled]="!canSwitchBranch()" [attr.aria-describedby]="!canSwitchBranch()?'branchSwitchScope':null" [ngModel]="branch()" (ngModelChange)="pickBranch($event,branchPicker)" name="branch">
            @for (b of branches(); track b.id) { <option [value]="b.name">{{ b.name }}</option> }
          </select>
          @if(!canSwitchBranch()){<p class="muted" name="branchSwitchBlocked" id="branchSwitchScope">Branch switching unavailable. Save local translation drafts and wait for pending saves or reviews. For unconfirmed results, copy retained values before reloading. Other navigation and filters are not protected by this control.</p>}
          <form class="branch-form" (ngSubmit)="addBranch()">
            <input placeholder="new-empty-branch" aria-label="New branch name" [ngModel]="newBranch()" (ngModelChange)="newBranch.set($event)" name="newBranch" aria-describedby="newBranchRules" [attr.aria-invalid]="newBranch()!=='' && !validNewBranchName()" />
            <button type="submit" name="addBranch" [disabled]="!validNewBranchName() || branchCreating() || branchCreateUnknown()">{{ branchCreating() ? 'Creating branch...' : 'Add empty branch' }}</button>
          </form>
          <span class="muted" id="newBranchRules" name="newBranchRules">New branch name: 1-40 ASCII letters, digits, dot, dash or underscore; start with a letter or digit. Leading and trailing whitespace is ignored when creating. Invalid text is kept, not sent or truncated. Checks syntax only, not availability. New branches start empty.</span>
          @if(newBranch()!=='' && !validNewBranchName()){<span role="status" name="newBranchInvalid">Correct the branch name before creating.</span>}
          @if (branchCreateUnknown()) { <p class="error" role="alert" name="branchCreateUnknown">Branch creation could not be confirmed. Creation is paused. Check current branches before another create; this read does not retry creation, switch branches or reload translations.</p><button type="button" name="checkCurrentBranches" (mousedown)="$event.preventDefault()" [disabled]="branchListLoading() || branchCreating()" (click)="checkCurrentBranches()">Check current branches</button> }
          @if (branchListError()) { <span class="error" role="alert" name="branchListError">Branch list unavailable. A confirmed new branch may not appear yet.</span>@if (!branchCreateUnknown()) { <button type="button" name="retryEditorBranches" (mousedown)="$event.preventDefault()" [disabled]="!branchRetryReady()" (click)="retryBranches()">Retry branch list</button> } }
          @if (branch() !== 'main') {
            <button name="previewMerge" [disabled]="mergePreviewLoading() || mergePending()" (click)="mergeIntoMain()">{{ mergePreviewLoading() ? 'Loading merge preview...' : 'Merge ' + branch() + ' into main' }}</button>
          }
          <button type="button" name="findSavedText" (mousedown)="$event.preventDefault()" [disabled]="!canOpenSavedSearch()" (click)="openSavedSearch()" [attr.aria-describedby]="!canOpenSavedSearch()?'savedSearchDepartureScope':null">Find saved text</button>
          @if(!canOpenSavedSearch()){<span class="muted" name="savedSearchDepartureBlocked" id="savedSearchDepartureScope">Find saved text unavailable. Save local translation drafts and wait for pending work. If a result is unconfirmed, copy retained values before reloading. Other navigation is not protected by this action.</span>}
          <input #keyNameFilter class="search" placeholder="Search keys" aria-label="Search keys" [disabled]="!canChangeKeyFilters()" [attr.aria-describedby]="!canChangeKeyFilters()?'keyFiltersScope':null" [ngModel]="search()" (ngModelChange)="pickKeyFilter('search',$event,keyNameFilter)" />
          <input #keyTagFilter class="tag-filter" placeholder="tag" aria-label="Filter by tag" [disabled]="!canChangeKeyFilters()" [attr.aria-describedby]="!canChangeKeyFilters()?'keyFiltersScope':null" [ngModel]="filterTag()" (ngModelChange)="pickKeyFilter('filterTag',$event,keyTagFilter)" />
          <select #keyStatusFilter aria-label="Filter by review status" [disabled]="!canChangeKeyFilters()" [attr.aria-describedby]="!canChangeKeyFilters()?'keyFiltersScope':null" [ngModel]="filterStatus()" (ngModelChange)="pickKeyFilter('filterStatus',$event,keyStatusFilter)">
            <option value="">all statuses</option>
            @for (st of statuses; track st) { <option [value]="st">{{ st.toLowerCase() }}</option> }
          </select>
          @if(!canChangeKeyFilters()){<p class="muted" name="keyFiltersBlocked" id="keyFiltersScope">Key filters are paused. Save local translation drafts and wait for pending saves or reviews. For unconfirmed results, copy retained values before reloading. Other navigation and explicit reload are not protected by these filters.</p>}
          @if (filterStatus()) {
            <span class="review-queue">
              queue: {{ ioLocale() }}
              <select aria-label="Bulk set status" [ngModel]="bulkStatus()" (ngModelChange)="bulkStatus.set($event)" name="bulkStatus">
                @for (st of statuses; track st) { <option [value]="st">{{ st.toLowerCase() }}</option> }
              </select>
              <button name="bulkMark" [disabled]="!canBulkReview() || bulkReviewPending()" (click)="bulkMark()">{{ bulkReviewPending() ? 'Reviewing...' : 'Mark all' }}</button>
              @if (!canBulkReview()) { <span name="bulkReviewBlocked" class="muted">Bulk review unavailable. Save local drafts and wait for pending work, or copy retained values before reloading an unconfirmed result.</span> }
            </span>
          }
          <form class="inline key-create" (ngSubmit)="addKey()">
            <input placeholder="new.key.name" aria-label="New key name" [ngModel]="newKey()" (ngModelChange)="newKey.set($event)" name="newKey" required aria-describedby="newKeyNameRules" [attr.aria-invalid]="newKey()!=='' && !validNewKeyName()" />
            <label>Key description (optional)<textarea rows="2" name="newKeyDescription" aria-label="New key description" aria-describedby="newKeyDescriptionRules" [attr.aria-invalid]="!validNewKeyDescription()" [ngModel]="newKeyDescription()" (ngModelChange)="newKeyDescription.set($event)"></textarea></label>
            <label>Maximum length (optional)<input type="text" inputmode="numeric" name="newKeyMaxLength" aria-label="New key maximum length" [ngModel]="newKeyMaxLength()" (ngModelChange)="newKeyMaxLength.set($event)" /><span class="muted" name="newKeyMaxLengthScope">Blank means no limit. Otherwise use whole digits from 1 to 2147483647. UTF-16 code units, checked by QA, not a typing or save blocker. Submitted with this new key only.</span></label>
            <label class="plural-create"><input type="checkbox" name="newKeyPlural" [ngModel]="newKeyPlural()" (ngModelChange)="newKeyPlural.set($event)" />Plural key (show locale-specific plural forms). This chooses the new key type, not an existing-key conversion or automatic translation.</label>
            <span class="muted" name="newKeyDescriptionScope"><span id="newKeyNameRules" name="newKeyNameRules">Key name: 1-200 ASCII letters, digits, dot, dash or underscore. No spaces. Invalid text is kept, not sent or rewritten.</span>@if(newKey()!=='' && !validNewKeyName()){<span role="status" name="newKeyNameInvalid"> Correct the key name before adding.</span>} <span id="newKeyDescriptionRules" name="newKeyDescriptionRules">Key description: optional, up to 2,000 characters using the API count. Whitespace is kept; text is not truncated or automatically saved. Submitted with this new key only, not an edit to an existing key.</span>@if(!validNewKeyDescription()){<span role="status" name="newKeyDescriptionInvalid"> Correct this description before adding. Invalid text is kept and not sent.</span>}</span>
            <button type="submit" name="addKey" [disabled]="!validNewKeyName() || keyCreating() || keyCreateError() || !validNewKeyDescription() || parsedNewKeyMaxLength() === null">{{ keyCreating() ? 'Creating key...' : 'Add key' }}</button>
          </form>
          @if (keyCreateError()) { <span class="error" name="keyCreateError" role="alert">Key creation could not be confirmed on branch "{{ keyCreateBranch() }}". Creation is paused. Copy retained translation values, then read that branch without key filters before another create. A read does not retry creation or prove that a missing key was never created.</span><button type="button" name="reloadAfterKeyCreate" (mousedown)="$event.preventDefault()" [disabled]="!keyCreateRecoveryReady()" (click)="prepareKeyCreateReload()">Review retained values before reload</button> }
          <form class="inline" (ngSubmit)="addLocale()">
            <input placeholder="locale (e.g. fr)" aria-label="New locale code" [ngModel]="newLocale()" (ngModelChange)="newLocale.set($event)" name="newLocale" required aria-describedby="newLocaleRules" [attr.aria-invalid]="newLocale()!=='' && !validNewLocaleCode()" />
            <button type="submit" name="addLocale" [disabled]="!validNewLocaleCode() || localeCreating() || localeCreateError()">{{ localeCreating() ? 'Adding locale...' : 'Add locale' }}</button>
          </form>
          <span class="muted" id="newLocaleRules" name="newLocaleRules">Locale code: 2-3 lowercase letters, optionally followed by dash-separated groups of 2-8 letters or digits (for example en, pt-BR, zh-Hant-HK). Leading and trailing whitespace is ignored when adding; other text is not rewritten. This checks API syntax, not a language registry or availability.</span>
          @if(newLocale()!=='' && !validNewLocaleCode()){<span role="status" name="newLocaleInvalid">Correct the locale code before adding.</span>}
          @if (localeCreateError()) { <span class="error" role="alert" name="localeCreateError">Locale addition could not be confirmed. Additions are paused. Check current locale codes before another addition; this read does not retry addition, reload translations or replace editor columns.</span><button type="button" name="checkCurrentLocales" (mousedown)="$event.preventDefault()" [disabled]="!localeRecoveryReady()" (click)="checkCurrentLocales()">Check current locale codes</button> }
          @if (localeRecoveryLoading()) { <p class="muted" role="status" name="localeRecoveryLoading">Reading current locale codes...</p> }
          @if (localeRecoveryError()) { <p class="error" role="alert" name="localeRecoveryError">Current locale codes unavailable. Additions remain paused; retry this read.</p> }
          @if (localeRecoveryCodes(); as codes) { <p class="muted" name="localeRecoveryCodes">Locale codes from the last check: {{ codes.join(', ') || '(none returned)' }}. Editor columns and local values were kept and may differ. This is not automatic refresh or confirmation of which request added a locale.</p> }
          <select [ngModel]="ioFormat()" (ngModelChange)="onFormatPick($event)" name="ioFormat" aria-label="Import/export format">
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
            <option value="android">Android XML</option>
            <option value="po">PO (gettext)</option>
            <option value="pot">POT (gettext template)</option>
            <option value="xliff">XLIFF</option>
            <option value="resx">RESX (.NET)</option>
            <option value="properties">Java properties</option>
            <option value="qt">Qt Linguist .ts</option>
            <option value="php">PHP array</option>
            <option value="plist">Apple plist</option>
            <option value="arb">ARB (Flutter)</option>
            <option value="yaml">YAML</option>
            <option value="xcstrings">Apple .xcstrings</option>
            <option value="ini">PHP .ini</option>
            <option value="js">JavaScript</option>
            <option value="srt">SubRip (.srt)</option>
            <option value="stf">Salesforce Translation (.stf)</option>
            <option value="reactnative">React Native (i18n .js)</option>
            <option value="ios">iOS strings</option>
            <option value="stringsdict">iOS .stringsdict (plurals)</option>
          </select>
          @if (ioFormat() === 'properties') {
            <label class="export-encoding">Properties export encoding
              <select name="propertiesEncoding" [ngModel]="propertiesEncoding()" (ngModelChange)="onPropertiesEncodingPick($event)">
                <option value="utf8">UTF-8 (default)</option>
                <option value="ascii">ASCII (Java escapes)</option>
              </select>
            </label>
          }
          @if (ioFormat() === 'csv') {
            <label class="export-encoding">CSV export mode
              <select name="csvExportMode" [ngModel]="csvExportMode()" (ngModelChange)="onCsvModePick($event)" aria-describedby="csvExportGuidance">
                <option value="safe">Spreadsheet-safe (default)</option>
                <option value="raw">Raw (lossless interchange)</option>
              </select>
            </label>
          }
          @if (ioFormat() === 'csv' && csvExportMode() === 'raw') {
            <div class="csv-note" name="csvRawWarning" id="csvExportGuidance" role="status"><strong>Do not open raw CSV in a spreadsheet.</strong> Raw files are for interchange. A spreadsheet may interpret some saved values as formulas.</div>
          }
          @if (ioFormat() === 'xliff') {
            <label class="export-encoding">XLIFF version
              <select name="xliffExportVersion" [ngModel]="xliffVersion()" (ngModelChange)="onXliffVersionPick($event)" aria-describedby="xliffVersionGuidance">
                <option value="1.2">1.2 (default)</option>
                <option value="2.0">2.0</option>
              </select>
            </label>
          }
          <button name="exportFile" (mousedown)="$event.preventDefault()" [disabled]="exportPending()" (click)="exportFile()">Export {{ formatLabel() }}</button>
          @if (ioFormat() === 'xliff' && ioLocale() !== p.baseLocale) {
            <button type="button" name="exportXliffHandoff" aria-describedby="xliffHandoffGuidance" (mousedown)="$event.preventDefault()" [disabled]="exportPending()" (click)="exportXliffHandoffFile()">Export XLIFF for translation</button>
            <span class="muted csv-note" id="xliffHandoffGuidance">Includes saved base text for keys without a translation in {{ ioLocale() }}. Those entries have no target, so reimporting them unchanged won't erase a saved translation. Regular XLIFF and ZIP exports omit entries without a saved target.</span>
          }
          <button name="exportBundle" (mousedown)="$event.preventDefault()" [disabled]="exportPending()" (click)="exportBundleFile()" title="Download every locale as one zip in the selected format">Export all (.zip)</button>
          <button name="exportTmx" (mousedown)="$event.preventDefault()" [disabled]="exportPending()" (click)="exportTmxFile()" title="Download the translation memory for the selected locale as TMX 1.4 (export-only)">Export TM (TMX)</button>
          <label class="import">Import {{ formatLabel() }} <input type="file" name="importFile" [disabled]="importPending()" accept=".json,.csv,.xml,.strings,.stringsdict,.xcstrings,.po,.pot,.xlf,.xliff,.properties,.ini,.js,.srt,.stf,.arb,.yaml,.yml,.resx" (change)="importFile($event)" hidden /></label>
          <label class="import">Preview import <input type="file" name="previewFile" [disabled]="importPending()" accept=".json,.csv,.xml,.strings,.stringsdict,.xcstrings,.po,.pot,.xlf,.xliff,.properties,.ini,.js,.srt,.stf,.arb,.yaml,.yml,.resx" (change)="previewFile($event)" hidden /></label>
          <label class="import" title="Upload a store-only zip from Export all (.zip); compressed zips from other tools are rejected. Each locale imports independently: skipped entries and failed locales are reported, not rolled back.">Import bundle (.zip) <input type="file" name="bundleFile" [disabled]="importPending()" accept=".zip" (change)="bundleFile($event)" hidden /></label>
          <div class="muted csv-note">.zip bundles: store-only archives from Export all (.zip) only - compressed zips are rejected. Each locale imports independently; skipped entries and failed locales are reported, not rolled back.</div>
          @if (ioFormat() === 'csv' && csvExportMode() === 'safe') {
            <div class="muted csv-note" id="csvExportGuidance">Spreadsheet-safe CSV adds protective prefixes to formula-like values. Reimporting it keeps those prefixes. Choose Raw for lossless interchange.</div>
          }
          @if (ioFormat() === 'xliff') {
            <div class="muted csv-note" name="xliffWhitespaceGuidance">XLIFF 1.2 asks translation tools to keep spaces, tabs, and line breaks in saved text.</div>
            <div class="muted csv-note" id="xliffVersionGuidance">The version applies to single-file exports. ZIP exports always use XLIFF 1.2.</div>
          }
          @if (ioFormat() === 'yaml') {
            <p class="muted csv-note" id="yamlImportGuidance">YAML imports one map of text values. Use <code>|</code> to keep line breaks or <code>&gt;</code> to join wrapped lines. If the file has a locale at the top, select that same locale below.</p>
          }
          @if (ioFormat() === 'ios') {
            <p class="muted csv-note" id="iosStringsImportGuidance">Use a semicolon after every iOS .strings entry. Quote text with spaces, and use <code>\\n</code> for a line break inside quotes.</p>
          }
          @if (ioFormat() === 'xcstrings') {
            <p class="muted csv-note" id="xcstringsImportGuidance">An Apple .xcstrings catalog imports the selected locale only: a string the catalog has no localization for is skipped, not blanked. Export writes one catalog for the selected locale, with plural keys as variations.plural.</p>
          }
          <div class="muted csv-note">Exports contain saved server values only, not unsaved local drafts. TMX exports project translation memory for the selected locale, not just this branch.</div>
          @if (exportPending()) { <span role="status" name="exportPending">Export request pending. Changing branch, locale, format or export options discards its download, not the request already sent.</span> }
          @if (exportError()) { <span class="error" role="alert" name="exportError">{{ exportErrorMessage() }}</span> }
          @if (exportNotice()) { <span role="status" name="exportNotice">{{ exportNotice() }}</span> }
          @if (importPending()) { <span role="status" name="importPending">Import request pending. Changing scope does not cancel a request already sent.</span> }
          @if (importConflict(); as c) {
            <div class="import-conflict" role="alert">
              <span>{{ c.filename }} has a .{{ c.ext }} extension, which usually means {{ labelFor(c.detected) }}, but the format is set to {{ labelFor(c.current) }}. Nothing was imported yet.</span>
              <button type="button" (click)="resolveImportConflict(true)">{{ c.dryRun ? 'Preview as' : 'Import as' }} {{ labelFor(c.detected) }}</button>
              <button type="button" (click)="resolveImportConflict(false)">{{ c.dryRun ? 'Preview as' : 'Keep' }} {{ labelFor(c.current) }}</button>
              <button type="button" (click)="cancelImportPick()">Cancel</button>
            </div>
          }
          <select [ngModel]="ioLocale()" (ngModelChange)="onIoLocalePick($event)" name="ioLocale" aria-label="Import/export locale">
            @for (l of p.locales; track l.code) { <option [value]="l.code">{{ l.code }}</option> }
          </select>
        </section>
        @if (notice()) { <p class="notice" role="status" [class.import-warning]="notice() === importWarningNotice()">{{ notice() }}</p> }
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        @if (keysLoading()) { <p class="muted" role="status" name="keysLoading">Loading keys. The previous grid may remain below, read-only until the current read succeeds.</p> }
        @else if (keysError()) { <p class="error" role="alert" name="keysError">Keys unavailable. The previous grid may remain below, read-only. Retry replaces it with the current server result; keep any unsaved work first.</p><button type="button" name="retryKeys" (click)="reload()">Retry keys</button>
        }
          @if (retainedDownloadReady()) { <details><summary name="localGridBackupToggle" (mousedown)="$event.preventDefault()">Copy or download local grid values before leaving or reloading</summary><p class="muted">Local displayed values only, not confirmed saved data or an import file. Includes plural forms. Select and copy this text before leaving or reloading. Pending work may still finish; this copy does not wait for it.</p>@if(loadedGridScope(); as scope){<p class="muted" name="localBackupLoadedScope">Last successful grid read: branch {{scope.branch}}; key search: {{scope.search===null?'any':scope.search}}; tag: {{scope.tag===null?'any':scope.tag}}; status: {{scope.status===null?'any':scope.status}}; status locale: {{scope.locale===null?'not applied':scope.locale}}. This can differ from current toolbar choices and does not confirm these local values were saved.</p>}@else{<p class="muted" name="localBackupLoadedScope">Last successful grid scope is unavailable. Do not infer its branch or filters from the current toolbar.</p>}<textarea name="retainedKeyDrafts" aria-label="Retained grid values" readonly rows="8" style="width:100%;box-sizing:border-box" [value]="retainedGridValues()"></textarea><button type="button" name="downloadRetainedGrid" (mousedown)="$event.preventDefault()" [disabled]="!retainedDownloadReady()" (click)="downloadRetainedGrid()">Download retained values (.json)</button><p class="muted" name="retainedDownloadScope">Local backup of this retained grid only, including plural forms and the last successful read scope (schema version 2; null scope is unavailable). Not confirmed saved data, not all project keys and not an import file. May contain private translation text; it is not uploaded or shared.</p>@if (retainedDownloadNotice()) { <p role="status" name="retainedDownloadNotice">{{ retainedDownloadNotice() }}</p> }</details> }
        @if (!keysLoading() && !keysError() && keys().length === 0) {
          @if (hasKeyFilters()) {
            <p class="muted empty" name="filteredKeysEmpty">No keys match the current filters on branch {{ branch() }}. Other keys may still exist.</p>
            <button type="button" name="clearKeyFilters" [disabled]="!canChangeKeyFilters()" (click)="clearKeyFilters()">Clear key filters</button>
          } @else {
            <p class="muted empty" name="branchKeysEmpty">No keys on branch {{ branch() }}. Add one above - for example <code>home.title</code>.</p>
          }
        }
        @for (k of keys(); track k.id) {
          @if (keyDeleteErrorFor().includes(k.id)) { <p class="error" role="alert" name="keyDeleteError">Deletion of key "{{ k.name }}" could not be confirmed. Deletion stays paused. Copy retained translation values before reading current keys; this does not retry deletion.</p><button type="button" name="reloadAfterKeyDelete" (mousedown)="$event.preventDefault()" [disabled]="!keyDeleteRecoveryReady(k)" (click)="prepareKeyDeleteReload(k)">Review retained values before reload</button> }
        }
        <table #keyGrid class="grid" [attr.inert]="keysLoading() || keysError() ? '' : null" [attr.aria-busy]="keysLoading()">
          <thead><tr><th scope="col">Key</th>@for (l of p.locales; track l.code) { <th scope="col">{{ l.code }}</th> }<th scope="col">Actions</th></tr></thead>
          <tbody>
            @for (k of keys(); track k.id) {
              <tr [attr.inert]="keyDeleting().includes(k.id) ? '' : null"
                [attr.data-linked-qa-key]="linkedQaKey()?.id === k.id ? k.id : null"
                [attr.tabindex]="linkedQaKey()?.id === k.id && !hasLinkedQaLocale() ? -1 : null">
                <td class="key"><code>{{ k.name }}</code>
                  @if(k.description){<details name="keyDescription"><summary name="keyDescriptionToggle" (mousedown)="$event.preventDefault()">Key description</summary><p class="key-description" name="keyDescriptionText">{{k.description}}</p><p class="muted" name="keyDescriptionScope">Context from the loaded key read, not a fresh read or translation save confirmation. Reloading keys replaces the grid and can discard local work.</p></details>}
                  <span class="tags">
                    @for (t of k.tags; track t) { <span class="tag-chip">{{ t }}</span> }
                    @if (tagEditFor() === k.id) {
                      <input class="tag-edit" aria-label="Edit tags (comma separated)" title="Enter or leave this field to save valid tags; Escape cancels without saving" [attr.aria-describedby]="'tagRules-'+k.id" [attr.aria-invalid]="!validTagDraft()" [disabled]="tagsSaving().includes(k.id) || tagsErrorFor().includes(k.id)"
                        [ngModel]="tagDraft()" (ngModelChange)="tagDraft.set($event)"
                        (blur)="saveTags(k)" (keydown.enter)="saveTags(k)" (keydown.escape)="$event.preventDefault(); cancelTagEdit(k)" />
                      <span class="muted tag-rules" name="tagRules" [id]="'tagRules-'+k.id">Comma-separated tags: at most 20 nonempty entries, up to 40 characters per tag using the API count. Outer whitespace is trimmed and empty entries ignored before sending. Duplicates count toward 20; the server merges duplicates. Enter or leave this field to save valid tags; Escape or Cancel discards this edit.</span>
                      @if(!validTagDraft()){<span class="tag-rules" role="status" name="tagDraftInvalid">Too many tags or a tag is too long. Correct this draft before saving; invalid text is kept and not sent.</span>}
                      <button type="button" name="cancelTagEdit" title="Discard this local tag edit without saving" (mousedown)="$event.preventDefault()" [disabled]="!tagCancelReady(k)" (click)="cancelTagEdit(k)">Cancel tags (Esc)</button>
                    } @else {
                      <button class="tags-toggle" (mousedown)="$event.preventDefault()" [disabled]="!tagOpenReady(k)" (click)="openTagEdit(k)">tags</button>
                    }
                    @if (tagsSaving().includes(k.id)) { <span class="muted" role="status" name="tagsSaving">Saving tags...</span> }

                  </span>
                  <button class="history-toggle" [attr.aria-expanded]="historyFor() === k.id" (mousedown)="$event.preventDefault()" [disabled]="!historyToggleReady(k)"
                    (click)="toggleHistory(k)">history</button>
                  <button class="comments-toggle" [attr.aria-expanded]="commentsFor() === k.id" (mousedown)="$event.preventDefault()" [disabled]="!commentsToggleReady(k)"
                    (click)="toggleComments(k)">comments{{ k._count?.comments ? ' (' + k._count.comments + ')' : '' }}</button>
                  <button class="shots-toggle" [attr.aria-expanded]="shotsFor() === k.id" (mousedown)="$event.preventDefault()" [disabled]="!shotsToggleReady(k)"
                    (click)="toggleShots(k)">shots{{ k._count?.screenshots ? ' (' + k._count.screenshots + ')' : '' }}</button>@if (tagsErrorFor().includes(k.id)) { <p class="cell-error-reason" role="alert" name="tagsError" style="white-space:normal;max-width:18rem">Tag result unconfirmed. Editing is paused. Copy retained translation values before reloading current server tags.</p><button type="button" name="reloadAfterTags" [disabled]="tagsSaving().length > 0" (mousedown)="$event.preventDefault()" (click)="prepareTagsReload(k)">Review retained values before reload</button> }</td>
                @for (l of p.locales; track l.code) {
                  <td [attr.data-locale]="l.code"
                    [attr.data-linked-qa-locale]="linkedQaKey()?.id === k.id && linkedQaLocale() === l.code ? l.code : null"
                    [attr.tabindex]="linkedQaKey()?.id === k.id && linkedQaLocale() === l.code && !hasLinkedQaCategory() ? -1 : null">
                    <textarea rows="1" [attr.dir]="isRtl(l.code) ? 'rtl' : 'ltr'"
                      [ngModel]="cell(k.id, l.code)().value"
                      (ngModelChange)="edit(k, l.code, $event)"
                      (focus)="onCellFocus(k, l.code)"
                      (blur)="save(k, l.code)"
                      [attr.aria-label]="k.name + ' in ' + l.code"></textarea>
                    @if (loadedLengthLimit(k); as limit) { <p class="muted length-guidance" name="baseLengthGuidance">Local base value: {{cell(k.id,l.code)().value.length}} / {{limit}} UTF-16 code units.@if(cell(k.id,l.code)().value.length > limit){<span> Over loaded limit.</span>} Loaded key limit only, not fresh QA or save confirmation. Text is not truncated or blocked.</p> }
                    @if (k.isPlural) {
                      <div class="plural-forms">
                        @for (cat of pluralCategories(l.code); track cat) {
                          <label class="plural-field"
                            [attr.data-linked-qa-category]="linkedQaKey()?.id === k.id && linkedQaLocale() === l.code && linkedQaCategory() === cat ? cat : null"
                            [attr.tabindex]="linkedQaKey()?.id === k.id && linkedQaLocale() === l.code && linkedQaCategory() === cat ? -1 : null"><span class="plural-cat">{{ cat }}</span>
                            <input type="text" [attr.dir]="isRtl(l.code) ? 'rtl' : 'ltr'"
                              [ngModel]="cell(k.id, l.code)().forms[cat] ?? ''"
                              (ngModelChange)="editForm(k, l.code, cat, $event)"
                              (blur)="save(k, l.code)"
                              [attr.aria-label]="k.name + ' ' + cat + ' form in ' + l.code" />
                            @if (loadedLengthLimit(k); as limit) { <span class="muted length-guidance" name="pluralLengthGuidance">Local {{cat}} form: {{(cell(k.id,l.code)().forms[cat] ?? '').length}} / {{limit}} UTF-16 code units.@if((cell(k.id,l.code)().forms[cat] ?? '').length > limit){<span> Over loaded limit.</span>} Advisory only.</span> }
                          </label>
                        }
                      </div>
                    }
                    @if (suggestFor() === k.id + ':' + l.code && !tmError()) {
                      <button type="button" name="refreshTm" (mousedown)="$event.preventDefault()" [disabled]="!tmRefreshReady(k,l.code)" (click)="refreshTm(k,l.code)">Refresh memory</button>
                      <p class="muted" name="tmRefreshScope" style="white-space:normal">Refresh looks up memory for this locale and the current local source text only, returning at most three suggestions. It does not reload translations, apply a suggestion or save anything.</p>
                      @if (!tmLoading() && suggestions().length === 0) { <p class="muted" name="tmEmpty">No memory suggestions returned for this source and locale.</p> }
                    }
                    @if (suggestFor() === k.id + ':' + l.code && tmLoading()) { <p class="muted" role="status" name="tmLoading">Looking in translation memory...</p> }
                    @if (suggestFor() === k.id + ':' + l.code && tmError()) { <p class="error" role="alert" name="tmError">Translation memory unavailable.</p><button type="button" name="retryTm" (mousedown)="$event.preventDefault()" [disabled]="!tmRecoveryReady(k,l.code)" (click)="recoverTm(k,l.code)">Retry memory</button> }
                    @if (suggestFor() === k.id + ':' + l.code && suggestions().length > 0) {
                      @if (!canApplySuggestion(k, l.code)) { <p class="muted" name="tmApplyBlocked">Memory apply unavailable. Save local target drafts and wait for pending work, or copy retained values before reloading an unconfirmed result.</p> }
                      <div class="tm-suggest">
                        @for (sg of suggestions(); track sg.sourceText) {
                          <button type="button" class="tm-pick" [disabled]="!canApplySuggestion(k, l.code)"
                            (mousedown)="$event.preventDefault()" (click)="applySuggestion(k, l.code, sg.targetText)">
                            <span [attr.dir]="isRtl(l.code) ? 'rtl' : 'ltr'">{{ sg.targetText }}</span>
                            <span class="muted" title="Compares source text, not translation quality">{{ tmSourceLabel(sg) }}</span>
                          </button>
                        }
                      </div>
                    }
                    <div class="cell-foot">
                      <select class="review" [class]="'review review-' + cell(k.id, l.code)().review.toLowerCase()"
                        [disabled]="!canReview(k, l.code)" [ngModel]="cell(k.id, l.code)().review"
                        (ngModelChange)="setReview(k, l.code, $event)"
                        [attr.aria-label]="'Review status for ' + k.name + ' in ' + l.code">
                        @for (st of statuses; track st) { <option [value]="st">{{ st.toLowerCase() }}</option> }
                        @if (!statuses.includes(cell(k.id, l.code)().review)) {
                          <option [value]="cell(k.id, l.code)().review">{{ cell(k.id, l.code)().review.toLowerCase() }} (removed)</option>
                        }
                      </select>
                      @if (cell(k.id, l.code)().reviewing) { <span class="muted" role="status" name="reviewPending">Updating review. New text stays local until you save it.</span> }
                      @if (cellDirty(k, l.code)) {
                        <span class="muted" name="localDraft">Local draft differs from last confirmed save.</span>
                        <button type="button" name="saveCellDraft" [disabled]="!canSaveDraft(k, l.code)" (click)="save(k, l.code)">Save draft</button>
                      }
                      @if (cell(k.id, l.code)().status === 'error') {
                        <span class="cell-status">Save not confirmed. Local draft retained.</span><button type="button" name="reloadAfterSave" (mousedown)="$event.preventDefault()" [disabled]="!cellSaveRecoveryReady(k,l.code)" (click)="prepareCellSaveReload(k,l.code)">Review retained values before reload</button>
                        @if (cell(k.id, l.code)().errorMsg) {
                          <span class="cell-error-reason">{{ cell(k.id, l.code)().errorMsg }}</span>
                        }
                      } @else {
                        <span class="cell-status">{{ statusText(k.id, l.code) }}</span>
                      }
                      @if (cell(k.id, l.code)().mtScore !== null) {
                        <span class="mt-badge" [attr.aria-label]="'Machine test-data fill by ' + (cell(k.id, l.code)().mtProvider ?? 'provider') + ' - structural preservation score only, not a measure of translation quality'" [title]="'MT fill by ' + (cell(k.id, l.code)().mtProvider ?? 'provider') + ' - structural preservation score, not a quality review'">MT {{ cell(k.id, l.code)().mtScore }} (structure)</span>
                      }
                    </div>
                    @if (l.code !== p.baseLocale && glossaryHints(k, l.code).length) {
                      <div class="glossary-hints">
                        @for (h of glossaryHints(k, l.code); track h.term + '-' + h.locale) {
                          <div class="glossary-hint" [title]="h.notes">glossary &middot; {{ h.locale }}: <code>{{ h.term }}</code> &rarr; <strong [attr.dir]="isRtl(h.locale) ? 'rtl' : 'ltr'">{{ h.value }}</strong></div>
                        }
                      </div>
                    }
                  </td>
                }
                <td><button class="danger" [attr.aria-label]="'Delete key ' + k.name" title="Delete key (save local drafts and wait for pending work first)" [disabled]="!canRemoveKey(k)" (pointerdown)="$event.preventDefault()" (click)="requestKeyRemove(k)">&times;</button></td>
              </tr>
              @if (keyDeleting().includes(k.id)) { <tr><td [attr.colspan]="2 + p.locales.length"><span role="status" name="keyDeleting">Deleting key "{{ k.name }}"...</span></td></tr> }
              @if (shotsFor() === k.id) {
                <tr class="history-row shots-row"><td [attr.colspan]="2 + p.locales.length">
                  @if (shotsMutating().includes(k.id)) { <p class="muted" role="status" name="shotsMutating">Screenshot change pending. Closing this pane does not cancel it.</p> }
                  @if (shotsMutationError().includes(k.id)) { <p class="error" role="alert" name="shotsMutationError">Screenshot change could not be confirmed. Check current screenshots before another change.</p><button type="button" name="checkCurrentShots" (mousedown)="$event.preventDefault()" [disabled]="!shotsRecoveryReady(k)" (click)="recoverShots(k)">Check current screenshots</button> }
                  @if (!shotsError() && !shotsMutationError().includes(k.id)) { <button type="button" name="refreshShots" (mousedown)="$event.preventDefault()" [disabled]="!shotsRefreshReady(k)" (click)="refreshShots(k)">Refresh screenshots</button> }
                  <p class="muted" name="shotsRefreshScope" style="white-space:normal;max-width:40rem">Refresh reads this key's current screenshot list and image bytes only. It does not reload translations, discard local values or change screenshots. These separate reads are not one database snapshot.</p>
                  @if (shotsLoading()) { <p class="muted" role="status" name="shotsLoading">Loading screenshots...</p> }
                  @else if (shotsError()) { <p class="error" role="alert" name="shotsError">Screenshots unavailable. No images are shown.</p><button type="button" name="retryShots" (mousedown)="$event.preventDefault()" [disabled]="!shotsRecoveryReady(k)" (click)="recoverShots(k)">Retry screenshots</button> }
                  @else {
                    @if (shots().length === 0) { <p class="muted" name="shotsEmpty">No screenshots yet. Add one to give translators visual context.</p> }
                    <ul class="shots-list">
                      @for (sh of shots(); track sh.id) {
                        <li>
                          <img [src]="shotUrls()[sh.id]" [alt]="'Screenshot ' + sh.filename" width="160" />
                          <span class="muted">{{ sh.filename }} · {{ sh.uploader?.displayName ?? 'unknown' }}</span>
                          <button class="danger" [attr.aria-label]="'Delete screenshot ' + sh.filename" [disabled]="shotsMutating().includes(k.id) || shotsMutationError().includes(k.id)" (pointerdown)="$event.preventDefault()" (click)="requestShotRemove(k, sh)">&times;</button>
                        </li>
                      }
                    </ul>
                    <label class="shot-upload">Add screenshot (PNG, JPEG, GIF or WebP, max 2 MB)
                      <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" aria-label="Upload screenshot" [attr.aria-describedby]="'shotUploadRules-'+k.id" [disabled]="shotsMutating().includes(k.id) || shotsMutationError().includes(k.id)"
                        (change)="uploadShot(k, $event)" />
                    </label>
                    <p class="muted" name="shotUploadRules" [id]="'shotUploadRules-'+k.id" style="white-space:normal;overflow-wrap:anywhere;max-width:40rem">Maximum file size: 2,097,152 bytes (2 MiB). Larger files are not uploaded. Choose a smaller file to try again. Size alone does not confirm a supported or valid image; the server checks the selected file.</p>
                    @if(shotUploadTooLargeFor()===k.id){<p role="status" name="shotUploadTooLarge" style="white-space:normal;overflow-wrap:anywhere;max-width:40rem">This file is too large and was not uploaded. Choose a file of at most 2,097,152 bytes. No screenshot change was sent.</p>}
                  }
                </td></tr>
              }
              @if (commentsFor() === k.id) {
                <tr class="history-row"><td [attr.colspan]="2 + p.locales.length">
                  @if (commentsSaving()) { <p class="muted" role="status" name="commentsPending">Comment change pending. Closing this thread does not cancel it.</p> }
                  @if (commentsMutationError().includes(k.id)) { <p class="error" role="alert" name="commentsMutationError">Comment change could not be confirmed. Keep your draft and check current comments before another change.</p><button type="button" name="checkCurrentComments" (mousedown)="$event.preventDefault()" [disabled]="!commentsRecoveryReady(k)" (click)="recoverComments(k)">Check current comments</button> }
                  @if (!commentsError() && !commentsMutationError().includes(k.id)) { <button type="button" name="refreshComments" (mousedown)="$event.preventDefault()" [disabled]="!commentsRefreshReady(k)" (click)="refreshComments(k)">Refresh comments</button> }
                  <p class="muted" name="commentsRefreshScope" style="white-space:normal;max-width:40rem">Refresh reads this key's current thread only, not translations. Your comment text and locale stay here; a reply target missing from the new thread is cleared. It does not post, delete or retry a comment.</p>
                  <button type="button" name="downloadCommentThread" aria-describedby="commentThreadDownloadScope" (pointerdown)="$event.preventDefault()" [disabled]="!commentThreadDownloadReady(k)" (click)="downloadCommentThread(k)">Download loaded comment thread (.json)</button>
                  <p class="muted" id="commentThreadDownloadScope" name="commentThreadDownloadScope" style="white-space:normal;max-width:40rem">Local JSON of all comments in this loaded thread, including private bodies, IDs, author emails and mention details. Excludes unsent comment text, translation values, screenshots and the new-key form. Not a restorable backup, complete history, newer server state or confirmation of a post or deletion. Downloading does not share or change the project.</p>
                  @if(commentThreadDownloadNotice()){<p class="muted" role="status" name="commentThreadDownloadNotice">{{commentThreadDownloadNotice()}}</p>}
                  @if (commentsLoading()) { <p class="muted" role="status" name="commentsLoading">Loading comments...</p> }
                  @else if (commentsError()) { <p class="error" role="alert" name="commentsError">Comments unavailable. No thread is shown.</p><button type="button" name="retryComments" (mousedown)="$event.preventDefault()" [disabled]="!commentsRecoveryReady(k)" (click)="recoverComments(k)">Retry comments</button> }
                  @else {
                    @if (comments().length === 0) { <p class="muted" name="commentsEmpty">No comments yet.</p> }
                    <ul class="history-list">
                      @for (cm of rootComments(); track cm.id) {
                        <li>
                          <code>{{ cm.localeCode ?? 'all' }}</code>
                          <span>@for (seg of bodySegments(cm.body); track $index) {<!--
                            -->@if (seg.mention) { <span class="mention">{{ seg.text }}</span> } @else { <span>{{ seg.text }}</span> }<!--
                          --> }</span>
                          <span class="muted">{{ cm.author?.displayName ?? 'unknown' }} · <time name="commentTime" [attr.datetime]="validEditorTime(cm.createdAt)?cm.createdAt:null">{{editorTimeLabel(cm.createdAt)}}</time></span>
                          <button [attr.aria-label]="'Reply to comment'" (mousedown)="$event.preventDefault()" [disabled]="!commentReplyReady(k,cm.id)" (click)="selectCommentReply(k,cm.id)">reply</button>
                          <button class="danger" [attr.aria-label]="'Delete comment'" [disabled]="commentsSaving() || commentsMutationError().includes(k.id)" (pointerdown)="$event.preventDefault()" (click)="requestCommentRemove(k, cm)">&times;</button>
                          @if (repliesOf(cm.id).length > 0) {
                            <ul class="history-list replies">
                              @for (rp of repliesOf(cm.id); track rp.id) {
                                <li>
                                  <code>{{ rp.localeCode ?? 'all' }}</code>
                                  <span>@for (seg of bodySegments(rp.body); track $index) {<!--
                                    -->@if (seg.mention) { <span class="mention">{{ seg.text }}</span> } @else { <span>{{ seg.text }}</span> }<!--
                                  --> }</span>
                                  <span class="muted">{{ rp.author?.displayName ?? 'unknown' }} · <time name="replyTime" [attr.datetime]="validEditorTime(rp.createdAt)?rp.createdAt:null">{{editorTimeLabel(rp.createdAt)}}</time></span>
                                  <button class="danger" [attr.aria-label]="'Delete comment'" [disabled]="commentsSaving() || commentsMutationError().includes(k.id)" (pointerdown)="$event.preventDefault()" (click)="requestCommentRemove(k, rp)">&times;</button>
                                </li>
                              }
                            </ul>
                          }
                        </li>
                      }
                    </ul>
                    @if (replyTo(); as rt) {
                      <p class="muted">Replying to {{ commentAuthor(rt) }} <button name="cancelCommentReply" (mousedown)="$event.preventDefault()" [disabled]="!commentReplyCancelReady(k)" (click)="cancelCommentReply(k)">cancel</button></p>
                    }
                    <form class="comment-form" (ngSubmit)="addComment(k)">
                      <input aria-label="New comment" placeholder="Add a comment… (@email mentions a member)" [attr.aria-describedby]="'commentRules-'+k.id" [attr.aria-invalid]="!!commentDraft() && !validCommentDraft()"
                        [ngModel]="commentDraft()" (ngModelChange)="commentDraft.set($event)" name="commentDraft" required />
                      <select aria-label="Comment scope" [ngModel]="commentLocale()" (ngModelChange)="commentLocale.set($event)" name="commentLocale">
                        <option value="">all languages</option>
                        @for (l of p.locales; track l.code) { <option [value]="l.code">{{ l.code }}</option> }
                      </select>
                      <button type="submit" [disabled]="!validCommentDraft() || commentsSaving() || commentsMutationError().includes(k.id)">{{ commentsSaving() ? 'Posting or deleting...' : 'Post' }}</button>
                      <p class="muted comment-rules" name="commentRules" [id]="'commentRules-'+k.id">Comment: nonempty after outer whitespace is trimmed, up to 2,000 characters using the API count. Text is not truncated or automatically posted. Post sends this comment to the selected thread and language scope.</p>
                      @if(commentDraft() && !validCommentDraft()){<p class="comment-rules" role="status" name="commentDraftInvalid">Enter a nonempty comment of at most 2,000 characters before posting. Invalid text is kept and not sent.</p>}
                    </form>
                  }
                </td></tr>
              }
              @if (historyFor() === k.id) {
                <tr class="history-row"><td [attr.colspan]="2 + p.locales.length">
                  @if (!historyError()) { <button type="button" name="refreshHistory" (mousedown)="$event.preventDefault()" [disabled]="!historyRefreshReady(k)" (click)="refreshHistory(k)">Refresh history</button> }
                  <p class="muted" name="historyRefreshScope" style="white-space:normal;max-width:40rem">Refresh reads this key's saved translation history across loaded project locales and shows at most 50 returned changes, valid times newest first. Unavailable times follow valid times; equal or unavailable times keep locale/read order. Separate locale reads are not one database snapshot or complete history. It does not reload translations, discard local values or restore a change.</p>
                  @if (historyLoading()) { <p class="muted" role="status" name="historyLoading">Loading history...</p> }
                  @else if (historyError()) { <p class="error" role="alert" name="historyError">History unavailable. No changes are shown. Retry this read.</p><button type="button" name="retryHistory" (mousedown)="$event.preventDefault()" [disabled]="!historyRecoveryReady(k)" (click)="recoverHistory(k)">Retry history</button> }
                  @else if (historyEntries().length === 0) { <p class="muted" name="historyEmpty">No changes recorded yet.</p> }
                  @else {
                    <ul class="history-list">
                      @for (h of historyEntries(); track h.id) {
                        <li>
                          <code>{{ h.locale }}</code>
                          <span class="review review-{{ h.status.toLowerCase() }}">{{ h.status.toLowerCase() }}</span>
                          <span class="h-value" [attr.dir]="isRtl(h.locale) ? 'rtl' : 'ltr'">{{ h.value || '(empty)' }}</span>
                          <span class="muted">{{ h.changedBy?.displayName ?? 'unknown' }} · <time name="historyTime" [attr.datetime]="validEditorTime(h.createdAt)?h.createdAt:null">{{editorTimeLabel(h.createdAt)}}</time></span>
                        </li>
                      }
                    </ul>
                  }
                </td></tr>
              }
            }
          </tbody>
        </table>
      }
    </main>
    @if (pendingCommentDelete(); as pending) {
      <div class="modal-backdrop"><section class="modal" role="dialog" aria-label="Confirm comment deletion" style="max-height:calc(100dvh - 2rem);overflow-y:auto;overflow-wrap:anywhere;min-width:0">
        <h3>Delete comment?</h3>
        <p>This deletes this stored comment. Deleting a parent comment also deletes its replies, including replies by other authors. Mention links for deleted comments are removed. The key, translations, screenshots and unrelated comments are not deleted by this action. This page does not offer comment undo. Copy anything you need first.</p>
        <p class="muted" name="commentDeleteScope">Identity and reply count from the loaded thread only, not a fresh permission check, newer server state or complete impact scan. Only the comment author can delete it; the server checks permission. No deletion has run. Local comment text, translation values and the new-key form are not included. A confirmed delete refreshes only the current comment thread.</p>
        <dl><dt>Project ID</dt><dd name="commentDeleteProjectId">{{pending.projectId}}</dd><dt>Loaded branch</dt><dd name="commentDeleteBranch">{{pending.branch}}</dd><dt>Key ID</dt><dd name="commentDeleteKeyId">{{pending.keyId}}</dd><dt>Loaded key name</dt><dd name="commentDeleteKeyName">{{pending.keyName}}</dd><dt>Comment ID</dt><dd name="commentDeleteId">{{pending.id}}</dd><dt>Parent comment ID</dt><dd name="commentDeleteParent">{{pending.parentId ?? 'none (parent comment)'}}</dd><dt>Loaded language scope</dt><dd name="commentDeleteLocale">{{pending.locale ?? 'all languages'}}</dd><dt>Loaded direct replies</dt><dd name="commentDeleteReplies">{{pending.replies}}</dd><dt>Loaded comment text</dt><dd name="commentDeleteBody" style="white-space:pre-wrap">{{pending.body}}</dd></dl>
        <div class="modal-actions"><button type="button" class="danger" name="confirmCommentDelete" (pointerdown)="$event.preventDefault()" (click)="confirmCommentRemove()">Delete comment</button><button type="button" name="cancelCommentDelete" (pointerdown)="$event.preventDefault()" (click)="cancelCommentRemove()">Keep comment</button></div>
      </section></div>
    }
    @if (pendingShotDelete(); as pending) {
      <div class="modal-backdrop"><section class="modal" role="dialog" aria-label="Confirm screenshot deletion" style="max-height:calc(100dvh - 2rem);overflow-y:auto;overflow-wrap:anywhere;min-width:0">
        <h3>Delete screenshot?</h3>
        <p>This deletes this stored screenshot and its image bytes for this key. The key, translations, comments and other screenshots are not deleted by this action. This page does not offer screenshot undo. Save a copy you need before continuing.</p>
        <p class="muted" name="shotDeleteScope">Identity from the loaded screenshot pane only, not a fresh permission check or newer server state. No deletion has run. Local translation values and the local new-key form are not included. A confirmed delete refreshes only the current screenshot pane.</p>
        <dl><dt>Project ID</dt><dd name="shotDeleteProjectId">{{pending.projectId}}</dd><dt>Loaded branch</dt><dd name="shotDeleteBranch">{{pending.branch}}</dd><dt>Key ID</dt><dd name="shotDeleteKeyId">{{pending.keyId}}</dd><dt>Loaded key name</dt><dd name="shotDeleteKeyName">{{pending.keyName}}</dd><dt>Screenshot ID</dt><dd name="shotDeleteId">{{pending.id}}</dd><dt>Loaded filename</dt><dd name="shotDeleteFilename">{{pending.filename}}</dd></dl>
        <div class="modal-actions"><button type="button" class="danger" name="confirmShotDelete" (pointerdown)="$event.preventDefault()" (click)="confirmShotRemove()">Delete screenshot</button><button type="button" name="cancelShotDelete" (pointerdown)="$event.preventDefault()" (click)="cancelShotRemove()">Keep screenshot</button></div>
      </section></div>
    }
    @if (pendingKeyDelete(); as pending) {
      <div class="modal-backdrop"><section class="modal" role="dialog" aria-label="Confirm key deletion" style="max-height:calc(100dvh - 2rem);overflow-y:auto;overflow-wrap:anywhere;min-width:0">
        <h3>Delete translation key?</h3>
        <p>This deletes this key and all its stored locale translations, translation history, comments and screenshot records. Linked task-key records are also removed. This page does not offer key undo. Copy or download anything you need first.</p>
        <p class="muted" name="keyDeleteScope">Identity from the loaded grid only, not a fresh permission check, newer server state or a complete impact preview. No deletion has run. Other keys, their local translation values and the local new-key form are not included.</p>
        <dl><dt>Project ID</dt><dd name="keyDeleteProjectId">{{pending.projectId}}</dd><dt>Loaded branch</dt><dd name="keyDeleteBranch">{{pending.branch}}</dd><dt>Key ID</dt><dd name="keyDeleteId">{{pending.id}}</dd><dt>Loaded key name</dt><dd name="keyDeleteName">{{pending.name}}</dd></dl>
        <div class="modal-actions"><button type="button" class="danger" name="confirmKeyDelete" (pointerdown)="$event.preventDefault()" (click)="confirmKeyRemove()">Delete key</button><button type="button" name="cancelKeyDelete" (pointerdown)="$event.preventDefault()" (click)="cancelKeyRemove()">Keep key</button></div>
      </section></div>
    }
    @if (mergePreview(); as mp) {
      <div class="modal-backdrop">
        <div class="modal" style="max-height:calc(100dvh - 2rem);overflow-y:auto;overflow-wrap:anywhere;min-width:0" role="dialog" aria-label="Merge preview">
          <h3>Merge {{ mp.from }} into main</h3>
          <p class="muted">Copy-forward: {{ mp.from }} itself stays as it is. Only saved server values are merged; local unsaved drafts are not included.</p>
          <section name="mergePreviewIdentity" style="overflow-wrap:anywhere;word-break:break-word" aria-label="Loaded merge preview identity">
            <p class="muted">Identity from this loaded preview only, not a fresh permission check, a complete conflict scan or confirmation that a merge has run. The preview counts below describe saved server values, not local drafts. Review again if the source or target changes.</p>
            <dl><dt>Project ID</dt><dd name="mergeReviewProjectId">{{projectId}}</dd><dt>Source branch ID</dt><dd name="mergeReviewBranchId">{{mp.branchId}}</dd><dt>Source branch name</dt><dd name="mergeReviewSource">{{mp.from}}</dd><dt>Target branch</dt><dd name="mergeReviewTarget">main</dd><dt>Raw preview timestamp</dt><dd name="mergeReviewTimestamp">{{mp.previewAt || '(empty loaded preview time)'}}</dd></dl>
          </section>
          <ul class="merge-diff">
            @for (line of mp.lines; track line) {
              <li [class.warn]="line.startsWith('WARNING')">{{ line }}</li>
            }
          </ul>
          <p class="muted">An automatic snapshot of the current state is taken first, and every overwritten translation keeps its previous value in history. Anything changed on main after this preview is skipped, not overwritten.</p>
          <div class="modal-actions">
            <button class="primary" name="confirmMerge" [disabled]="mergePending()" (click)="confirmMerge()">{{ mergePending() ? 'Merging...' : 'Merge now' }}</button>
            <button name="cancelMerge" [disabled]="mergePending()" (click)="cancelMerge()">Cancel</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class EditorComponent implements OnInit, OnDestroy {
  commentThreadDownloadNotice=signal('');
  pendingCommentDelete=signal<{row:Key;comment:CommentEntry;projectId:string;branch:string;scope:number;generation:number;thread:number;keyId:string;keyName:string;id:string;parentId:string|null;locale:string|null;body:string;replies:number;metadata:string}|null>(null);
  pendingShotDelete=signal<{row:Key;shot:ScreenshotMeta;projectId:string;branch:string;scope:number;generation:number;pane:number;keyId:string;keyName:string;id:string;filename:string;metadata:string}|null>(null);
  pendingKeyDelete=signal<{row:Key;projectId:string;branch:string;scope:number;generation:number;id:string;name:string;cells:string}|null>(null);
  project = signal<Project | null>(null);
  keys = signal<Key[]>([]);
  keysLoading = signal(false);
  keysError = signal(false);
  private keysGeneration = 0;
  cells = new Map<string, WritableSignal<CellState>>();
  search = signal(''); newKey = signal(''); newKeyDescription = signal(''); newKeyMaxLength = signal(''); newKeyPlural = signal(false); newLocale = signal(''); ioLocale = signal('en'); bulkStatus = signal('REVIEWED');
  bulkReviewPending = signal(false);
  keyDeleting = signal<string[]>([]); keyDeleteErrorFor = signal<string[]>([]);
  localeCreating = signal(false); localeCreateError = signal(false);
  localeRecoveryLoading=signal(false); localeRecoveryError=signal(false); localeRecoveryCodes=signal<string[]|null>(null); private localeRecoveryGeneration=0;
  keyCreating = signal(false); keyCreateError = signal(false); keyCreateBranch = signal(''); private keyCreateEpoch=0;
  branchCreateUnknown = signal(false); private branchCreateEpoch=0;
  branchCreating = signal(false); branchListLoading = signal(false); branchListError = signal(false);
  private branchListGeneration = 0;
  branch = signal('main'); branches = signal<BranchInfo[]>([]); newBranch = signal('');
  mergePreviewLoading = signal(false); mergePending = signal(false);
  private mergeGeneration = 0; private mergePreviewKeysGeneration = -1;
  mergePreview = signal<{ branchId: string; from: string; lines: string[]; previewAt: string } | null>(null); ioFormat = signal<'json' | 'csv' | 'android' | 'ios' | 'stringsdict' | 'po' | 'pot' | 'xliff' | 'properties' | 'qt' | 'php' | 'plist' | 'arb' | 'yaml' | 'xcstrings' | 'ini' | 'js' | 'srt' | 'stf' | 'reactnative' | 'resx'>('json');
  ioFormatTouched = signal(false);
  exportPending = signal(false); exportErrorMessage = signal(''); exportNotice = signal('');
  xliffVersion = signal<'1.2' | '2.0'>('1.2');
  exportError = computed(() => this.exportErrorMessage() !== '');
  private exportGeneration = 0;
  importWritePending = signal(false);
  importPending = signal(false); private importGeneration = 0;
  importConflict = signal<{ scope: ImportScope; filename: string; ext: string; detected: IoFormat; current: IoFormat; bytes: ArrayBuffer; dryRun: boolean } | null>(null);
  glossary = signal<GlossaryTermItem[]>([]);
  filterTag = signal(''); filterStatus = signal<'' | TranslationStatus>('');
  tagEditFor = signal<string | null>(null);
  tagDraft = signal('');
  tagsSaving = signal<string[]>([]);
  tagsErrorFor = signal<string[]>([]);
  historyFor = signal<string | null>(null);
  suggestFor = signal<string | null>(null);
  suggestions = signal<TmSuggestion[]>([]);
  tmLoading = signal(false);
  tmError = signal(false);
  private tmGeneration = 0;
  private tmSource = '';
  Math = Math;
  shotUploadTooLargeFor = signal<string|null>(null);
  shotsFor = signal<string | null>(null);
  shots = signal<ScreenshotMeta[]>([]);
  shotUrls = signal<Record<string, string>>({});
  private shotsMutationEpoch = new Map<string, number>();
  shotsMutating = signal<string[]>([]); shotsMutationError = signal<string[]>([]);
  shotsLoading = signal(false);
  shotsError = signal(false);
  private shotsGeneration = 0;
  commentsFor = signal<string | null>(null);
  comments = signal<CommentEntry[]>([]);
  commentDraft = signal('');
  commentLocale = signal('');
  replyTo = signal<string | null>(null);
  commentsLoading = signal(false);
  commentsError = signal(false);
  commentsSaving = signal(false); commentsMutationError = signal<string[]>([]);
  private commentsMutationEpoch = new Map<string, number>();
  private commentsGeneration = 0;
  historyEntries = signal<(HistoryEntry & { locale: string })[]>([]);
  historyLoading = signal(false);
  historyError = signal(false);
  private historyGeneration = 0;
  private destroyed = false;
  readonly baseStatuses = ['UNVERIFIED', 'TRANSLATED', 'REVIEWED'];
  get statuses(): string[] { return [...this.baseStatuses, ...(this.project()?.customStatuses ?? [])]; }
  notice = signal(''); error = signal('');
  readonly importWarningNotice = signal('');
  projectId = '';
  projectLoading = signal(true);
  projectError = signal(false);
  linkedBranchUnavailable = signal(false);
  private readonly linkedBranchIds: string[];
  private readonly linkedQaKeyId: string | undefined;
  private readonly linkedQaLocaleCode: string | undefined;
  private readonly linkedQaCategoryCode: string | undefined;
  private linkedBranchResolved = false;
  private projectGeneration = 0;

  validEditorTime(value:unknown):value is string{return typeof value==='string'&&!!value.trim()&&Number.isFinite(Date.parse(value));}
  editorTimeLabel(value:unknown):string {
    if(!this.validEditorTime(value))return 'Time unavailable';
    try{const pipe=new DatePipe(this.displayLocale);return `${pipe.transform(value,'medium')} ${pipe.transform(value,'z')}`;}catch{return 'Time unavailable';}
  }
  constructor(private api: ApiService, route: ActivatedRoute, @Optional() private router: Router|null=null, @Inject(LOCALE_ID) private readonly displayLocale='en-US') {
    this.projectId = route.snapshot.paramMap.get('id') ?? '';
    this.linkedBranchIds = route.snapshot.queryParamMap?.getAll('branchId') ?? [];
    const qaKeyIds = route.snapshot.queryParamMap?.getAll('qaKeyId') ?? [];
    this.linkedQaKeyId = qaKeyIds.length === 1 ? qaKeyIds[0] : undefined;
    const qaLocales = route.snapshot.queryParamMap?.getAll('qaLocale') ?? [];
    this.linkedQaLocaleCode = qaLocales.length ? (qaLocales.length === 1 ? qaLocales[0] : '') : undefined;
    const categories = route.snapshot.queryParamMap?.getAll('qaCategory') ?? [];
    this.linkedQaCategoryCode = categories.length ? (categories.length === 1 ? categories[0] : '') : undefined;
  }
  async ngOnInit() { await this.loadProject(); }
  async loadProject() {
    if (this.destroyed) return;
    this.cancelCommentRemove();this.cancelShotRemove();this.cancelKeyRemove();
    ++this.localeRecoveryGeneration;this.localeRecoveryLoading.set(false);this.localeRecoveryError.set(false);this.localeRecoveryCodes.set(null);
    const generation = ++this.projectGeneration, projectId = this.projectId;
    const current = () => !this.destroyed && generation === this.projectGeneration;
    this.projectLoading.set(true); this.projectError.set(false); this.linkedBranchUnavailable.set(false);
    this.project.set(null); this.branches.set([]); this.glossary.set([]);
    try {
      // Publish required metadata together, never a partially usable editor.
      const [project, branches] = await Promise.all([
        this.api.getProject(projectId), this.api.listBranches(projectId),
      ]);
      if (!current()) return;
      if (!this.linkedBranchResolved && this.linkedBranchIds.length) {
        const [id] = this.linkedBranchIds;
        const selected = id && this.linkedBranchIds.length === 1 ? branches.find(branch => branch.id === id) : undefined;
        if (!selected) { this.linkedBranchUnavailable.set(true); return; }
        this.branch.set(selected.name);
        this.linkedBranchResolved = true;
      }
      this.project.set(project); this.ioLocale.set(project.baseLocale); this.branches.set(branches);
      this.api.listGlossary(projectId).then(g => { if (current()) this.glossary.set(g); })
        .catch(() => { if (current()) this.glossary.set([]); });
      await this.reload();
    } catch { if (current()) this.projectError.set(true); }
    finally { if (current()) this.projectLoading.set(false); }
  }
  linkedQaScopeReady = computed(() => !!this.linkedQaKeyId && this.linkedBranchIds.length === 1 &&
    !this.projectLoading() && !this.keysLoading() && !this.keysError() && !!this.project() &&
    this.loadedGridScope()?.branch === this.branch() &&
    this.branches().some(option => option.id === this.linkedBranchIds[0] && option.name === this.branch()));

  linkedQaKey = computed(() => this.linkedQaScopeReady()
    ? this.keys().find(key => key.id === this.linkedQaKeyId && !this.keyDeleting().includes(key.id)) : undefined);

  hasLinkedQaLocale() { return this.linkedQaLocaleCode !== undefined; }
  linkedQaLocale = computed(() => {
    const locale = this.linkedQaLocaleCode;
    const project = this.project();
    return locale && project && locale !== project.baseLocale && project.locales.some(l => l.code === locale) ? locale : undefined;
  });

  hasLinkedQaCategory() { return this.linkedQaCategoryCode !== undefined; }
  linkedQaCategory = computed(() => {
    const category = this.linkedQaCategoryCode, locale = this.linkedQaLocale();
    return category && locale && this.linkedQaKey()?.isPlural && this.pluralCategories(locale).includes(category) ? category : undefined;
  });

  jumpToQaKey(grid: HTMLTableElement) {
    const key = this.linkedQaKey();
    if (this.destroyed || !key) return;
    const row = Array.from(grid.rows).find(item => item.dataset['linkedQaKey'] === key.id);
    const locale = this.linkedQaLocale();
    const cellOrRow = this.hasLinkedQaLocale()
      ? row && locale ? Array.from(row.cells).find(cell => cell.dataset['linkedQaLocale'] === locale) : undefined
      : row;
    const category = this.linkedQaCategory();
    const target = this.hasLinkedQaCategory()
      ? cellOrRow && category ? Array.from(cellOrRow.querySelectorAll<HTMLElement>('[data-linked-qa-category]'))
        .find(form => form.dataset['linkedQaCategory'] === category) : undefined
      : cellOrRow;
    // Focus the whole cell, not the input, so simply jumping does not start
    // translation-memory suggestions or enter edit mode.
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }

  qaBranchLink() {
    const branch = this.branch();
    const id = this.branches().find(option => option.name === branch)?.id;
    return id ? { branchId: id } : branch !== 'main' ? { branchId: '' } : null;
  }
  canOpenSavedSearch() {
    return !!this.project() && !this.projectLoading() && !this.projectError()
      && this.branches().some(b=>b.name===this.branch()) && this.canBulkReview()
      && !this.bulkReviewPending() && !this.importWritePending();
  }
  openSavedSearch() {
    if(!this.canOpenSavedSearch())return;
    void this.router?.navigate(['/projects',this.projectId,'find'],{queryParams:{branch:this.branch()}});
  }
  editorToolsExpanded=signal(true);
  toggleEditorTools(){if(!this.destroyed)this.editorToolsExpanded.update(v=>!v);}
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  canChangeKeyFilters(){return this.canSwitchBranch();}
  pickKeyFilter(field:'search'|'filterTag'|'filterStatus',value:string,input:HTMLInputElement|HTMLSelectElement){
    if(!this.canChangeKeyFilters()){input.value=this[field]();return;}
    this[field].set(value);this.onSearch();
  }
  onSearch() {
    if (!this.canChangeKeyFilters()) return;
    this.cancelKeyRemove();
    ++this.keysGeneration; this.keysLoading.set(true); this.keysError.set(false);
    this.clearHistory(); this.clearShots(); this.clearComments(); this.clearTm();
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer=null;
      if(!this.canChangeKeyFilters()){this.keysLoading.set(false);return;}
      void this.reload();
    }, 250);
  }
  loadedGridScope = signal<{projectId:string;branch:string;search:string|null;tag:string|null;status:string|null;locale:string|null}|null>(null);
  async reload() {
    if (this.destroyed) return;
    if (this.searchTimer) { clearTimeout(this.searchTimer); this.searchTimer = null; }
    this.cancelKeyRemove();this.cancelMerge(); this.cancelImportPick();
    const generation = ++this.keysGeneration, projectId = this.projectId, createEpoch=this.keyCreateEpoch, readBranch=this.branch(), unfiltered=!this.hasKeyFilters();
    const current = () => !this.destroyed && generation === this.keysGeneration;
    const readScope={projectId,branch:readBranch,search:this.search()||null,tag:this.filterTag()||null,status:this.filterStatus()||null,locale:this.filterStatus()?this.ioLocale():null};
    this.keysLoading.set(true); this.keysError.set(false); this.retainedDownloadNotice.set('');
    this.tagEditFor.set(null); this.tagsErrorFor.set([]); this.keyDeleteErrorFor.set([]);
    this.clearHistory(); this.clearShots(); this.clearComments(); this.clearTm();
    try {
      const keys = await this.api.listKeys(projectId, {
        search: readScope.search || undefined,
        tag: readScope.tag || undefined,
        status: readScope.status || undefined,
        locale: readScope.locale || undefined,
        branch: readScope.branch,
      });
      if (!current()) return;
      this.keys.set(keys);this.loadedGridScope.set(readScope);
      if(createEpoch===this.keyCreateEpoch && !this.keyCreating() && this.keyCreateError() && readBranch===this.keyCreateBranch() && unfiltered)this.keyCreateError.set(false);
      this.cells.clear();
      for (const k of keys) for (const t of k.translations) {
        this.cells.set(`${k.id}:${t.localeCode}`,
          signal({ version: t.version, rowId: t.rowId, value: t.value, saved: t.value, status: 'idle', errorMsg: '', review: t.status ?? 'UNVERIFIED',
            forms: { ...(t.pluralForms ?? {}) }, savedForms: { ...(t.pluralForms ?? {}) },
            mtScore: t.mtScore ?? null, mtProvider: t.mtProvider ?? null }));
      }
    } catch { if (current()) this.keysError.set(true); }
    finally { if (current()) this.keysLoading.set(false); }
  }
  hasKeyFilters() { return !!(this.search() || this.filterTag() || this.filterStatus()); }
  async clearKeyFilters() {
    if (!this.canChangeKeyFilters() || this.keysLoading() || this.keysError() || !this.hasKeyFilters()) return;
    this.search.set(''); this.filterTag.set(''); this.filterStatus.set('');
    await this.reload();
  }
  retainedDownloadNotice = signal('');
  retainedDownloadReady() { return !this.destroyed && !!this.project() && !this.keysLoading() && this.keys().length > 0 && (this.keysError() || !this.canSwitchBranch()); }
  downloadRetainedGrid() {
    if (!this.retainedDownloadReady()) return;
    this.retainedDownloadNotice.set('');
    try {
      const content = JSON.stringify({schemaVersion: 2, loadedGridScope:this.loadedGridScope(), scopeMeaning:'last-successful-key-read-not-current-toolbar-or-save-confirmation', kind: 'unverified-retained-grid-values', scope: 'currently-retained-grid-only', projectId: this.projectId, confirmedSaved: false, importFile: false, values: JSON.parse(this.retainedGridValues())}, null, 2);
      const url = URL.createObjectURL(new Blob([content], {type: 'application/json'}));
      try { const a = document.createElement('a'); a.href = url; a.download = 'open-locale-retained-values.json'; a.click(); }
      finally { URL.revokeObjectURL(url); }
      this.retainedDownloadNotice.set('Local backup download requested. Check the file before reloading; this does not confirm that your browser saved it.');
    } catch { this.retainedDownloadNotice.set('Local backup could not be started. Keep this page open and copy the retained values above.'); }
  }
  retainedGridValues() {
    return JSON.stringify(this.keys().map(key => ({ key: key.name, values: (this.project()?.locales ?? []).map(locale => {
      const cell = this.cells.get(`${key.id}:${locale.code}`)?.();
      return { locale: locale.code, value: cell?.value ?? '', pluralForms: cell?.forms ?? {} };
    }) })), null, 2);
  }
  cell(keyId: string, locale: string): WritableSignal<CellState> {
    let s = this.cells.get(`${keyId}:${locale}`);
    if (!s) {
      s = signal<CellState>({ version: 0, value: '', saved: '', status: 'idle', errorMsg: '', review: 'UNVERIFIED', forms: {}, savedForms: {}, mtScore: null, mtProvider: null });
      this.cells.set(`${keyId}:${locale}`, s);
    }
    return s;
  }
  edit(k: Key, locale: string, value: string) {
    this.cancelKeyRemove();this.clearTm();
    this.cell(k.id, locale).update((c) => ({ ...c, value }));
  }
  editForm(k: Key, locale: string, category: string, value: string) {
    this.cancelKeyRemove();this.clearTm();
    this.cell(k.id, locale).update((c) => ({ ...c, forms: { ...c.forms, [category]: value } }));
  }
  loadedLengthLimit(k: Key): number | null { return Number.isSafeInteger(k.maxLength) && k.maxLength! > 0 ? k.maxLength : null; }
  pluralCategories(locale: string): string[] { return pluralCategories(locale); }
  private sameForms(a: Record<string, string>, b: Record<string, string>): boolean {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
  }
  cellDirty(k: Key, locale: string) {
    const c = this.cell(k.id, locale)();
    return c.value !== c.saved || !this.sameForms(c.forms, c.savedForms);
  }
  canSaveDraft(k: Key, locale: string) {
    const c = this.cell(k.id, locale)();
    return !this.destroyed && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && !this.bulkReviewPending() && !this.importWritePending() && !this.keysLoading() && !this.keysError() && this.cellDirty(k, locale)
      && c.status !== 'saving' && !c.reviewing && !c.needsReload;
  }
  async save(k: Key, locale: string, force = false) {
    // Inert is a UI affordance, not a write boundary. Reject retained-grid events.
    if (this.destroyed || this.keysLoading() || this.keysError() || this.bulkReviewPending() || this.importWritePending() || this.keyDeleting().includes(k.id) || this.keyDeleteErrorFor().includes(k.id)) return;
    const sig = this.cell(k.id, locale);
    const c = sig();
    if (!force && c.value === c.saved && this.sameForms(c.forms, c.savedForms)) return;
    if (this.destroyed || c.status === 'saving' || c.reviewing || c.needsReload) return;
    if (c.version === undefined || (c.version > 0 && !c.rowId)) {
      sig.update(cur => ({ ...cur, status: 'error', needsReload: true, errorMsg: 'Loaded row identity is unavailable. Copy local values and reload before saving.' })); return;
    }
    // Plural keys send the merge of the server's last-known forms with this
    // browser's category edits: categories a different ICU build stored but
    // this browser does not know survive the save (see plural-forms.ts).
    const formsAtSend = k.isPlural
      ? mergeFormsForSave(c.savedForms, c.forms, this.pluralCategories(locale))
      : undefined;
    sig.set({ ...c, status: 'saving' });
    try {
      const res = await this.api.upsertTranslation(this.projectId, k.id, locale, c.value, formsAtSend, c.version, c.rowId);
      const latest = sig();
      sig.set({ version: res.version, rowId: res.rowId, value: latest.value, saved: c.value, errorMsg: '',
        forms: latest.forms, savedForms: formsAtSend ?? latest.savedForms,
        status: latest.value === c.value && this.sameForms(latest.forms, c.forms) ? 'saved' : 'idle',
        // The server clears MT provenance on a human write; mirror that here.
        mtScore: null, mtProvider: null,
        review: res.status ?? 'UNVERIFIED' });
    } catch (e) {
      // A failed response may follow a committed write. Never blindly replay.
      sig.update(cur => ({ ...cur, status: 'error', needsReload: true,
        errorMsg: 'The row may have changed or the result may be unknown. Copy retained values and reload before another save.' }));
    }
  }
  cellSaveRecoveryReady(k:Key,locale:string) { return !this.destroyed && !this.keysLoading() && !this.keysError() && !this.keyDeleting().length && !this.tagsSaving().length && this.keys().some(key=>key.id===k.id) && !!this.project()?.locales.some(l=>l.code===locale) && this.cell(k.id,locale)().status==='error'; }
  prepareCellSaveReload(k:Key,locale:string) { if(this.cellSaveRecoveryReady(k,locale))this.prepareSaveReload(); }
  prepareSaveReload() {
    ++this.keysGeneration; this.keysLoading.set(false); this.keysError.set(true);
    this.clearHistory(); this.clearShots(); this.clearComments(); this.clearTm();
  }
  statusText(keyId: string, locale: string): string {
    const s = this.cell(keyId, locale)().status;
    return s === 'saving' ? 'saving…' : s === 'saved' ? 'saved' : s === 'error' ? 'save failed' : '';
  }
  isRtl(code: string) { return ['he', 'ar', 'fa', 'ur'].some((r) => code.startsWith(r)); }
  glossaryHints(k: Key, targetLocale: string): GlossaryHint[] {
    const p = this.project();
    if (!p || targetLocale === p.baseLocale || !this.glossary().length) return [];
    const source = this.cell(k.id, p.baseLocale)().value;
    return hintsForTarget(source, targetLocale, this.glossary());
  }

  canReview(k: Key, locale: string) {
    const c = this.cell(k.id, locale)();
    return !this.destroyed && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && !this.bulkReviewPending() && !this.importWritePending() && !this.keysLoading() && !this.keysError() && !c.needsReload
      && !c.reviewing && c.status !== 'saving' && c.value === c.saved
      && this.sameForms(c.forms, c.savedForms) && c.version !== undefined && c.version > 0 && !!c.rowId;
  }
  async setReview(k: Key, locale: string, status: TranslationStatus) {
    if (!this.canReview(k, locale)) return;
    const sig = this.cell(k.id, locale), c = sig();
    sig.update(cur => ({ ...cur, reviewing: true }));
    try {
      const res = await this.api.setStatus(this.projectId, k.id, locale, status, c.version, c.rowId);
      sig.update(cur => ({ ...cur, review: res.status, version: res.version, rowId: res.rowId }));
    } catch {
      sig.update(cur => ({ ...cur, status: 'error', needsReload: true,
        errorMsg: 'Review result could not be confirmed. Copy retained values and reload before another change.' }));
    } finally { sig.update(cur => ({ ...cur, reviewing: false })); }
  }
  tagOpenReady(k: Key) {
    return !this.destroyed && !this.keysLoading() && !this.keysError()
      && !this.tagsSaving().includes(k.id) && !this.tagsErrorFor().includes(k.id)
      && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id)
      && this.tagEditFor() === null && this.keys().some(key => key.id === k.id);
  }
  openTagEdit(k: Key) {
    if (!this.tagOpenReady(k)) return;
    const current = this.keys().find(key => key.id === k.id)!;
    this.tagEditFor.set(k.id);
    this.tagDraft.set(current.tags.join(', '));
  }
  tagCancelReady(k: Key) {
    return !this.destroyed && !this.keysLoading() && !this.keysError()
      && !this.tagsSaving().includes(k.id) && !this.tagsErrorFor().includes(k.id)
      && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id)
      && this.tagEditFor() === k.id && this.keys().some(key => key.id === k.id);
  }
  cancelTagEdit(k: Key) {
    if (!this.tagCancelReady(k)) return;
    this.tagEditFor.set(null); this.tagDraft.set('');
  }
  prepareTagsReload(k:Key) {
    if(this.destroyed || this.keysLoading() || this.keysError() || !this.tagsErrorFor().includes(k.id) || this.tagsSaving().length || !this.keys().some(key=>key.id===k.id))return;
    this.prepareSaveReload();
  }
  parsedTagDraft(): string[] { return this.tagDraft().split(',').map(t=>t.trim()).filter(Boolean); }
  validTagDraft(): boolean {
    const tags=this.parsedTagDraft();
    // Match class-validator/validator isLength: surrogate and presentation-selector pairs count once.
    return tags.length<=20 && tags.every(t=>t.length-(t.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g)||[]).length-(t.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)||[]).length<=40);
  }
  async saveTags(k: Key) {
    if (this.destroyed || this.keysLoading() || this.keysError() || this.tagsSaving().includes(k.id) || this.tagsErrorFor().includes(k.id) || this.tagEditFor() !== k.id || this.keyDeleting().includes(k.id) || this.keyDeleteErrorFor().includes(k.id)) return;
    if (!this.validTagDraft()) return;
    const tags = this.parsedTagDraft();
    const generation = this.keysGeneration, projectId = this.projectId;
    const current = () => !this.destroyed && generation === this.keysGeneration;
    this.tagEditFor.set(null);
    this.tagsSaving.update(ids => [...ids, k.id]);
    this.tagsErrorFor.update(ids => ids.filter(id => id !== k.id));
    try {
      const updated = await this.api.setTags(projectId, k.id, tags);
      if (!current()) return;
      this.keys.update(keys => keys.map(key => key.id === k.id ? { ...key, tags: [...updated.tags] } : key));
      if (this.filterTag()) this.notice.set('Tags saved. The current grid is retained to keep local drafts. Run the filter again to refresh matching rows.');
      // Do not replace cells or silently remove a row from an active tag filter.
    } catch { if (current()) this.tagsErrorFor.update(ids => [...ids, k.id]); }
    finally { if (!this.destroyed) this.tagsSaving.update(ids => ids.filter(id => id !== k.id)); }
  }
  private clearComments() {
    this.commentThreadDownloadNotice.set('');
    this.cancelCommentRemove();
    ++this.commentsGeneration; this.commentsFor.set(null); this.comments.set([]);
    this.commentsLoading.set(false); this.commentsError.set(false); this.replyTo.set(null);
  }
  commentsToggleReady(k:Key) { return !this.destroyed && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && this.keys().some(key=>key.id===k.id); }
  async toggleComments(k: Key) {
    if(!this.commentsToggleReady(k))return;
    if (this.destroyed) return;
    if (this.commentsFor() === k.id) { this.clearComments(); return; }
    this.commentsFor.set(k.id);
    this.commentDraft.set(''); this.commentLocale.set(''); this.replyTo.set(null);
    await this.readComments(k);
  }
  commentsRefreshReady(k:Key) { return this.canChangeComments(k) && this.keys().some(key=>key.id===k.id); }
  refreshComments(k:Key) { if(this.commentsRefreshReady(k))return this.readComments(k);return Promise.resolve(); }
  commentsRecoveryReady(k:Key) { return !this.destroyed && this.commentsFor()===k.id && !this.commentsLoading() && !this.commentsSaving() && (this.commentsError() || this.commentsMutationError().includes(k.id)) && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && this.keys().some(key=>key.id===k.id); }
  recoverComments(k:Key) { if(this.commentsRecoveryReady(k))return this.readComments(k);return Promise.resolve(); }
  async readComments(k: Key) {
    this.commentThreadDownloadNotice.set('');
    if (this.destroyed || this.commentsFor() !== k.id) return;
    this.cancelCommentRemove();
    const generation = ++this.commentsGeneration, projectId = this.projectId, keyId = k.id;
    const current = () => !this.destroyed && generation === this.commentsGeneration && this.commentsFor() === keyId;
    const mutationEpoch = this.commentsMutationEpoch.get(keyId) ?? 0;
    this.commentsLoading.set(true); this.commentsError.set(false); this.comments.set([]);
    try {
      const list = await this.api.listComments(projectId, keyId);
      if (current()) {
        this.comments.set(list);
        if (!this.commentsSaving() && mutationEpoch === (this.commentsMutationEpoch.get(keyId) ?? 0)) this.commentsMutationError.update(ids => ids.filter(id => id !== keyId));
        this.keys.update(keys => keys.map(key => key.id === keyId && key._count
          ? { ...key, _count: { ...key._count, comments: list.length } } : key));
        if (this.replyTo() && !list.some(c => c.id === this.replyTo())) this.replyTo.set(null);
      }
    } catch { if (current()) this.commentsError.set(true); }
    finally { if (current()) this.commentsLoading.set(false); }
  }
  // One-level threads: roots render flat; replies nest under their parent.
  rootComments() { return this.comments().filter((c) => !c.parentId); }
  repliesOf(id: string) { return this.comments().filter((c) => c.parentId === id); }
  commentAuthor(id: string) {
    return this.comments().find((c) => c.id === id)?.author?.displayName ?? 'comment';
  }
  // Splits a body into plain and @email mention segments; every segment is
  // rendered by interpolation, never innerHTML, so escaping is preserved.
  bodySegments(body: string): { text: string; mention: boolean }[] {
    const re = /@([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
    const segs: { text: string; mention: boolean }[] = [];
    let last = 0;
    for (const m of body.matchAll(re)) {
      const i = m.index ?? 0;
      if (i > last) segs.push({ text: body.slice(last, i), mention: false });
      segs.push({ text: m[0], mention: true });
      last = i + m[0].length;
    }
    if (last < body.length) segs.push({ text: body.slice(last), mention: false });
    return segs.length ? segs : [{ text: body, mention: false }];
  }
  private canChangeComments(k: Key) {
    return !this.destroyed && !this.commentsSaving() && this.commentsFor() === k.id
      && !this.commentsLoading() && !this.commentsError() && !this.commentsMutationError().includes(k.id)
      && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id);
  }
  commentReplyReady(k:Key,id:string) { return this.canChangeComments(k) && this.keys().some(key=>key.id===k.id) && this.comments().some(c=>c.id===id && !c.parentId); }
  selectCommentReply(k:Key,id:string) { if(this.commentReplyReady(k,id))this.replyTo.set(id); }
  commentReplyCancelReady(k:Key) { return this.canChangeComments(k) && this.keys().some(key=>key.id===k.id) && !!this.replyTo(); }
  cancelCommentReply(k:Key) { if(this.commentReplyCancelReady(k))this.replyTo.set(null); }
  validCommentDraft(): boolean {
    const body=this.commentDraft().trim();
    // Match installed class-validator/validator isLength, not UTF-16 or grapheme length.
    const length=body.length-(body.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g)||[]).length-(body.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)||[]).length;
    return !!body && length<=2000;
  }
  async addComment(k: Key) {
    const draft = this.commentDraft(), body = draft.trim(), locale = this.commentLocale(), reply = this.replyTo();
    if (!this.validCommentDraft() || !this.canChangeComments(k) || (reply && !this.comments().some(c => c.id === reply && !c.parentId))) return;
    await this.changeComments(k, () => this.api.addComment(this.projectId, k.id, body, locale || undefined, reply ?? undefined), () => {
      if (this.commentDraft() === draft && this.commentLocale() === locale && this.replyTo() === reply) { this.commentDraft.set(''); this.replyTo.set(null); }
    });
  }
  private async changeComments(k: Key, write: () => Promise<unknown>, onConfirmed?: () => void) {
    this.commentThreadDownloadNotice.set('');
    this.cancelCommentRemove();
    const generation = this.commentsGeneration;
    this.commentsMutationEpoch.set(k.id, (this.commentsMutationEpoch.get(k.id) ?? 0) + 1);
    this.commentsSaving.set(true);
    let confirmed = false;
    try { await write(); confirmed = true; }
    catch { if (!this.destroyed) this.commentsMutationError.update(ids => ids.includes(k.id) ? ids : [...ids,k.id]); }
    finally { if (!this.destroyed) { this.commentsMutationEpoch.set(k.id, (this.commentsMutationEpoch.get(k.id) ?? 0) + 1); this.commentsSaving.set(false); } }
    if (confirmed && !this.destroyed && generation === this.commentsGeneration && this.commentsFor() === k.id) {
      onConfirmed?.(); await this.readComments(k);
    }
  }
  // Translation memory: only for empty cells with a base-locale source.
  // Applying is an explicit click and saves through the normal path - the
  // cell stays unverified until a human reviews it.
  private clearTm() {
    ++this.tmGeneration; this.suggestFor.set(null); this.suggestions.set([]);
    this.tmLoading.set(false); this.tmError.set(false); this.tmSource = '';
  }
  async onCellFocus(k: Key, locale: string) {
    this.clearTm();
    if (this.destroyed || this.keysLoading() || this.keysError()) return;
    const base = this.project()?.baseLocale;
    if (!base || locale === base || this.cell(k.id, locale)().value.trim()) return;
    const source = this.cell(k.id, base)().value;
    if (!source.trim()) return;
    const id = `${k.id}:${locale}`, generation = this.tmGeneration;
    const current = () => !this.destroyed && generation === this.tmGeneration && this.suggestFor() === id
      && this.cell(k.id, base)().value === source && !this.cell(k.id, locale)().value.trim();
    this.suggestFor.set(id); this.tmSource = source; this.tmLoading.set(true);
    try {
      const res = await this.api.suggestTm(this.projectId, locale, source);
      if (current()) this.suggestions.set(res.suggestions.slice(0, 3));
    } catch { if (current()) this.tmError.set(true); }
    finally { if (current()) this.tmLoading.set(false); }
  }
  tmSourceLabel(suggestion: TmSuggestion) {
    return suggestion.sourceText === this.tmSource ? 'Exact source' : `${Math.round(suggestion.score * 100)}% source similarity`;
  }
  tmRefreshReady(k:Key,locale:string) { return this.keys().some(key=>key.id===k.id) && this.canApplySuggestion(k,locale); }
  refreshTm(k:Key,locale:string) { if(this.tmRefreshReady(k,locale))return this.onCellFocus(k,locale);return Promise.resolve(); }
  tmRecoveryReady(k:Key,locale:string) { return this.keys().some(key=>key.id===k.id) && this.tmError() && this.tmTargetReady(k,locale,true); }
  recoverTm(k:Key,locale:string) { if(this.tmRecoveryReady(k,locale))return this.onCellFocus(k,locale);return Promise.resolve(); }
  canApplySuggestion(k: Key, locale: string) { return this.tmTargetReady(k,locale); }
  private tmTargetReady(k: Key, locale: string, allowReadError=false) {
    if (this.destroyed || this.keysLoading() || this.keysError() || this.bulkReviewPending() || this.importWritePending()
      || this.keyDeleting().includes(k.id) || this.keyDeleteErrorFor().includes(k.id)) return false;
    const base = this.project()?.baseLocale;
    if (!base || locale === base || this.suggestFor() !== `${k.id}:${locale}` || this.tmLoading() || (!allowReadError && this.tmError())
      || this.cell(k.id, base)().value !== this.tmSource) return false;
    const c = this.cell(k.id, locale)();
    return !c.value.trim() && c.value === c.saved && this.sameForms(c.forms, c.savedForms)
      && c.status !== 'saving' && !c.reviewing && !c.needsReload
      && c.version !== undefined && (c.version === 0 || !!c.rowId);
  }
  async applySuggestion(k: Key, locale: string, text: string) {
    if (!this.canApplySuggestion(k, locale) || !this.suggestions().some(s => s.targetText === text)) return;
    this.cell(k.id, locale).update(c => ({ ...c, value: text }));
    this.clearTm();
    await this.save(k, locale, true);
  }
  private revokeShots(urls: Record<string, string>) {
    for (const url of Object.values(urls)) URL.revokeObjectURL(url);
  }
  private clearShots() {
    this.cancelShotRemove();this.shotUploadTooLargeFor.set(null);
    ++this.shotsGeneration; this.shotsFor.set(null); this.shotsLoading.set(false); this.shotsError.set(false);
    this.revokeShots(this.shotUrls()); this.shotUrls.set({}); this.shots.set([]);
  }
  shotsToggleReady(k:Key) { return !this.destroyed && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && this.keys().some(key=>key.id===k.id); }
  async toggleShots(k: Key) {
    if(!this.shotsToggleReady(k))return;
    if (this.destroyed) return;
    if (this.shotsFor() === k.id) { this.clearShots(); return; }
    this.shotsFor.set(k.id);
    await this.readShots(k);
  }
  shotsRefreshReady(k:Key) {
    return this.canChangeShots(k) && this.keys().some(key=>key.id===k.id);
  }
  refreshShots(k:Key) { if(this.shotsRefreshReady(k))return this.readShots(k);return Promise.resolve(); }
  shotsRecoveryReady(k:Key) { return !this.destroyed && this.shotsFor()===k.id && !this.shotsLoading() && !this.shotsMutating().includes(k.id) && (this.shotsError() || this.shotsMutationError().includes(k.id)) && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && this.keys().some(key=>key.id===k.id); }
  recoverShots(k:Key) { if(this.shotsRecoveryReady(k))return this.readShots(k);return Promise.resolve(); }
  async readShots(k: Key) {
    if (this.destroyed || this.shotsFor() !== k.id) return;
    this.cancelShotRemove();
    const generation = ++this.shotsGeneration, projectId = this.projectId, keyId = k.id;
    const current = () => !this.destroyed && generation === this.shotsGeneration && this.shotsFor() === keyId;
    this.revokeShots(this.shotUrls()); this.shotUrls.set({}); this.shots.set([]);
    this.shotsLoading.set(true); this.shotsError.set(false);
    const mutationEpoch = this.shotsMutationEpoch.get(keyId) ?? 0;
    const urls: Record<string, string> = {};
    let published = false;
    try {
      const list = await this.api.listScreenshots(projectId, keyId);
      if (!current()) return;
      for (const sh of list) {
        urls[sh.id] = await this.api.screenshotUrl(projectId, keyId, sh.id);
        if (!current()) return;
      }
      this.shots.set(list); this.shotUrls.set(urls); published = true;
      if (!this.shotsMutating().includes(keyId) && mutationEpoch === (this.shotsMutationEpoch.get(keyId) ?? 0)) {
        this.shotsMutationError.update(ids => ids.filter(id => id !== keyId));
        this.keys.update(keys => keys.map(key => key.id === keyId && key._count ? { ...key, _count: { ...key._count, screenshots: list.length } } : key));
      }
    } catch { if (current()) this.shotsError.set(true); }
    finally {
      if (!published) this.revokeShots(urls);
      if (current()) this.shotsLoading.set(false);
    }
  }
  private updateShotCount(keyId: string, delta: number) {
    this.keys.update(keys => keys.map(key => key.id === keyId && key._count
      ? { ...key, _count: { ...key._count, screenshots: Math.max(0, (key._count.screenshots ?? 0) + delta) } } : key));
  }
  private canChangeShots(k: Key) {
    return !this.destroyed && this.shotsFor() === k.id && !this.shotsLoading() && !this.shotsError()
      && !this.shotsMutating().includes(k.id) && !this.shotsMutationError().includes(k.id)
      && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id)
      && !this.keyDeleteErrorFor().includes(k.id);
  }
  async uploadShot(k: Key, ev: Event) {
    const input = ev.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!file || !this.canChangeShots(k)) return;
    if (file.size > 2 * 1024 * 1024) { this.shotUploadTooLargeFor.set(k.id); return; }
    this.shotUploadTooLargeFor.set(null);
    await this.changeShots(k, () => this.api.uploadScreenshot(this.projectId, k.id, file), 1);
  }
  private shotDeleteMetadata(sh:ScreenshotMeta) {return JSON.stringify({filename:sh.filename,mimeType:sh.mimeType,byteSize:sh.byteSize,createdAt:sh.createdAt});}
  private shotDeleteReviewReady(k:Key,sh:ScreenshotMeta) {
    const loaded=this.loadedGridScope();
    return !this.projectLoading()&&!this.projectError()&&loaded?.projectId===this.projectId&&loaded.branch===this.branch()&&this.keys().some(row=>row===k)&&this.shots().some(shot=>shot===sh)&&this.canChangeShots(k);
  }
  requestShotRemove(k:Key,sh:ScreenshotMeta) {
    if(!this.shotDeleteReviewReady(k,sh))return;
    this.pendingShotDelete.set({row:k,shot:sh,projectId:this.projectId,branch:this.branch(),scope:this.projectGeneration,generation:this.keysGeneration,pane:this.shotsGeneration,keyId:k.id,keyName:k.name,id:sh.id,filename:sh.filename,metadata:this.shotDeleteMetadata(sh)});
  }
  cancelShotRemove() {this.pendingShotDelete.set(null);}
  async confirmShotRemove() {
    const pending=this.pendingShotDelete();this.cancelShotRemove();
    if(!pending||pending.projectId!==this.projectId||pending.branch!==this.branch()||pending.scope!==this.projectGeneration||pending.generation!==this.keysGeneration||pending.pane!==this.shotsGeneration||pending.row.id!==pending.keyId||pending.row.name!==pending.keyName||pending.shot.id!==pending.id||pending.metadata!==this.shotDeleteMetadata(pending.shot)||!this.shotDeleteReviewReady(pending.row,pending.shot))return;
    await this.deleteShot(pending.row,pending.id);
  }
  async deleteShot(k: Key, shotId: string) {
    if (!this.canChangeShots(k) || !this.shots().some(sh => sh.id === shotId)) return;
    await this.changeShots(k, () => this.api.deleteScreenshot(this.projectId, k.id, shotId), -1);
  }
  private async changeShots(k: Key, write: () => Promise<unknown>, delta: number) {
    this.cancelShotRemove();
    const generation = this.shotsGeneration, keysGeneration = this.keysGeneration;
    this.shotsMutationEpoch.set(k.id, (this.shotsMutationEpoch.get(k.id) ?? 0) + 1);
    this.shotsMutating.update(ids => [...ids,k.id]);
    let confirmed = false;
    try {
      await write(); confirmed = true;
      if (!this.destroyed && keysGeneration === this.keysGeneration) this.updateShotCount(k.id, delta);
    } catch { if (!this.destroyed) this.shotsMutationError.update(ids => ids.includes(k.id) ? ids : [...ids,k.id]); }
    finally { if (!this.destroyed) { this.shotsMutationEpoch.set(k.id, (this.shotsMutationEpoch.get(k.id) ?? 0) + 1); this.shotsMutating.update(ids => ids.filter(id => id !== k.id)); } }
    // Refresh is an independent read, never relabel a confirmed mutation as failed.
    if (confirmed && !this.destroyed && generation === this.shotsGeneration && this.shotsFor() === k.id) await this.readShots(k);
  }
  commentThreadDownloadReady(k:Key) {
    const loaded=this.loadedGridScope();
    return !this.projectLoading()&&!this.projectError()&&loaded?.projectId===this.projectId&&loaded.branch===this.branch()&&this.keys().some(row=>row===k)&&this.comments().every(cm=>cm.keyId===k.id)&&this.canChangeComments(k);
  }
  downloadCommentThread(k:Key) {
    if(!this.commentThreadDownloadReady(k))return;
    let url:string|undefined;
    try {
      const content=JSON.stringify({schemaVersion:1,scope:'loaded-comment-thread',restorable:false,projectId:this.projectId,branch:this.branch(),key:{id:k.id,name:k.name},comments:this.comments().map(cm=>({id:cm.id,keyId:cm.keyId,parentId:cm.parentId,localeCode:cm.localeCode,body:cm.body,createdAt:cm.createdAt,author:cm.author,mentions:cm.mentions}))},null,2);
      url=URL.createObjectURL(new Blob([content],{type:'application/json;charset=utf-8'}));
      const anchor=document.createElement('a');anchor.href=url;anchor.download='comment-thread.json';anchor.click();
      this.commentThreadDownloadNotice.set('Download requested for the loaded comment thread. This does not confirm the file was saved or a post or deletion completed.');
    }catch{this.commentThreadDownloadNotice.set('Download could not be started. Try again from the current loaded thread.');}
    finally{if(url)URL.revokeObjectURL(url);}
  }
  private commentDeleteMetadata(cm:CommentEntry) {
    return JSON.stringify(this.comments().filter(c=>c===cm||c.parentId===cm.id).map(c=>({id:c.id,keyId:c.keyId,parentId:c.parentId,localeCode:c.localeCode,body:c.body,createdAt:c.createdAt,author:c.author,mentions:c.mentions})).sort((a,b)=>a.id.localeCompare(b.id)));
  }
  private commentDeleteReviewReady(k:Key,cm:CommentEntry) {
    const loaded=this.loadedGridScope();
    return !this.projectLoading()&&!this.projectError()&&loaded?.projectId===this.projectId&&loaded.branch===this.branch()&&this.keys().some(row=>row===k)&&this.comments().some(c=>c===cm)&&cm.keyId===k.id&&this.canChangeComments(k);
  }
  requestCommentRemove(k:Key,cm:CommentEntry) {
    if(!this.commentDeleteReviewReady(k,cm))return;
    this.pendingCommentDelete.set({row:k,comment:cm,projectId:this.projectId,branch:this.branch(),scope:this.projectGeneration,generation:this.keysGeneration,thread:this.commentsGeneration,keyId:k.id,keyName:k.name,id:cm.id,parentId:cm.parentId,locale:cm.localeCode,body:cm.body,replies:this.repliesOf(cm.id).length,metadata:this.commentDeleteMetadata(cm)});
  }
  cancelCommentRemove() {this.pendingCommentDelete.set(null);}
  async confirmCommentRemove() {
    const pending=this.pendingCommentDelete();this.cancelCommentRemove();
    if(!pending||pending.projectId!==this.projectId||pending.branch!==this.branch()||pending.scope!==this.projectGeneration||pending.generation!==this.keysGeneration||pending.thread!==this.commentsGeneration||pending.row.id!==pending.keyId||pending.row.name!==pending.keyName||pending.comment.id!==pending.id||pending.metadata!==this.commentDeleteMetadata(pending.comment)||!this.commentDeleteReviewReady(pending.row,pending.comment))return;
    await this.deleteComment(pending.row,pending.id);
  }
  async deleteComment(k: Key, commentId: string) {
    if (!this.canChangeComments(k) || !this.comments().some(c => c.id === commentId)) return;
    await this.changeComments(k, () => this.api.deleteComment(this.projectId, k.id, commentId));
  }
  private clearHistory() {
    ++this.historyGeneration; this.historyFor.set(null); this.historyEntries.set([]);
    this.historyError.set(false); this.historyLoading.set(false);
  }
  historyToggleReady(k:Key) { return !this.destroyed && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && this.keys().some(key=>key.id===k.id); }
  async toggleHistory(k: Key) {
    if(!this.historyToggleReady(k))return;
    if(this.destroyed)return;
    if (this.historyFor() === k.id) {
      this.clearHistory(); return;
    }
    this.historyFor.set(k.id);
    await this.readHistory(k);
  }
  historyRefreshReady(k:Key) { return !this.destroyed && this.historyFor()===k.id && !this.historyLoading() && !this.historyError() && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && this.keys().some(key=>key.id===k.id); }
  refreshHistory(k:Key) { if(this.historyRefreshReady(k))return this.readHistory(k);return Promise.resolve(); }
  historyRecoveryReady(k:Key) { return !this.destroyed && this.historyFor()===k.id && this.historyError() && !this.historyLoading() && !this.keysLoading() && !this.keysError() && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id) && this.keys().some(key=>key.id===k.id); }
  recoverHistory(k:Key) { if(this.historyRecoveryReady(k))return this.readHistory(k);return Promise.resolve(); }
  async readHistory(k: Key) {
    if(this.destroyed||this.historyFor()!==k.id)return;
    const generation=++this.historyGeneration,projectId=this.projectId,keyId=k.id;
    const current=()=>!this.destroyed&&generation===this.historyGeneration&&this.historyFor()===keyId;
    this.historyLoading.set(true); this.historyEntries.set([]); this.historyError.set(false);
    try {
      const locales = this.project()?.locales ?? [];
      const all = await Promise.all(locales.map(async l =>
        (await this.api.getHistory(projectId, keyId, l.code)).map(h => ({ ...h, locale:l.code }))));
      if(current()){
        const time=(value:unknown)=>{const parsed=typeof value==='string'&&value.trim()?Date.parse(value):NaN;return Number.isFinite(parsed)?parsed:null;};
        this.historyEntries.set(all.flat().sort((x,y)=>{const left=time(x.createdAt),right=time(y.createdAt);if(left===right)return 0;if(left===null)return 1;if(right===null)return -1;return right-left;}).slice(0,50));
      }
    } catch { if(current())this.historyError.set(true); }
    finally { if(current())this.historyLoading.set(false); }
  }
  ngOnDestroy() {
    this.cancelKeyRemove();this.invalidateExport();
    this.destroyed=true; ++this.importGeneration; ++this.mergeGeneration; ++this.branchListGeneration; ++this.projectGeneration; ++this.keysGeneration; ++this.historyGeneration; this.clearShots(); this.clearComments(); this.clearTm();
    if(this.searchTimer)clearTimeout(this.searchTimer);
  }
  keyCreateRecoveryReady() { return !this.destroyed && this.keyCreateError() && !this.keyCreating() && !this.keysLoading() && !this.keysError() && this.branch()===this.keyCreateBranch() && !this.hasKeyFilters() && !this.tagsSaving().length; }
  prepareKeyCreateReload() { if(this.keyCreateRecoveryReady())this.prepareSaveReload(); }
  validNewKeyDescription(): boolean {
    const value=this.newKeyDescription();
    // Match installed class-validator/validator isLength without trimming optional context.
    return value.length-(value.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g)||[]).length-(value.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)||[]).length<=2000;
  }
  validNewKeyName(): boolean { return /^[\w.-]{1,200}$/.test(this.newKey()); }
  parsedNewKeyMaxLength(): number | undefined | null {
    const raw=this.newKeyMaxLength();
    if(raw==='')return undefined;
    if(!/^[0-9]+$/.test(raw)||raw.length>10)return null;
    const value=Number(raw);return Number.isInteger(value)&&value>=1&&value<=2147483647?value:null;
  }
  async addKey() {
    const submitted = this.newKey(), description = this.newKeyDescription(), rawLimit = this.newKeyMaxLength(), maxLength = this.parsedNewKeyMaxLength(), isPlural = this.newKeyPlural();
    if (typeof isPlural !== 'boolean' || maxLength === null || !this.validNewKeyDescription() || !this.validNewKeyName() || this.destroyed || this.keyCreating() || this.keyCreateError()) return;
    const branch = this.branch(), generation = this.keysGeneration;
    ++this.keyCreateEpoch; this.keyCreating.set(true); this.keyCreateError.set(false); this.keyCreateBranch.set(branch); this.notice.set('');
    try {
      const key = await this.api.createKey(this.projectId, { name: submitted, branch, ...(description!==''?{description}:{}), ...(maxLength!==undefined?{maxLength}:{}), ...(isPlural?{isPlural:true}:{}) });
      if (this.destroyed) return;
      if (this.newKey() === submitted && this.newKeyDescription() === description && this.newKeyMaxLength() === rawLimit && this.newKeyPlural() === isPlural) { this.newKey.set(''); this.newKeyDescription.set(''); this.newKeyMaxLength.set(''); this.newKeyPlural.set(false); }
      const insert = generation === this.keysGeneration && branch === this.branch()
        && !this.keysLoading() && !this.keysError() && !this.hasKeyFilters();
      if (insert) this.keys.update(keys => keys.some(k => k.id === key.id) ? keys : [...keys, key].sort((a,b) => a.name.localeCompare(b.name)));
      this.notice.set(`Key "${key.name}" was created on branch "${branch}".${insert ? ' Existing local translation values were kept.' : ' The current grid was kept. Copy any local drafts before clearing key filters or reloading that branch to find it.'}`);
    } catch { if (!this.destroyed) { ++this.keyCreateEpoch; this.keyCreateError.set(true); } }
    finally { if (!this.destroyed) this.keyCreating.set(false); }
  }
  keyDeleteRecoveryReady(k:Key) { return !this.destroyed && !this.keysLoading() && !this.keysError() && this.keyDeleteErrorFor().includes(k.id) && !this.keyDeleting().length && !this.tagsSaving().length && this.keys().some(key=>key.id===k.id); }
  prepareKeyDeleteReload(k:Key) { if(this.keyDeleteRecoveryReady(k))this.prepareSaveReload(); }
  canRemoveKey(k: Key) {
    return !this.destroyed && !this.keysLoading() && !this.keysError() && !this.bulkReviewPending()
      && !this.keyDeleting().includes(k.id) && !this.keyDeleteErrorFor().includes(k.id)
      && !this.commentsSaving() && !this.commentsMutationError().includes(k.id) && !this.tagsSaving().includes(k.id) && !this.shotsMutating().includes(k.id) && !this.shotsMutationError().includes(k.id) && this.keys().some(key => key.id === k.id)
      && ![...this.cells.entries()].some(([id,sig]) => { const c = sig(); return id.startsWith(`${k.id}:`)
        && (c.needsReload || c.reviewing || c.status === 'saving' || c.value !== c.saved || !this.sameForms(c.forms,c.savedForms)); });
  }
  private keyDeleteCells(k:Key) {return JSON.stringify([...this.cells.entries()].filter(([id])=>id.startsWith(`${k.id}:`)).map(([id,sig])=>[id,sig()]));}
  private keyDeleteReviewReady(k:Key) {
    const loaded=this.loadedGridScope();
    return !this.projectLoading()&&!this.projectError()&&loaded?.projectId===this.projectId&&loaded.branch===this.branch()&&this.keys().some(row=>row===k)&&this.canRemoveKey(k);
  }
  requestKeyRemove(k:Key) {
    if(!this.keyDeleteReviewReady(k))return;
    this.pendingKeyDelete.set({row:k,projectId:this.projectId,branch:this.branch(),scope:this.projectGeneration,generation:this.keysGeneration,id:k.id,name:k.name,cells:this.keyDeleteCells(k)});
  }
  cancelKeyRemove() {this.pendingKeyDelete.set(null);}
  async confirmKeyRemove() {
    const pending=this.pendingKeyDelete();this.cancelKeyRemove();
    if(!pending||pending.projectId!==this.projectId||pending.branch!==this.branch()||pending.scope!==this.projectGeneration||pending.generation!==this.keysGeneration||pending.row.id!==pending.id||pending.row.name!==pending.name||pending.cells!==this.keyDeleteCells(pending.row)||!this.keyDeleteReviewReady(pending.row))return;
    await this.removeKey(pending.row);
  }
  async removeKey(k: Key) {
    if (!this.canRemoveKey(k)) return;
    const generation = this.keysGeneration;
    const current = () => !this.destroyed && generation === this.keysGeneration;
    this.keyDeleting.update(ids => [...ids,k.id]);
    try {
      await this.api.deleteKey(this.projectId, k.id);
      if (!current()) return;
      this.keys.update(keys => keys.filter(key => key.id !== k.id));
      for (const id of this.cells.keys()) if (id.startsWith(`${k.id}:`)) this.cells.delete(id);
      if (this.historyFor() === k.id) this.clearHistory();
      if (this.shotsFor() === k.id) this.clearShots();
      if (this.commentsFor() === k.id) this.clearComments();
      if (this.tagEditFor() === k.id) this.tagEditFor.set(null);
      this.clearTm();
      this.notice.set(`Key "${k.name}" was deleted. Other local translation values were kept.`);
    } catch { if (current()) this.keyDeleteErrorFor.update(ids => [...ids,k.id]); }
    finally { if (!this.destroyed) this.keyDeleting.update(ids => ids.filter(id => id !== k.id)); }
  }
  localeRecoveryReady() { return !this.destroyed && this.localeCreateError() && !this.localeCreating() && !this.localeRecoveryLoading() && !this.projectLoading() && !this.projectError() && !!this.project(); }
  async checkCurrentLocales() {
    if(!this.localeRecoveryReady())return;
    const generation=++this.localeRecoveryGeneration,projectId=this.projectId,projectGeneration=this.projectGeneration;
    const current=()=>!this.destroyed && generation===this.localeRecoveryGeneration && projectGeneration===this.projectGeneration && projectId===this.projectId;
    this.localeRecoveryLoading.set(true);this.localeRecoveryError.set(false);this.localeRecoveryCodes.set(null);
    try { const project=await this.api.getProject(projectId);if(current()){this.localeRecoveryCodes.set(project.locales.map(l=>l.code));this.localeCreateError.set(false);} }
    catch { if(current())this.localeRecoveryError.set(true); }
    finally { if(generation===this.localeRecoveryGeneration&&!this.destroyed)this.localeRecoveryLoading.set(false); }
  }
  validNewLocaleCode(): boolean { return /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(this.newLocale().trim()); }
  async addLocale() {
    const submitted = this.newLocale(), code = submitted.trim();
    if (!this.validNewLocaleCode() || this.destroyed || this.localeCreating() || this.localeCreateError()) return;
    const generation = this.projectGeneration;
    ++this.localeRecoveryGeneration;this.localeRecoveryCodes.set(null);this.localeRecoveryError.set(false);this.localeCreating.set(true); this.localeCreateError.set(false); this.notice.set('');
    try {
      const locale = await this.api.addLocale(this.projectId, code);
      if (this.destroyed) return;
      if (this.newLocale() === submitted) this.newLocale.set('');
      const current = generation === this.projectGeneration && !!this.project()
        && !this.projectLoading() && !this.projectError();
      if (current) this.project.update(project => project && !project.locales.some(l => l.code === locale.code)
        ? { ...project, locales: [...project.locales, locale] } : project);
      this.notice.set(`Locale "${locale.code}" is available on this project.${current ? ' Existing local translation values were kept.' : ' The current editor was kept. Reopen project settings to see current locales.'}`);
    } catch { if (!this.destroyed) this.localeCreateError.set(true); }
    finally { if (!this.destroyed) this.localeCreating.set(false); }
  }
  async exportJson() { await this.downloadExport('file', 'json'); }
  private invalidateExport() { ++this.exportGeneration; this.exportErrorMessage.set(''); this.exportNotice.set(''); }
  canSwitchBranch() {
    return !this.destroyed && ![...this.cells.values()].some(sig=>{
      const c=sig();return c.needsReload || c.reviewing || c.status==='saving'
        || c.value!==c.saved || !this.sameForms(c.forms,c.savedForms);
    });
  }
  pickBranch(name:string,picker:HTMLSelectElement) {
    if(!this.canSwitchBranch()){picker.value=this.branch();return;}
    void this.switchBranch(name);
  }
  async switchBranch(name: string) {
    if(!this.canSwitchBranch())return;
    this.invalidateExport();
    this.branch.set(name);
    this.notice.set('');
    this.error.set('');
    await this.reload();
  }
  async loadBranches() {
    if (this.destroyed) return;
    const generation = ++this.branchListGeneration, projectId = this.projectId, createEpoch=this.branchCreateEpoch;
    const current = () => !this.destroyed && generation === this.branchListGeneration;
    this.branchListLoading.set(true); this.branchListError.set(false);
    try { const branches = await this.api.listBranches(projectId); if (current()) { this.branches.set(branches); if(createEpoch===this.branchCreateEpoch && !this.branchCreating())this.branchCreateUnknown.set(false); } }
    catch { if (current()) this.branchListError.set(true); }
    finally { if (current()) this.branchListLoading.set(false); }
  }
  branchRetryReady() { return !this.destroyed && this.branchListError() && !this.branchListLoading() && !this.branchCreating() && !this.branchCreateUnknown(); }
  retryBranches() { if(!this.branchRetryReady())return Promise.resolve(); return this.loadBranches(); }
  checkCurrentBranches() {
    if(this.destroyed || !this.branchCreateUnknown() || this.branchListLoading() || this.branchCreating())return Promise.resolve();
    return this.loadBranches();
  }
  validNewBranchName(): boolean { return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/.test(this.newBranch().trim()); }
  async addBranch() {
    const submitted = this.newBranch(), name = submitted.trim();
    if (!this.validNewBranchName() || this.destroyed || this.branchCreating() || this.branchCreateUnknown()) return;
    ++this.branchCreateEpoch; this.branchCreating.set(true); this.error.set('');
    try {
      await this.api.createBranch(this.projectId, name);
      if (this.destroyed) return;
      if (this.newBranch() === submitted) this.newBranch.set('');
      this.notice.set(`Empty branch "${name}" was created. Branches start with no keys - they do not copy another branch. Pick it from the branch list to work there.`);
      await this.loadBranches();
    } catch { if (!this.destroyed) { ++this.branchCreateEpoch; this.branchCreateUnknown.set(true); } }
    finally { if (!this.destroyed) this.branchCreating.set(false); }
  }
  cancelMerge() {
    ++this.mergeGeneration; this.mergePreview.set(null); this.mergePreviewLoading.set(false);
  }
  async mergeIntoMain() {
    if (this.destroyed || this.mergePreviewLoading() || this.mergePending() || this.keysLoading() || this.keysError()) return;
    const from = this.branch();
    const b = this.branches().find(x => x.name === from);
    if (!b || from === 'main') return;
    const generation = ++this.mergeGeneration, keysGeneration = this.keysGeneration;
    const current = () => !this.destroyed && generation === this.mergeGeneration && keysGeneration === this.keysGeneration && from === this.branch();
    this.mergePreview.set(null); this.mergePreviewLoading.set(true); this.error.set('');
    try {
      const p = await this.api.previewMergeBranch(this.projectId, b.id, 'main');
      if (!current()) return;
      const lines = [
        `${p.keysCreated} new key(s) added to main`,
        `${p.keysExisting} key(s) exist on both; main gets ${from}'s description, plural and tag settings`,
        `${p.translationsAdded} translation(s) added`,
        `${p.translationsIdentical} identical, skipped`,
      ];
      if (p.translationsOverwritten > 0) lines.push(`WARNING: ${p.translationsOverwritten} existing main translation(s) will be OVERWRITTEN by ${from}'s version`);
      else lines.push('No existing main translation is overwritten.');
      lines.push(`${p.targetOnlyKeys} key(s) only on main are kept untouched`);
      this.mergePreviewKeysGeneration = keysGeneration;
      this.mergePreview.set({ branchId: b.id, from, lines, previewAt: p.previewAt });
    } catch { if (current()) this.error.set('Merge preview unavailable. Check your access or connection, then try again.'); }
    finally { if (current()) this.mergePreviewLoading.set(false); }
  }
  async confirmMerge() {
    const mp = this.mergePreview();
    if (!mp || this.destroyed || this.mergePending() || mp.from !== this.branch() || this.mergePreviewKeysGeneration !== this.keysGeneration || this.keysLoading() || this.keysError()) return;
    const generation = this.mergeGeneration;
    const current = () => !this.destroyed && generation === this.mergeGeneration;
    this.mergePending.set(true); this.error.set('');
    try {
      const res = await this.api.mergeBranch(this.projectId, mp.branchId, 'main', mp.previewAt);
      if (!current()) return;
      this.mergePreview.set(null);
      const skipped = res.translationsSkipped > 0 || res.keysSkipped > 0
        ? ` ${res.keysSkipped} key(s) and ${res.translationsSkipped} translation(s) changed on main after the preview were skipped - preview again to re-check them.` : '';
      this.notice.set(`Merged ${res.merged}: ${res.keysMerged} keys, ${res.translationsMerged} translations copied to main.${skipped} Current local values were kept. Copy local drafts before opening main to see its current server values.`);
    } catch { if (current()) { this.mergePreview.set(null); this.error.set('Merge result could not be confirmed. Check main before preparing another merge.'); } }
    finally { if (!this.destroyed) this.mergePending.set(false); }
  }
  // Review queue: set one status for the translations the CURRENT filter
  // selects in the selected locale. Previews the exact affected count first;
  // the server re-checks status/value at write time, so rows edited between
  // preview and confirm are excluded. Empty translations are never marked.
  canBulkReview() {
    return !this.destroyed && !this.keysLoading() && !this.keysError() && !this.keyDeleting().length && !this.keyDeleteErrorFor().length
      && ![...this.cells.values()].some(sig => {
        const c = sig();
        return c.needsReload || c.reviewing || c.status === 'saving'
          || c.value !== c.saved || !this.sameForms(c.forms, c.savedForms);
      });
  }
  async bulkMark() {
    if (!this.canBulkReview() || this.bulkReviewPending() || this.importWritePending()) return;
    this.bulkReviewPending.set(true); this.error.set('');
    const scope = { locale: this.ioLocale(), status: this.bulkStatus(), from: this.filterStatus() || undefined, search: this.search() || undefined, tag: this.filterTag() || undefined, branch: this.branch() };
    const generation = this.keysGeneration;
    const current = () => this.canBulkReview() && generation === this.keysGeneration
      && scope.locale === this.ioLocale() && scope.status === this.bulkStatus()
      && scope.from === (this.filterStatus() || undefined) && scope.search === (this.search() || undefined)
      && scope.tag === (this.filterTag() || undefined) && scope.branch === this.branch();
    try {
      const preview = await this.api.bulkSetStatus(this.projectId, { ...scope, dryRun: true });
      if (!current()) return;
      const bits = [];
      if (scope.from) bits.push(`currently ${scope.from.toLowerCase()}`);
      if (scope.search) bits.push(`keys matching "${scope.search}"`);
      if (scope.tag) bits.push(`tagged ${scope.tag}`);
      const scopeText = bits.length ? ` (${bits.join(', ')})` : '';
      if (!confirm(`Mark up to ${preview.matched} translations in ${scope.locale} on branch ${scope.branch}${scopeText} as ${scope.status.toLowerCase()}?\nOnly branch ${scope.branch} is touched. Empty translations are skipped, and anything saved after this preview is excluded.`) || !current()) return;
      const res = await this.api.bulkSetStatus(this.projectId, { ...scope, notChangedSince: preview.previewAt ?? undefined });
      // A new draft or scope while the write was pending must not be reloaded away.
      if (!current()) {
        if (!this.destroyed) {
          for (const sig of this.cells.values()) sig.update(c => ({ ...c, status: 'error', needsReload: true, errorMsg: 'Copy local values and reload after the bulk review result.' }));
          this.notice.set('Bulk review returned after local work or scope changed. Local values were kept. Copy them and reload current server values before more changes.');
        }
        return;
      }
      this.notice.set(`Marked ${res.updated} translations in ${scope.locale} as ${scope.status.toLowerCase()}.`);
      await this.reload();
    } catch { if (!this.destroyed) {
      for (const sig of this.cells.values()) sig.update(c => ({ ...c, status: 'error', needsReload: true, errorMsg: 'Copy local values and reload after the bulk review result.' }));
      this.prepareSaveReload();
      this.error.set('Bulk review could not be confirmed. Copy retained values and reload before trying again.');
    } }
    finally { if (!this.destroyed) this.bulkReviewPending.set(false); }
  }
  async bundleFile(event: Event) {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!file || this.destroyed || this.importPending()) return;
    this.cancelImportPick(); this.notice.set(''); this.error.set('');
    // Match the API's raw request size limit; archive contents are validated server-side.
    if (file.size > 40 * 1024 * 1024) {
      this.error.set('Bundle exceeds the 40 MiB upload limit. Choose a smaller ZIP. Nothing was sent.');
      return;
    }
    if (!this.canBulkReview() || this.bulkReviewPending()) {
      this.error.set('Bundle import unavailable while local translation work is unsaved, pending or unconfirmed. Save drafts or copy retained values before reloading.'); return;
    }
    const scope: ImportScope = { generation: this.importGeneration, keysGeneration: this.keysGeneration, branch: this.branch(), locale: this.ioLocale(), format: this.ioFormat() };
    this.importPending.set(true); this.importWritePending.set(true);
    try {
      const res = await this.api.importBundle(this.projectId, scope.format, file, scope.branch);
      if (!this.importScopeCurrent(scope)) return;
      // A 200 response with a malformed receipt must never be rendered as a
      // bundle outcome. Throwing lands in the fixed catch below: the result
      // stays unconfirmed, drafts are kept and blind replay stays blocked.
      const counter = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
      const receiptOk = !!res && res.format === scope.format && res.branch === scope.branch
        && Array.isArray(res.imported) && Array.isArray(res.skipped) && Array.isArray(res.failedLocales)
        && res.imported.every(r => typeof r?.locale === 'string' && counter(r.keysCreated) && counter(r.translationsUpserted) && counter(r.unchangedSkipped) && counter(r.failed)
          && (scope.format !== 'xliff' || r.untranslatedSkipped === undefined || counter(r.untranslatedSkipped))
          && ((scope.format !== 'android' && scope.format !== 'xliff') || r.nonTranslatableSkipped === undefined || counter(r.nonTranslatableSkipped)))
        && res.skipped.every(x => typeof x?.name === 'string' && typeof x.reason === 'string')
        && res.failedLocales.every(x => typeof x?.locale === 'string' && typeof x.error === 'string');
      if (!receiptOk) throw new Error('Malformed bundle import receipt');
      const parts = res.imported.map(r => {
        const noTarget = scope.format === 'xliff' ? r.untranslatedSkipped : undefined;
        const protectedUnits = scope.format === 'xliff' || scope.format === 'android' ? r.nonTranslatableSkipped : undefined;
        const skippedUnits = noTarget ? `, ${noTarget} ${noTarget === 1 ? 'unit' : 'units'} without a target skipped` : '';
        const protectedNote = protectedUnits ? `, ${protectedUnits} ${protectedUnits === 1 ? 'unit' : 'units'} marked do not translate skipped` : '';
        return `${r.locale}: ${r.keysCreated} created, ${r.translationsUpserted} updated, ${r.unchangedSkipped} unchanged${r.failed ? `, ${r.failed} failed` : ''}${skippedUnits}${protectedNote}`;
      });
      const skips = res.skipped.map(x => `skipped ${x.name} (${x.reason})`);
      const fails = res.failedLocales.map(x => `${x.locale} failed (${x.error})`);
      const summary = [...parts, ...skips, ...fails].join('; ');
      const hasWarnings = skips.length > 0 || fails.length > 0 || res.imported.some(r => r.failed > 0);
      const heading = hasWarnings ? 'Bundle import has skipped or failed entries' : 'Bundle import';
      const receipt = `${heading} (${this.labelFor(scope.format)}, ${res.branch}): ${summary || 'no entries'}. Each locale imports independently. Successful changes are not rolled back.`;
      this.importWarningNotice.set(hasWarnings ? receipt : '');
      this.notice.set(receipt);
      if (!this.canBulkReview() || this.bulkReviewPending()) {
        this.prepareSaveReload();
        const retainedReceipt = `${receipt} Local values were kept. Copy retained values and reload current server values before more changes.`;
        if (hasWarnings) this.importWarningNotice.set(retainedReceipt);
        this.notice.set(retainedReceipt);
      } else await this.reload();
    } catch { if (this.importScopeCurrent(scope)) {
      this.prepareSaveReload();
      this.error.set('Bundle import result could not be confirmed. Some locales may have changed. Copy retained values and check current server values before trying again.');
    } }
    finally { if (!this.destroyed) { this.importPending.set(false); this.importWritePending.set(false); } }
  }
  csvExportMode = signal<'safe' | 'raw'>('safe');
  onCsvModePick(value: unknown) {
    if (value !== 'safe' && value !== 'raw') return;
    if (value === this.csvExportMode()) return;
    this.csvExportMode.set(value);
    this.invalidateExport();
  }
  propertiesEncoding = signal<'utf8' | 'ascii'>('utf8');
  onPropertiesEncodingPick(value: unknown) {
    if (value !== 'utf8' && value !== 'ascii') return;
    if (value === this.propertiesEncoding()) return;
    this.propertiesEncoding.set(value);
    this.invalidateExport();
  }
  onXliffVersionPick(value: unknown) {
    if ((value !== '1.2' && value !== '2.0') || this.xliffVersion() === value) return;
    this.xliffVersion.set(value);
    this.invalidateExport();
  }
  async exportBundleFile() { await this.downloadExport('bundle'); }
  async exportTmxFile() { await this.downloadExport('tmx'); }
  async exportFile() { await this.downloadExport('file'); }
  async exportXliffHandoffFile() {
    const project = this.project();
    if (!project || this.ioFormat() !== 'xliff' || this.ioLocale() === project.baseLocale) return;
    await this.downloadExport('xliff-handoff');
  }
  private async downloadExport(kind: 'file' | 'bundle' | 'tmx' | 'xliff-handoff', fmt = this.ioFormat()) {
    if (this.destroyed || this.exportPending()) return;
    const selectedXliffVersion = () => fmt === 'xliff' && (kind === 'file' || kind === 'xliff-handoff') &&
      this.xliffVersion() === '2.0' ? '2.0' as const : undefined;
    const scope = { generation: this.exportGeneration, projectGeneration: this.projectGeneration,
      branch: this.branch(), locale: this.ioLocale(), format: this.ioFormat(), slug: this.project()?.slug ?? 'export',
      encoding: kind !== 'tmx' && fmt === 'properties' && this.propertiesEncoding() === 'ascii' ? 'ascii' as const : undefined,
      csvMode: kind !== 'tmx' && fmt === 'csv' && this.csvExportMode() === 'raw' ? 'raw' as const : undefined,
      xliffVersion: selectedXliffVersion() };
    const current = () => !this.destroyed && scope.generation === this.exportGeneration
      && scope.projectGeneration === this.projectGeneration && scope.branch === this.branch()
      && scope.locale === this.ioLocale() && scope.format === this.ioFormat()
      && scope.xliffVersion === selectedXliffVersion();
    this.exportPending.set(true); this.exportErrorMessage.set(''); this.exportNotice.set('');
    try {
      let blob: Blob, filename: string, message: string;
      if (kind === 'bundle') {
        blob = await this.api.exportBundle(this.projectId, fmt, scope.branch, scope.csvMode ?? scope.encoding);
        filename = `${scope.slug}-${fmt}${scope.csvMode ? '-raw' : ''}.zip`;
        message = `All locales exported as one zip (${fmt === 'xliff' ? 'XLIFF 1.2' : this.labelFor(fmt)}${fmt === 'csv' ? (scope.csvMode ? ', raw for interchange' : ', spreadsheet-safe') : scope.encoding ? ', ASCII escapes' : ''}, branch ${scope.branch}).`;
      } else if (kind === 'xliff-handoff') {
        const content = await this.api.exportXliffHandoff(this.projectId, scope.locale, scope.branch, scope.xliffVersion);
        blob = new Blob([content], { type: 'application/x-xliff+xml' });
        filename = `${scope.slug}.${scope.locale}.for-translation.xlf`;
        message = `XLIFF ${scope.xliffVersion ?? '1.2'} exported for translation into ${scope.locale} on branch ${scope.branch}. Source-only entries are included when available.`;
      } else if (kind === 'tmx') {
        const content = await this.api.exportTmx(this.projectId, scope.locale);
        blob = new Blob([content], { type: 'application/x-tmx+xml' });
        filename = `${scope.slug}-${scope.locale}.tmx`;
        message = `Translation memory for ${scope.locale} exported as TMX 1.4 (project-wide, export-only; there is no TMX import).`;
      } else {
        let content: string, type: string, ext: string;
        if (fmt === 'json') {
          content = JSON.stringify(await this.api.exportJson(this.projectId, scope.locale, scope.branch), null, 2);
          type = 'application/json'; ext = 'json';
        } else if (fmt === 'csv') {
          content = await this.api.exportCsv(this.projectId, scope.locale, scope.csvMode, scope.branch);
          type = 'text/csv'; ext = 'csv';
        } else {
          content = await this.api.exportText(this.projectId, scope.locale, fmt, scope.branch, scope.encoding, scope.xliffVersion);
          type = fmt === 'android' || fmt === 'xliff' || fmt === 'resx' || fmt === 'stringsdict' || fmt === 'qt' || fmt === 'plist' ? 'text/xml' : fmt === 'js' ? 'text/javascript' : fmt === 'arb' || fmt === 'xcstrings' ? 'application/json' : fmt === 'yaml' ? 'text/yaml' : 'text/plain';
          ext = fmt === 'android' ? 'xml' : fmt === 'po' ? 'po' : fmt === 'pot' ? 'pot' : fmt === 'xliff' ? 'xlf' : fmt === 'properties' ? 'properties' : fmt === 'qt' ? 'ts' : fmt === 'php' ? 'php' : fmt === 'plist' ? 'plist' : fmt === 'arb' ? 'arb' : fmt === 'yaml' ? 'yaml' : fmt === 'resx' ? 'resx' : fmt === 'stringsdict' ? 'stringsdict' : fmt === 'xcstrings' ? 'xcstrings' : fmt === 'ini' ? 'ini' : fmt === 'js' ? 'js' : fmt === 'srt' ? 'srt' : fmt === 'stf' ? 'stf' : fmt === 'reactnative' ? 'js' : 'strings';
        }
        blob = new Blob([content], { type }); filename = `${scope.slug}.${scope.locale}${scope.csvMode ? '.raw' : ''}.${ext}`;
        message = `${fmt === 'xliff' ? `XLIFF ${scope.xliffVersion ?? '1.2'}` : this.labelFor(fmt)} exported for ${scope.locale} on branch ${scope.branch}.${fmt === 'csv' ? (scope.csvMode ? ' Raw for interchange. Do not open in a spreadsheet.' : ' Spreadsheet-safe.') : scope.encoding ? ' ASCII Java escapes.' : ''}`;
      }
      if (!current()) return;
      const url = URL.createObjectURL(blob);
      try { const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); }
      finally { URL.revokeObjectURL(url); }
      this.exportNotice.set(message);
    } catch (error) {
      if (current()) {
        const xml = kind === 'tmx' || fmt === 'android' || fmt === 'xliff' || fmt === 'resx' || fmt === 'stringsdict';
        const message = fmt === 'arb' && (kind === 'file' || kind === 'bundle') && error instanceof ArbReservedKeyExportError
          ? 'ARB reserves keys starting with @ for metadata. Rename those keys or choose JSON to keep their names. No file was downloaded.'
          : fmt === 'android' && (kind === 'file' || kind === 'bundle') && error instanceof AndroidXmlExportKeyNameError
          ? 'Some saved key names are not valid Android resource names. Choose JSON to keep the saved names. No file was downloaded.'
          : fmt === 'android' && (kind === 'file' || kind === 'bundle') && error instanceof AndroidXmlExportPositionalError
          ? 'Android requires positions for multiple format arguments in plain strings. Review arguments such as %1$s and %2$d, or choose JSON to keep the saved text. No file was downloaded.'
          : scope.xliffVersion === '2.0' && error instanceof Xliff20ExportKeyNameError
          ? 'XLIFF 2.0 cannot use some saved key names. No file was downloaded. Select XLIFF 1.2 and run the same export to keep the original names.'
          : xml && error instanceof ExportRequestError && error.status === 422
          ? kind === 'tmx'
            ? 'TMX export unavailable. Translation memory contains text XML 1.0 cannot represent. No file was downloaded.'
            : kind === 'xliff-handoff'
              ? 'XLIFF export for translation unavailable. Saved text contains characters XML 1.0 cannot represent. No file was downloaded. Try regular XLIFF or export the base locale as JSON to inspect the source text.'
              : 'XML export unavailable. Saved text contains characters XML 1.0 cannot represent. Try JSON to download the saved values.'
          : error instanceof ExportRepresentationError
            ? error.representation === 'raw'
              ? 'The server did not confirm raw CSV. No file was downloaded. Choose spreadsheet-safe to try again.'
              : error.representation === 'xliff-handoff'
                ? 'The server did not confirm an XLIFF export for translation. No file was downloaded. Try again or choose regular XLIFF.'
                : error.representation === 'xliff-2.0'
                  ? 'The server did not confirm a valid XLIFF 2.0 download. No file was downloaded. Try again or choose XLIFF 1.2.'
                  : 'The server did not confirm ASCII properties. No file was downloaded. Choose UTF-8 to try again.'
            : 'Export unavailable. Check your access or connection, then try again.';
        this.exportErrorMessage.set(message);
      }
    }
    finally { if (!this.destroyed) this.exportPending.set(false); }
  }
  labelFor(fmt: IoFormat): string {
    return fmt === 'json' ? 'JSON' : fmt === 'csv' ? 'CSV' : fmt === 'android' ? 'Android XML' : fmt === 'po' ? 'PO (gettext)' : fmt === 'pot' ? 'POT (gettext template)' : fmt === 'xliff' ? 'XLIFF' : fmt === 'properties' ? 'Java properties' : fmt === 'qt' ? 'Qt Linguist .ts' : fmt === 'php' ? 'PHP array' : fmt === 'plist' ? 'Apple plist' : fmt === 'arb' ? 'ARB (Flutter)' : fmt === 'yaml' ? 'YAML' : fmt === 'resx' ? 'RESX (.NET)' : fmt === 'stringsdict' ? 'iOS .stringsdict' : fmt === 'xcstrings' ? 'Apple .xcstrings' : fmt === 'ini' ? 'PHP .ini' : fmt === 'js' ? 'JavaScript' : fmt === 'srt' ? 'SubRip (.srt)' : fmt === 'stf' ? 'Salesforce Translation (.stf)' : fmt === 'reactnative' ? 'React Native (i18n .js)' : 'iOS strings';
  }
  formatLabel(): string {
    return this.ioFormat() === 'xliff' ? `XLIFF ${this.xliffVersion()}` : this.labelFor(this.ioFormat());
  }
  onFormatPick(fmt: IoFormat) {
    this.invalidateExport();
    if (fmt !== this.ioFormat()) this.csvExportMode.set('safe');
    this.cancelImportPick(); this.ioFormat.set(fmt);
    this.ioFormatTouched.set(true);
  }
  async importFile(event: Event) {
    return this.handleFile(event, false);
  }
  async previewFile(event: Event) {
    return this.handleFile(event, true);
  }
  cancelImportPick() { ++this.importGeneration; this.importConflict.set(null); }
  onIoLocalePick(locale: string) { this.invalidateExport(); this.cancelImportPick(); this.ioLocale.set(locale); }
  private importScopeCurrent(scope: ImportScope) {
    return !this.destroyed && scope.generation === this.importGeneration && scope.keysGeneration === this.keysGeneration
      && scope.branch === this.branch() && scope.locale === this.ioLocale() && scope.format === this.ioFormat();
  }
  private async handleFile(event: Event, dryRun: boolean) {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!file || this.destroyed || this.importPending()) return;
    this.cancelImportPick(); this.notice.set(''); this.error.set('');
    const scope: ImportScope = { generation: this.importGeneration, keysGeneration: this.keysGeneration, branch: this.branch(), locale: this.ioLocale(), format: this.ioFormat() };
    let bytes: ArrayBuffer;
    try { bytes = await file.arrayBuffer(); }
    catch { if (this.importScopeCurrent(scope)) this.error.set('File could not be read. Pick it again to try again.'); return; }
    if (!this.importScopeCurrent(scope)) return;
    const detected = detectImportFormat(file.name);
    if (detected && detected !== scope.format && this.ioFormatTouched()) {
      this.importConflict.set({ scope, filename: file.name, ext: file.name.split('.').pop() ?? '', detected, current: scope.format, bytes, dryRun });
      return;
    }
    await this.applyImportBytes(bytes, dryRun, scope, detected ?? scope.format, false);
  }
  async resolveImportConflict(useDetected: boolean) {
    const c = this.importConflict();
    if (!c || this.importPending() || !this.importScopeCurrent(c.scope)) { this.importConflict.set(null); return; }
    this.importConflict.set(null); this.notice.set(''); this.error.set('');
    await this.applyImportBytes(c.bytes, c.dryRun, c.scope, useDetected ? c.detected : c.scope.format, useDetected);
  }
  private async applyImportBytes(bytes: ArrayBuffer, dryRun: boolean, scope: ImportScope, format: IoFormat, explicit: boolean) {
    if (!this.importScopeCurrent(scope)) return;
    const head = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
    const utf16le = head[0] === 0xff && head[1] === 0xfe;
    const utf16be = head[0] === 0xfe && head[1] === 0xff;
    const bomUtf16FormatLabel = format === 'ios' ? 'iOS strings' : format === 'xliff' ? 'XLIFF' : format === 'resx' ? 'RESX' : format === 'android' ? 'Android XML' : format === 'stringsdict' ? 'iOS .stringsdict' : null;
    const encoding = bomUtf16FormatLabel && (utf16le || utf16be) ? (utf16le ? 'utf-16le' : 'utf-16be') : 'utf-8';
    let text: string;
    try {
      text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
      // NUL is not valid translation text. It also catches common BOM-less
      // UTF-16 files that would otherwise decode as UTF-8 plus NUL bytes.
      if (bomUtf16FormatLabel && text.includes('\0')) throw new Error('NUL in translation text');
    } catch {
      this.error.set(bomUtf16FormatLabel
        ? `The ${bomUtf16FormatLabel} file is not valid UTF-8 or UTF-16 with a BOM. Save it in either encoding and try again. Nothing was sent.`
        : 'Translation file is not valid UTF-8. Save it as UTF-8 and try again. Nothing was sent.');
      return;
    }
    if (format !== scope.format) { this.invalidateExport(); this.csvExportMode.set('safe'); this.ioFormat.set(format); }
    if (explicit) this.ioFormatTouched.set(true);
    await this.runImport(text, dryRun, { ...scope, format });
  }
  private async runImport(text: string, dryRun: boolean, scope: ImportScope) {
    if (this.importPending() || !this.importScopeCurrent(scope)) return;
    const fmt = scope.format;
    if (!dryRun && (!this.canBulkReview() || this.bulkReviewPending())) { this.error.set('Import unavailable while local translation work is unsaved, pending or unconfirmed. Save drafts or copy retained values before reloading.'); return; }
    this.importPending.set(true); this.importWritePending.set(!dryRun);
    let submitted = false;
    try {
      let jsonEntries: unknown;
      if (fmt === 'json') {
        jsonEntries = JSON.parse(text);
        if (jsonEntries === null || typeof jsonEntries !== 'object' || Array.isArray(jsonEntries)) {
          this.error.set('Translation JSON must have an object at the top level. Nothing was sent.');
          return;
        }
        if (hasDuplicateJsonNames(text)) {
          this.error.set('Translation JSON has duplicate names. Keep only one copy of each name in the same object. Nothing was sent.');
          return;
        }
      }
      const payload = fmt === 'json' ? { entries: jsonEntries }
        : fmt === 'csv' ? { csv: text }
        : fmt === 'android' ? { xml: text } : fmt === 'po' ? { po: text } : fmt === 'pot' ? { pot: text } : fmt === 'xliff' ? { xliff: text } : fmt === 'properties' ? { properties: text } : fmt === 'qt' ? { qt: text } : fmt === 'php' ? { php: text } : fmt === 'plist' ? { plist: text } : fmt === 'arb' ? { arb: text } : fmt === 'yaml' ? { yaml: text } : fmt === 'resx' ? { resx: text } : fmt === 'stringsdict' ? { stringsdict: text } : fmt === 'xcstrings' ? { xcstrings: text } : fmt === 'ini' ? { ini: text } : fmt === 'js' ? { js: text } : fmt === 'srt' ? { srt: text } : fmt === 'stf' ? { stf: text } : fmt === 'reactnative' ? { reactnative: text } : { strings: text };
      submitted = true;
      const res = await this.api.importPayload(this.projectId, scope.locale, payload, scope.branch, dryRun);
      if (!this.importScopeCurrent(scope)) return;
      // A 200 response with a malformed receipt (for example from a proxy or
      // an incompatible server) must never be rendered as an outcome: no
      // "nothing imported" claim for previews and no success claim for
      // writes. Throwing lands in the fixed catch messages below, which keep
      // drafts and never replay.
      const counters = [res?.keysCreated, res?.translationsUpserted, res?.unchangedSkipped, res?.failed];
      const countersValid = counters.every(n => Number.isSafeInteger(n) && n >= 0);
      const hasImportId = res != null && Object.prototype.hasOwnProperty.call(res, 'importId');
      if (dryRun && (hasImportId || res?.dryRun === false || (countersValid && res.dryRun !== true))) {
        this.prepareSaveReload();
        this.notice.set('');
        this.error.set('Preview result could not be confirmed. Server values may have changed. Copy retained values and check current server values before trying again.');
        return;
      }
      if (!countersValid) throw new Error('Malformed import receipt');
      if (dryRun && res.locale !== scope.locale) {
        this.notice.set('');
        this.error.set('Import preview did not confirm the selected locale. No preview counts are shown. Check the locale and preview again.');
        return;
      }
      if (dryRun && res.branch !== scope.branch) {
        this.notice.set('');
        this.error.set('Import preview did not confirm the selected branch. No preview counts are shown. Check the branch and preview again.');
        return;
      }
      if (!dryRun && (res.dryRun === true || typeof res.importId !== 'string' || !res.importId.trim() || res.locale !== scope.locale || res.branch !== scope.branch)) {
        throw new Error('Unconfirmed write receipt');
      }
      this.error.set('');
      const noTarget = fmt === 'xliff' ? res.untranslatedSkipped : undefined;
      const protectedUnits = fmt === 'xliff' || fmt === 'android' ? res.nonTranslatableSkipped : undefined;
      if ([noTarget, protectedUnits].some(n => n !== undefined && (!Number.isSafeInteger(n) || n < 0))) throw new Error('Malformed import skip counts');
      const skipNote = (count: number | undefined, label: string) => count
        ? ` ${count} ${count === 1 ? 'unit' : 'units'} ${label} ${dryRun ? 'would be' : count === 1 ? 'was' : 'were'} skipped.` : '';
      const skippedNote = skipNote(noTarget, 'without a target') + skipNote(protectedUnits, 'marked do not translate');
      const scopeLabel = `${this.labelFor(fmt)}, ${scope.locale}, branch ${scope.branch}`;
      const keyCount = `${res.keysCreated} ${res.keysCreated === 1 ? 'key' : 'keys'}`;
      const translationCount = `${res.translationsUpserted} ${res.translationsUpserted === 1 ? 'translation' : 'translations'}`;
      const applied = `${keyCount} created, ${translationCount} updated, ${res.unchangedSkipped} unchanged`;
      const receipt = (res.failed
        ? `${res.translationsUpserted + res.unchangedSkipped > 0 ? 'Import completed with' : 'Import failed:'} ${res.failed} failed ${res.failed === 1 ? 'key' : 'keys'}. ${applied} (${scopeLabel}).${res.error ? ` ${res.error}` : ''}`
        : `Imported ${keyCount}, ${translationCount} (${scopeLabel}).`) + skippedNote;
      this.importWarningNotice.set(!dryRun && res.failed ? receipt : '');
      this.notice.set(dryRun
        ? `Preview only - nothing imported: would create ${keyCount}, update ${translationCount}, ${res.unchangedSkipped} unchanged${res.failed ? `, ${res.failed} would fail: ${(res.failures ?? []).join('; ')}` : ''} (${this.labelFor(fmt)}, ${scope.locale}, branch ${scope.branch}).${skippedNote}`
        : receipt);
      if (!dryRun) {
        if (!this.canBulkReview() || this.bulkReviewPending()) {
          this.prepareSaveReload();
          const retainedReceipt = `${res.failed ? receipt : `Import confirmed on branch "${scope.branch}" in ${scope.locale}.${skippedNote}`} Local values were kept. Copy retained values and reload current server values before more changes.`;
          if (res.failed) this.importWarningNotice.set(retainedReceipt);
          this.notice.set(retainedReceipt);
        } else await this.reload();
      }
    } catch (error) {
      if (this.importScopeCurrent(scope)) {
        if (submitted && fmt === 'json' && error instanceof JsonImportDepthRejection) {
          this.notice.set('');
          this.error.set('JSON is nested too deeply. No changes were made. Use at most 100 levels below the root object, or flatten the file into dotted keys.');
          return;
        }
        if (submitted && fmt === 'json' && error instanceof JsonImportKeyCollision) {
          this.notice.set('');
          this.error.set('JSON keys overlap. No changes were made. Use either a dotted key such as "a.b" or its nested form, not both.');
          return;
        }
        if (submitted && error instanceof XmlImportCharacterRejection) {
          this.notice.set('');
          this.error.set('XML text rejected. No changes were made. Remove characters XML 1.0 forbids, such as control characters other than tabs and line breaks.');
          return;
        }
        if (submitted && error instanceof ImportTextRejection) {
          this.notice.set('');
          this.error.set('Translation text rejected. No changes were made. Remove NUL characters and fix unpaired UTF-16 surrogate codes in keys or translations.');
          return;
        }
        if (submitted && (fmt === 'po' || fmt === 'pot') && error instanceof GettextCharsetRejection) {
          this.notice.set('');
          this.error.set('Gettext charset rejected. No changes were made. Save the file as UTF-8 and use charset=UTF-8 once in a single Content-Type header.');
          return;
        }
        if (submitted && (fmt === 'po' || fmt === 'pot') && error instanceof GettextCatalogRejection) {
          this.notice.set('');
          const guidance = fmt === 'pot' ? 'For POT, omit plural entries.' : 'For PO plurals, use consecutive msgstr indexes starting at 0.';
          this.error.set(`${fmt.toUpperCase()} file rejected. No changes were made. Use a unique msgid for each entry, check quoted strings, and remove msgctxt. ${guidance}`);
          return;
        }
        if (submitted && fmt === 'po' && error instanceof PoPluralRejection) {
          this.notice.set('');
          this.error.set('PO plurals rejected. No changes were made. Use a supported Plural-Forms header and match the number of msgstr slots in each plural entry to nplurals.');
          return;
        }
        if (submitted && fmt === 'pot' && error instanceof PotTemplateRejection) {
          this.notice.set('');
          this.error.set('This POT template contains translations. Use PO for translated catalogs, or leave translation values empty for POT. No changes were made.');
          return;
        }
        if (submitted && fmt === 'yaml' && error instanceof YamlDirectiveRejection) {
          this.notice.set('');
          this.error.set('YAML declaration rejected. No changes were made. Use no declaration, or put one %YAML 1.2 line before a standalone --- line. Re-export without any other directives, then preview the corrected file.');
          return;
        }
        if (submitted && fmt === 'yaml' && error instanceof YamlCatalogRejection) {
          this.notice.set('');
          this.error.set('YAML file rejected. No changes were made. Use one document with unique keys. Check block indentation and any locale at the top.');
          return;
        }
        if (submitted && fmt === 'ios' && error instanceof IosStringsCatalogRejection) {
          this.notice.set('');
          this.error.set('iOS .strings file rejected. No changes were made. Use one entry per unique key and end each entry with a semicolon. Check that quotes match.');
          return;
        }
        if (submitted && fmt === 'resx' && error instanceof ResxWhitespaceModeRejection) {
          this.notice.set('');
          this.error.set('RESX whitespace setting rejected. No changes were made. Set xml:space to "default" or "preserve", or remove the attribute. Then preview the corrected file.');
          return;
        }
        if (submitted && fmt === 'resx' && error instanceof ResxCatalogRejection) {
          this.notice.set('');
          this.error.set('RESX file rejected. No changes were made. Put each <data> directly inside <root> and give it a unique name. For text resources, use one <value> and an optional plain <comment>. Preview the corrected file.');
          return;
        }
        if (submitted && fmt === 'xliff' && error instanceof XliffTargetLocaleMismatch) {
          this.notice.set('');
          this.error.set('XLIFF target locale does not match. No changes were made. Check that all target-language and target xml:lang attributes match the selected import locale.');
          return;
        }
        if (submitted && fmt === 'xliff' && error instanceof XliffWhitespaceModeRejection) {
          this.notice.set('');
          this.error.set('XLIFF whitespace setting rejected. No changes were made. Set xml:space to "default" or "preserve", or remove the attribute. Then preview the corrected file.');
          return;
        }
        if (submitted && fmt === 'xliff' && error instanceof XliffEquivalenceModeRejection) {
          this.notice.set('');
          this.error.set('XLIFF target equivalence setting rejected. No changes were made. Set equiv-trans on the target to "yes" or "no", or remove it. Then preview the corrected file.');
          return;
        }
        if (submitted && fmt === 'xliff' && error instanceof XliffCatalogRejection) {
          this.notice.set('');
          this.error.set('XLIFF file rejected. No changes were made. Use plain-text XLIFF 1.2 or 2.0 with one target locale and unique unit IDs. For 2.0, use one <segment> per <unit>. For 1.2, keep groups inside <body>. Preview the corrected file.');
          return;
        }
        if (submitted && fmt === 'stringsdict' && error instanceof IosStringsdictCatalogRejection) {
          this.notice.set('');
          this.error.set('iOS .stringsdict file rejected. No changes were made. Use an XML plist with unique keys and one plural rule per entry. Wrapped rules must use a single integer variable.');
          return;
        }
        if (submitted && fmt === 'android' && error instanceof AndroidXmlReferenceRejection) {
          this.notice.set('');
          this.error.set('Android XML rejected. No changes were made. Replace resource and theme references with their text. For a literal @ or ? at the start, put a backslash before it.');
          return;
        }
        if (submitted && fmt === 'android' && error instanceof AndroidXmlApostropheRejection) {
          this.notice.set('');
          this.error.set('Android XML contains an unescaped apostrophe. No changes were made. Put a backslash before the apostrophe or enclose the text in double quotes.');
          return;
        }
        if (submitted && fmt === 'android' && error instanceof AndroidXmlNamespaceRejection) {
          this.notice.set('');
          this.error.set('Android XML has a default namespace on <resources>. No changes were made. Use an Android strings.xml file with no default namespace on <resources>. Prefixed declarations such as xmlns:tools can stay.');
          return;
        }
        if (submitted && fmt === 'android' && error instanceof AndroidXmlCatalogRejection) {
          this.notice.set('');
          this.error.set('Android XML file rejected. No changes were made. Put <string> and <plurals> directly inside <resources>. Use unique resource names and one item per plural quantity.');
          return;
        }
        if (submitted && fmt === 'arb' && error instanceof ArbLocaleRejection) {
          this.notice.set('');
          this.error.set('ARB locale rejected. No changes were made. Check that @@locale is a valid locale code and matches the selected import locale.');
          return;
        }
        if (submitted && fmt === 'arb' && error instanceof ArbCatalogRejection) {
          this.notice.set('');
          this.error.set('ARB file rejected. No changes were made. Use a JSON object with unique names and string translations. Use the supported ICU plural format for plurals.');
          return;
        }
        if (submitted && fmt === 'csv' && error instanceof CsvCatalogRejection) {
          this.notice.set('');
          this.error.set('CSV file rejected. No changes were made. Use two columns, key and value, with unique keys. Check that quotes are closed and double quotes inside a quoted field.');
          return;
        }
        if (submitted && fmt === 'plist' && error instanceof PlistCatalogRejection) {
          this.notice.set('');
          this.error.set('Apple plist file rejected. No changes were made. Use one top-level dict of key/string pairs, with no nested dicts, arrays or typed values.');
          return;
        }
        if (submitted && fmt === 'php' && error instanceof PhpCatalogRejection) {
          this.notice.set('');
          this.error.set('PHP array file rejected. No changes were made. Use one top-level array of single-quoted key => value pairs, with no nested arrays, concatenation or comments.');
          return;
        }
        if (submitted && fmt === 'qt' && error instanceof QtCatalogRejection) {
          this.notice.set('');
          this.error.set('Qt .ts file rejected. No changes were made. Remove plural (numerus) messages, obsolete or vanished messages, duplicate sources and unknown elements.');
          return;
        }
        if (submitted && fmt === 'properties' && error instanceof PropertiesCatalogRejection) {
          this.notice.set('');
          this.error.set('.properties file rejected. No changes were made. Use nonempty, unique keys. In Unicode escapes, put exactly four hex digits after \\u.');
          return;
        }
        if (!dryRun && submitted) this.prepareSaveReload();
        this.notice.set('');
        if (!submitted) this.error.set('File could not be parsed in the selected format. Nothing was sent.');
        else if (dryRun) {
          const hint = fmt === 'xliff' ? ' Use a plain-text XLIFF 1.2 or 2.0 document with one target locale and unique unit IDs. Keep groups inside the body and remove other unsupported wrappers.'
            : fmt === 'android' ? ' Put <string> and <plurals> directly inside <resources>.'
            : fmt === 'resx' ? ' Put <data> directly inside <root> and <value> directly inside <data>.'
            : '';
          this.error.set(`Import preview unavailable. Check the file and connection before trying again.${hint}`);
        } else this.error.set('Import result could not be confirmed. Check current server values before trying again.');
      }
    }
    finally { if (!this.destroyed) { this.importPending.set(false); this.importWritePending.set(false); } }
  }
}
