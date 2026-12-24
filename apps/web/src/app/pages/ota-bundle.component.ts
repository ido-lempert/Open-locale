import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, Inject, LOCALE_ID, OnDestroy, OnInit, ViewChild, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { asapScheduler, auditTime, combineLatest, Subscription } from 'rxjs';
import { ApiService, OtaBundle, OtaPublicationInfo } from '../api.service';
import { canonicalSearchText } from '../canonical-search-text';

type SearchScope = 'all'|'keys'|'values';
type KeyCoverageSide = 'missing'|'retired';
const keyCoveragePageSize=25;
type VersionLink = Pick<OtaPublicationInfo,'id'|'version'|'createdAt'>;
type VersionWithLocales = VersionLink & {locales: string[]};
type ChangeKind = 'added'|'removed'|'changed';
type ChangedFields = 'flat'|'plural'|'both';
type ComparisonFilter = ChangeKind|'all'|ChangedFields;
type ComparisonKeyOrder = 'name'|'type';
function isFieldsFilter(value:unknown):value is ChangedFields{return value==='flat'||value==='plural'||value==='both';}
type KeyChange = {key:string;kind:ChangeKind;changedFields?:ChangedFields};
type ComparisonKeyGroup = {kind:ChangeKind;continued:boolean;keys:KeyChange[]};
type ChangedFieldsCounts = Record<ChangedFields,number>;
type DifferenceCounts = Record<ChangeKind|'unchanged',number>;
type ComparisonLink = {targetId:string;mode:'flat'|'flat-and-plural'};
type Comparison = {status:'loading';version:number}|{status:'no-plural';version:number;fromPublicationId:string;toPublicationId:string}|{status:'error';version:number;fromPublicationId:string;toPublicationId:string;includePluralForms:boolean}|{status:'ready';version:number;targetPublishedAt:string;includePluralForms?:true;changedFieldsCounts?:ChangedFieldsCounts;fromPublicationId:string;toPublicationId:string;counts:DifferenceCounts;changes:KeyChange[]};
const comparisonPageSize=25;

type PluralMap = NonNullable<OtaBundle['pluralForms']>;
function keyForms(map:PluralMap|undefined,key:string){return map&&Object.prototype.hasOwnProperty.call(map,key)?map[key]:undefined;}
function equalForms(before:Record<string,string>|undefined,after:Record<string,string>|undefined):boolean{
  if(!before||!after)return before===after;
  const entries=Object.entries(before);
  return entries.length===Object.keys(after).length&&entries.every(([category,text])=>Object.prototype.hasOwnProperty.call(after,category)&&after[category]===text);
}

function compareValues(before:Record<string,string>,after:Record<string,string>,beforeForms?:PluralMap,afterForms?:PluralMap){
  const counts:DifferenceCounts={added:0,removed:0,changed:0,unchanged:0},changes:KeyChange[]=[];
  const changedFieldsCounts=beforeForms&&afterForms?{flat:0,plural:0,both:0}:undefined;
  const record=(key:string,kind:ChangeKind,changedFields?:ChangedFields)=>{
    counts[kind]++;if(changedFields&&changedFieldsCounts)changedFieldsCounts[changedFields]++;
    changes.push({key,kind,...(changedFields?{changedFields}:{})});
  };
  for(const [key,value] of Object.entries(after)){
    if(typeof value!=='string')throw new Error('Non-text retained value');
    if(!Object.prototype.hasOwnProperty.call(before,key))record(key,'added');
    else{
      const flatChanged=before[key]!==value,pluralChanged=!equalForms(keyForms(beforeForms,key),keyForms(afterForms,key));
      if(!flatChanged&&!pluralChanged)counts.unchanged++;
      else record(key,'changed',changedFieldsCounts?(flatChanged?(pluralChanged?'both':'flat'):'plural'):undefined);
    }
  }
  for(const [key,value] of Object.entries(before)){
    if(typeof value!=='string')throw new Error('Non-text retained value');
    if(!Object.prototype.hasOwnProperty.call(after,key))record(key,'removed');
  }
  // Stable, locale-independent ordering; key names retain their original spelling.
  changes.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  return {counts,changes,...(changedFieldsCounts?{changedFieldsCounts}:{})};
}

// Match the locale-code syntax accepted by project settings without rewriting a captured code.
const publicationLocaleCode = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const publicationUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Component({
 selector:'ol-ota-bundle',imports:[RouterLink,FormsModule,NgTemplateOutlet],
 styles:[`.bundle-scope,.bundle-key,.bundle-value{overflow-wrap:anywhere}.bundle-list{list-style:none;padding:0}.bundle-row{padding:1rem 0;border-bottom:1px solid #ddd}.bundle-value{white-space:pre-wrap;margin:.5rem 0}.bundle-plural{margin:.65rem 0 0}.bundle-plural dt{font-weight:600}.bundle-plural dd{margin:0 0 .4rem;white-space:pre-wrap;overflow-wrap:anywhere}.bundle-plural-control{display:flex;align-items:center;gap:.45rem;width:fit-content;margin:.6rem 0}.bundle-plural-control input{width:auto;margin:0}.bundle-key-coverage{margin:.75rem 0;padding:.7rem;border:1px solid #cbd5e1;border-radius:.4rem;overflow-wrap:anywhere}.bundle-key-coverage button[aria-disabled=true]{opacity:.65;cursor:default}.bundle-key-coverage button[aria-pressed=true]{border-color:var(--accent,#2563eb);font-weight:600}.bundle-key-coverage h2{font-size:1rem;margin:.65rem 0 .35rem}.bundle-key-export{margin-bottom:1rem}.bundle-key-export p{margin:.5rem 0}.bundle-pages{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}.bundle-link-error{color:#9c2424}.bundle-versions{border-left:2px solid #cbd5e1;padding-left:.75rem;margin:.75rem 0;overflow-wrap:anywhere}.bundle-version-filter{display:flex;align-items:end;flex-wrap:wrap;gap:.45rem .75rem;margin:.6rem 0}.bundle-version-filter label{margin:0;min-width:0;max-width:100%}.bundle-version-filter select{max-width:100%}.bundle-other-locale-versions{margin:.65rem 0}.bundle-other-locale-versions details{margin:.6rem 0 .6rem .8rem}.bundle-other-locale-version-date{display:block;margin-inline-start:1.15em;font-size:.9em}.bundle-versions li{margin:.55rem 0}.bundle-versions li button{margin-inline-start:.45rem}.bundle-compare{margin:.75rem 0;padding:.65rem;background:#fff;border:1px solid #cbd5e1;border-radius:.4rem}.bundle-compare button[name=runLinkedBundleComparison][aria-disabled=true],.bundle-versions button[name=compareBundleVersion][aria-disabled=true]{opacity:.65;cursor:default}.bundle-compare ul{display:flex;gap:.35rem 1rem;flex-wrap:wrap;list-style:none;padding:0;margin:.35rem 0}.bundle-compare-link{margin:.65rem 0;display:flex;align-items:center;flex-wrap:wrap;gap:.45rem .75rem}.bundle-compare-link button{margin:0}.bundle-compare-inspect{display:flex;flex-wrap:wrap;gap:.65rem 1.4rem;margin:.65rem 0}.bundle-compare-inspect-item{display:grid;gap:.2rem}.bundle-compare-pins{margin:.65rem 0}.bundle-compare-pins dl{margin:.5rem 0}.bundle-compare-pins dl>div{margin:.45rem 0}.bundle-compare-pins dt{font-weight:600}.bundle-compare-pins dd{margin:0;overflow-wrap:anywhere}.bundle-compare-summary{margin-top:.65rem}.bundle-assistive-status{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}.bundle-locale-filter{display:flex;flex-wrap:wrap;align-items:end;gap:.45rem .75rem}.bundle-locale-filter label{margin:0;max-width:100%}.bundle-locale-filter input{max-width:100%;box-sizing:border-box}.bundle-empty-status:empty{margin:0}.bundle-field-heading{margin:.65rem 0 .2rem}.bundle-compare-details{margin:.75rem 0}.bundle-compare-details select{max-width:100%}.bundle-group-jumps{margin:.45rem 0}.bundle-group-jumps button[aria-current=page]{border-color:var(--accent)}.bundle-compare-details h2{font-size:1rem;line-height:1.35;margin:.8rem 0 .25rem}.bundle-compare-details ol{padding:0;list-style:none}.bundle-compare-details ol li{border-bottom:1px solid #ddd;padding:.3rem 0;display:flex;flex-wrap:wrap;gap:.25rem .75rem}.bundle-compare-details ol code{white-space:pre-wrap;overflow-wrap:anywhere}.bundle-compare-actions,.bundle-versions-actions{display:flex;gap:.5rem;flex-wrap:wrap}.bundle-search-controls{max-width:38rem;display:grid;grid-template-columns:minmax(9rem,1fr) minmax(0,2fr);gap:.5rem;align-items:end}@media(min-width:521px){.bundle-compare-details .bundle-search-controls{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}.bundle-search-controls input,.bundle-search-controls select{max-width:100%;box-sizing:border-box}.bundle-search-controls button{justify-self:start;grid-column:1 / -1}.bundle-key-filter-actions{grid-column:1 / -1;display:flex;gap:.45rem;flex-wrap:wrap}.bundle-key-filter-actions button[aria-disabled=true],button[name=copyBundleComparisonKeys][aria-disabled=true],button[name=copyBundleMatches][aria-disabled=true]{opacity:.65;cursor:default}.bundle-key-order-scope{align-self:end;margin:.4rem 0}@media(max-width:520px){.bundle-search-controls{grid-template-columns:minmax(0,1fr)}}`],
 template:`
 <header class="bar"><a [routerLink]="['/projects',projectId,'settings']">&larr; Settings</a><h1>OTA bundle</h1></header>
 <main>
   @if(ambiguousLink()){
     <p role="alert" class="bundle-link-error" name="bundleAmbiguousLink">This link has more than one branch or publication ID. No translation values are shown. Open a fresh Inspect link from Settings.</p>
   }@else{
     <p class="bundle-scope">Branch: <code>{{branch}}</code>; version: {{version}}; locale: <code>{{locale}}</code></p>
     <p class="bundle-scope muted" name="bundleIdentity">{{publicationId===undefined?'Unpinned legacy link: branch recreation can select another publication. Open a fresh Inspect link from Settings to pin it.':'Pinned publication ID: '+publicationId}}</p>
     <p class="muted">Read-only retained publication, not live editor content. Empty values and unreviewed translations can be included. Publishing keeps up to 25 recent versions per branch; deleted or pruned bundles cannot be read here. This view does not publish or confirm client delivery.</p>
     <label class="bundle-plural-control"><input type="checkbox" name="includeBundlePluralForms" [ngModel]="includePluralForms()" (ngModelChange)="setIncludePluralForms($event)" [disabled]="loading()||linkedComparisonPending()"> Include published plural forms</label>
     <button type="button" name="refreshBundle" (click)="refresh()" [disabled]="loading()||linkedComparisonPending()" [attr.aria-busy]="loading()">Refresh bundle</button>
     <button type="button" name="downloadBundle" [disabled]="loading() || error() || !bundle()" (click)="download()">Download loaded locale bundle (.json)</button>
     <p class="muted" name="bundleDownloadScope">Downloads all loaded retained translation values in this locale, regardless of search, value filter or page. Includes private translation content and publication context, not live editor changes. An unpinned link remains unpinned in the file. Downloading does not share, publish or confirm client delivery.</p>
     <button type="button" name="resetBundleView" [disabled]="!hasLocalView()" aria-describedby="bundleLocalViewScope" (click)="resetLocalView()">Reset local view</button>
     <p class="muted" id="bundleLocalViewScope" name="bundleLocalViewScope">Clears local search and value filter, restores the default search scope, then returns to the first loaded page. Retained publication, loaded values and full download stay unchanged. This does not refresh, publish or confirm client delivery.</p>
     @if(downloadNotice()){<p role="status" name="bundleDownloadNotice">{{downloadNotice()}}</p>}
     @if(loading()){<p role="status" name="bundleLoading">Loading published bundle...</p>}
     @if(error()){<p role="alert" class="error">Bundle unavailable. Project membership and a retained publication are required. No translation values are shown. Try refreshing.</p>}
     @let link = linkedComparison();
     @if(link === 'invalid'){
         <p role="status" class="muted" name="invalidBundleComparisonLink">This comparison link does not identify two exact publications and a comparison mode. The open bundle is unchanged.</p>
     }@else if(link){
         <section class="bundle-compare" aria-label="Pinned comparison link">
           <p>Linked comparison: {{link.mode==='flat'?'flat text only':'flat text and plural forms'}} for <code>{{branch}}</code> / <code>{{locale}}</code>.</p>
           <button #linkedRunButton type="button" name="runLinkedBundleComparison" aria-describedby="linkedBundleComparisonScope" [attr.aria-disabled]="canRunLinkedComparison()?null:'true'" (click)="runLinkedComparison()">Run linked comparison</button>
           <p class="muted" id="linkedBundleComparisonScope">Checks that both exact publications are still retained and compares them using your current project access.</p>
           <div name="linkedBundleComparisonProgress" role="status" aria-atomic="true">
             @if(linkedComparisonNotice()){
               <p name="linkedBundleComparisonNotice">{{linkedComparisonNotice()}}</p>
             }@else if(linkedComparisonProgress();as progress){
               <p class="muted">{{progress}}</p>
             }
           </div>
           @if(linkedLegacySource()){<ng-container *ngTemplateOutlet="linkedFlatAlternative" />}
         </section>
     }
     <ng-template #linkedFlatAlternative>
       @if(link&&link!=='invalid'&&link.mode==='flat-and-plural'){
         <p><a name="linkedBundleFlatComparison" target="_blank" rel="noopener"
           [routerLink]="['/projects',projectId,'ota',bundle()?.version,locale]"
           [queryParams]="{branch:branch,publicationId:publicationId,compareTo:link.targetId,compareMode:'flat'}">Open the same publications in flat-only mode (new tab)</a></p>
         <p class="muted">Choose Run linked comparison in the new tab. Plural forms will not be compared.</p>
       }
     </ng-template>
     <ng-template #comparisonPanel>
      @if(comparison();as comparisonResult){
        @let view = comparisonView();
        <div class="bundle-compare">
          <div #comparisonStatus tabindex="-1" name="bundleComparisonStatus">
            @if(comparisonResult.status==='loading'){
              <p>Reading v{{comparisonResult.version}} for comparison with v{{bundle()?.version}}...</p>
            }@else if(comparisonResult.status==='error'){
              @if(comparisonFromLink()){
                <p>Could not compare with v{{comparisonResult.version}}. Choose Run linked comparison to retry the same two publications. The open bundle is unchanged.</p>
              }@else{
                <p>Could not compare with v{{comparisonResult.version}}. Retry the same publication, or refresh the version list to check what is still retained. The open bundle is unchanged.</p>
              }
            }@else if(comparisonResult.status==='no-plural'){
              @if(comparisonFromLink()&&link&&link!=='invalid'&&link.mode==='flat-and-plural'){
                <p>v{{comparisonResult.version}} did not capture plural forms. No comparison was made. The open bundle is unchanged.</p>
                <ng-container *ngTemplateOutlet="linkedFlatAlternative" />
              }@else if(!comparisonFromLink()){
                <p>v{{comparisonResult.version}} did not capture plural forms. No comparison was made. The open bundle is unchanged.</p>
                <p><a name="manualBundleFlatComparison" target="_blank" rel="noopener"
                  [routerLink]="['/projects',projectId,'ota',bundle()?.version,locale]"
                  [queryParams]="{branch:branch,publicationId:comparisonResult.fromPublicationId,compareTo:comparisonResult.toPublicationId,compareMode:'flat'}">Open the same publications in flat-only mode (new tab)</a></p>
                <p class="muted">Choose Run linked comparison in the new tab. Or turn off plural comparison in this tab to compare flat text only.</p>
              }
            }@else if(comparisonResult.status==='ready'&&view){
              <p><strong>From v{{view.from.version}} to v{{view.to.version}}</strong> for <code>{{branch}}</code> / <code>{{locale}}</code></p>
              <ul><li>{{view.counts.added}} added</li><li>{{view.counts.removed}} removed</li><li>{{view.counts.changed}} changed</li><li>{{view.counts.unchanged}} unchanged</li></ul>
              @if(comparisonResult.changedFieldsCounts;as fields){
                <p class="bundle-field-heading"><strong>Breakdown of changed keys</strong></p>
                <ul name="bundleComparisonFieldCounts" aria-label="Breakdown of changed keys">
                  <li>{{fields.flat}} flat text only</li><li>{{fields.plural}} plural forms only</li><li>{{fields.both}} flat text and plural forms</li>
                </ul>
              }
              <p class="muted">{{comparisonResult.includePluralForms?'Counts all keys, exact flat text, and stored plural categories and text.':'Counts all keys and exact flat text only. Plural forms are not compared.'}} Search and filters do not change these totals.</p>
            }
          </div>
          <div class="bundle-compare-actions">
            <button #clearComparisonButton type="button" name="clearBundleComparison" (click)="clearComparison(clearComparisonButton)">{{comparisonResult.status==='loading'?'Dismiss pending comparison':'Clear comparison'}}</button>
            @if(comparisonResult.status==='error'&&!comparisonFromLink()){
              <button type="button" name="retryManualBundleComparison" (click)="retryManualComparison(comparisonStatus)">Retry comparison with v{{comparisonResult.version}}</button>
            }
            @if(comparisonResult.status==='ready'){
              <button type="button" name="reverseBundleComparison" aria-describedby="bundleComparisonDirectionScope" (click)="reverseComparison()">Reverse comparison direction</button>
            }
            @if(comparisonResult.status==='ready'&&comparisonResult.changes.length){
              <button type="button" name="toggleBundleComparisonKeys" aria-controls="bundleCompareDetails" [attr.aria-expanded]="comparisonDetails()" (click)="toggleComparisonDetails()">{{comparisonDetails()?'Hide changed keys':'Show changed keys'}}</button>
            }
          </div>
          @if(comparisonResult.status==='ready'){
            @if(view){
              <div class="bundle-compare-link">
                <button type="button" name="copyBundlePinnedComparisonLink" [disabled]="comparisonLinkCopyPending()" aria-describedby="bundleComparisonLinkScope" (click)="copyComparisonLink(comparisonAnchor.href)">{{comparisonLinkCopyPending()?'Copying link...':'Copy pinned comparison link'}}</button>
                <a #comparisonAnchor name="bundlePinnedComparisonLink" target="_blank" rel="noopener" [routerLink]="['/projects',projectId,'ota',view.from.version,locale]"
                  [queryParams]="{branch:branch,publicationId:view.from.publicationId,compareTo:view.to.publicationId,compareMode:comparisonResult.includePluralForms?'flat-and-plural':'flat'}">Open pinned comparison link in a new tab</a>
              </div>
              <p class="muted" id="bundleComparisonLinkScope">The link preserves the exact publications and mode. It does not grant access or send the link to anyone.</p>
              <div name="bundleComparisonInspectPair">
                <div class="bundle-compare-inspect">
                  <div class="bundle-compare-inspect-item">
                    <a name="inspectBundleComparisonFrom" target="_blank" rel="noopener" aria-describedby="bundleComparisonInspectScope bundleComparisonFromTime"
                      [routerLink]="['/projects',projectId,'ota',view.from.version,locale]"
                      [queryParams]="{branch:branch,publicationId:view.from.publicationId}">Inspect From v{{view.from.version}} (new tab)</a>
                    <span class="muted" id="bundleComparisonFromTime">@if(validPublishedTime(view.fromPublishedAt)){Published <time [attr.datetime]="view.fromPublishedAt">{{timeLabel(view.fromPublishedAt)}}</time>}@else{Publication time unavailable}</span>
                  </div>
                  <div class="bundle-compare-inspect-item">
                    <a name="inspectBundleComparisonTo" target="_blank" rel="noopener" aria-describedby="bundleComparisonInspectScope bundleComparisonToTime"
                      [routerLink]="['/projects',projectId,'ota',view.to.version,locale]"
                      [queryParams]="{branch:branch,publicationId:view.to.publicationId}">Inspect To v{{view.to.version}} (new tab)</a>
                    <span class="muted" id="bundleComparisonToTime">@if(validPublishedTime(view.toPublishedAt)){Published <time [attr.datetime]="view.toPublishedAt">{{timeLabel(view.toPublishedAt)}}</time>}@else{Publication time unavailable}</span>
                  </div>
                </div>
                <p class="muted" id="bundleComparisonInspectScope">Each Inspect link opens just that retained locale bundle. This comparison stays here.</p>
              </div>
              @if(comparisonLinkCopyNotice()){<p role="status" name="bundleComparisonLinkCopyNotice">{{comparisonLinkCopyNotice()}}</p>}
              <details class="bundle-compare-pins" name="bundleComparisonPins">
                <summary>Exact publication IDs</summary>
                <dl>
                  <div><dt>From v{{view.from.version}}</dt><dd><code>{{view.from.publicationId}}</code></dd></div>
                  <div><dt>To v{{view.to.version}}</dt><dd><code>{{view.to.publicationId}}</code></dd></div>
                </dl>
              </details>
              @let coverage = comparisonLocaleCoverage();
              @if(coverage){
                <details name="bundleComparisonOtherLocales">
                  <summary>Locale coverage for these publications</summary>
                  <p name="bundleComparisonLocaleCoveragePair">From v{{view.from.version}} to v{{view.to.version}}</p>
                  <p name="bundleComparisonLocaleCoverageActive">Current comparison locale: <code>{{locale}}</code></p>
                  <p name="bundleComparisonLocaleCoverageCounts">Listed for both: {{coverage.both.length}}. From only: {{coverage.fromOnly.length}}. To only: {{coverage.toOnly.length}}.</p>
                  @let shown = visibleComparisonLocaleCoverage();
                  @if(coverage.shared.length||coverage.fromOnly.length||coverage.toOnly.length){
                    <div class="bundle-locale-filter">
                      <label>Filter other locale codes <input #localeFilterInput type="search" maxlength="35" name="bundleComparisonLocaleFilter" aria-describedby="bundleComparisonLocaleFilterScope" [ngModel]="comparisonLocaleFilter()" (ngModelChange)="setComparisonLocaleFilter($event)"></label>
                      <button type="button" name="clearBundleComparisonLocaleFilter" [disabled]="!comparisonLocaleFilter()" (click)="clearComparisonLocaleFilter(localeFilterInput)">Clear locale filter</button>
                    </div>
                    <p class="muted" id="bundleComparisonLocaleFilterScope">Filters the lists below, not the counts or the download.</p>
                  }
                  @if(shown.shared.length){
                    <p class="muted">Compare in a locale listed for both publications. Each link keeps the exact pins, direction and mode. Choose Run in the new tab to check the pair with your current access.</p>
                    <ul>
                      @for(otherLocale of shown.shared;track otherLocale){
                        <li><a name="bundleComparisonLocaleLink" target="_blank" rel="noopener" [attr.aria-label]="'Open pinned comparison for '+otherLocale+' in a new tab'"
                          [routerLink]="['/projects',projectId,'ota',view.from.version,otherLocale]"
                          [queryParams]="{branch:branch,publicationId:view.from.publicationId,compareTo:view.to.publicationId,compareMode:comparisonResult.includePluralForms?'flat-and-plural':'flat'}">{{otherLocale}}</a></li>
                      }
                    </ul>
                  }
                  @if(!coverage.shared.length){<p class="muted">No other locale is listed for both publications.</p>}
                  @if(shown.fromOnly.length){<p class="bundle-scope" name="bundleComparisonFromOnlyLocales">Only listed for From (v{{view.from.version}}): <code>{{shown.fromOnly.join(', ')}}</code></p>}
                  @if(shown.toOnly.length){<p class="bundle-scope" name="bundleComparisonToOnlyLocales">Only listed for To (v{{view.to.version}}): <code>{{shown.toOnly.join(', ')}}</code></p>}
                  <p class="bundle-empty-status" role="status" name="bundleComparisonLocaleFilterEmpty">{{comparisonLocaleFilter().trim()&&!shown.shared.length&&!shown.fromOnly.length&&!shown.toOnly.length?'No other locale codes match. Clear the locale filter to show all.':''}}</p>
                  @if(coverage.fromOnly.length||coverage.toOnly.length){
                    <p class="muted">Only locales listed for both publications can be compared here. These lists come from the loaded publication metadata, not translation values.</p>
                  }
                  <button type="button" name="downloadBundleComparisonLocaleCoverage" aria-describedby="bundleComparisonLocaleCoverageScope" (click)="downloadComparisonLocaleCoverage()">Download locale coverage (.json)</button>
                  <p class="muted" id="bundleComparisonLocaleCoverageScope">Includes the exact publication IDs and locale codes from loaded metadata. No translation counts, keys or values.</p>
                  @if(comparisonLocaleCoverageNotice()){<p role="status" name="bundleComparisonLocaleCoverageNotice">{{comparisonLocaleCoverageNotice()}}</p>}
                </details>
              }
            }
            <p class="muted" id="bundleComparisonDirectionScope">Reversing swaps which version is before and after without changing the open bundle.</p>
            <div class="bundle-key-export bundle-compare-summary">
              <button type="button" name="downloadBundleComparisonSummary" aria-describedby="bundleComparisonSummaryScope" (click)="downloadComparisonSummary()">Download comparison totals (.json)</button>
              <p class="muted" id="bundleComparisonSummaryScope">Includes branch, locale, both publication IDs and full totals. No key names or translation text.</p>
              @if(comparisonSummaryNotice()){<p role="status" name="bundleComparisonSummaryNotice">{{comparisonSummaryNotice()}}</p>}
            </div>
          }
          @if(comparisonResult.status==='ready'&&comparisonDetails()){
            <section class="bundle-compare-details" id="bundleCompareDetails" aria-label="Keys changed between retained publications">
              <p class="muted">Key names and change types only. No translation text from the comparison version is shown here.</p>
              <div class="bundle-search-controls">
                <label>Change type <select name="bundleComparisonFilter" [ngModel]="comparisonFilter()" (ngModelChange)="setComparisonFilter($event)">
                  <option value="all">All changes</option><option value="added">Added</option><option value="removed">Removed</option><option value="changed">{{comparisonResult.includePluralForms?'Changed':'Changed text'}}</option>
                  @if(comparisonResult.includePluralForms){
                    <optgroup label="Changed fields">
                      <option value="flat">Only flat text changed</option><option value="plural">Only plural forms changed</option><option value="both">Flat text and plural forms changed</option>
                    </optgroup>
                  }
                </select></label>
                <label>Find a comparison key <input type="search" maxlength="200" name="bundleComparisonQuery" [ngModel]="comparisonQuery()" (ngModelChange)="searchComparisonKeys($event)"></label>
                <label>Key order <select name="bundleComparisonKeyOrder" aria-describedby="bundleComparisonKeyOrderScope" [ngModel]="comparisonKeyOrder()" (ngModelChange)="setComparisonKeyOrder($event)">
                  <option value="name">Key name</option><option value="type">Added, removed, then changed</option>
                </select></label>
                <p class="muted bundle-key-order-scope" id="bundleComparisonKeyOrderScope">Changes the displayed order only. Downloads stay in key-name order.</p>
                <div class="bundle-key-filter-actions">
                  <button type="button" name="clearBundleComparisonQuery" [disabled]="!comparisonQuery()" (click)="searchComparisonKeys('')">Clear key search</button>
                  <button type="button" name="resetBundleComparisonKeyView" aria-describedby="bundleComparisonKeyResetScope" [attr.aria-disabled]="hasComparisonKeyView()?null:'true'" (click)="resetComparisonKeyView()">Reset key view</button>
                </div>
              </div>
              <p class="muted" id="bundleComparisonKeyResetScope">Resets the key search, change type, order and page without changing the comparison.</p>
              <p role="status" name="bundleComparisonKeyCount">{{filteredComparisonKeys().length}} of {{comparisonResult.changes.length}} keys with changes match. Key search ignores case and keeps accent differences.</p>
              <div class="bundle-compare-actions">
                <button type="button" name="copyBundleComparisonKeys" [attr.aria-disabled]="comparisonKeysCopyPending()||!filteredComparisonKeys().length?'true':null" aria-describedby="bundleComparisonKeysCopyScope" (click)="copyComparisonKeys()">{{comparisonKeysCopyPending()?'Copying key names...':'Copy matching key names'}}</button>
                <button type="button" name="downloadBundleComparisonKeys" [disabled]="!filteredComparisonKeys().length" aria-describedby="bundleComparisonExportScope" (click)="downloadComparisonKeys()">Download comparison keys (.json)</button>
              </div>
              <p class="muted" id="bundleComparisonKeysCopyScope">Copies only matching key names across all pages as a JSON list. Key names may be private.</p>
              <p class="muted" id="bundleComparisonExportScope">Includes both publication IDs and matching keys and change types across all pages. No translation text. Key names may be private.</p>
              <div role="status" aria-atomic="true" name="bundleComparisonKeyActionStatus">
                <p class="bundle-empty-status" name="bundleComparisonKeysCopyNotice">{{comparisonKeysCopyNotice()}}</p>
                @if(comparisonExportNotice()){<p name="bundleComparisonExportNotice">{{comparisonExportNotice()}}</p>}
              </div>
              @if(filteredComparisonKeys().length){
                @if(comparisonGroupJumps().length){
                  <nav class="bundle-pages bundle-group-jumps" aria-label="First page by change type">
                    <span class="muted">First page by type</span>
                    @for(jump of comparisonGroupJumps();track jump.kind){
                      <button type="button" name="bundleComparisonGroupJump" [value]="jump.kind" [attr.aria-current]="jump.page===comparisonPage()?'page':null" (click)="jumpToComparisonGroup(jump.kind)">{{comparisonGroupShortLabels[jump.kind]}}: page {{jump.page+1}}</button>
                    }
                  </nav>
                }
                <nav class="bundle-pages" aria-label="Comparison change pages">
                  <button type="button" name="previousBundleComparisonPage" [disabled]="comparisonPage()===0" (click)="moveComparisonPage(-1)">Previous</button>
                  <span name="bundleComparisonPageStatus" role="status" aria-atomic="true">Page {{comparisonPage()+1}} of {{comparisonPageCount()}}</span>
                  <button type="button" name="nextBundleComparisonPage" [disabled]="comparisonPage()+1>=comparisonPageCount()" (click)="moveComparisonPage(1)">Next</button>
                </nav>
                @if(comparisonKeyOrder()==='type'){
                  @for(group of visibleComparisonKeyGroups();track group.kind){
                    <h2 name="bundleComparisonGroupHeading">{{comparisonKeyGroupLabels[group.kind]}}{{group.continued?' (continued)':''}}</h2>
                    <ng-container *ngTemplateOutlet="comparisonKeyList;context:{$implicit:group.keys}" />
                  }
                }@else{
                  <ng-container *ngTemplateOutlet="comparisonKeyList;context:{$implicit:visibleComparisonKeys()}" />
                }
                <ng-template #comparisonKeyList let-keys>
                  <ol>
                    @for(change of keys;track change.key){
                      <li class="bundle-comparison-key"><code>{{change.key}}</code><span class="muted">{{comparisonKeyLabel(change)}}</span></li>
                    }
                  </ol>
                </ng-template>
              }@else{<p name="emptyBundleComparisonFilter">{{comparisonQuery()?'No key names match this search and change type. Clear key search or choose another change type.':'No keys have this change type.'}}</p>}
            </section>
          }
        </div>
      }
     </ng-template>
     @if(comparisonFromLink()){<ng-container *ngTemplateOutlet="comparisonPanel" />}
     @if(bundle();as b){
       @if(publicationId !== undefined){
         <section #retainedVersionPicker class="bundle-versions" aria-label="Other retained versions">
           <div class="bundle-versions-actions"><button type="button" name="loadBundleVersions" (click)="loadOtherVersions()" [disabled]="versionListState()==='loading'||linkedComparisonPending()" aria-describedby="bundleVersionsScope">{{versionListState()==='idle'?'Find other retained versions':'Refresh retained version list'}}</button>
           @if(versionListState()!=='idle'){<button type="button" name="hideBundleVersions" [disabled]="linkedComparisonPending()" (click)="hideOtherVersions()">Hide version list</button>}</div>
           <p class="muted" id="bundleVersionsScope">Reads publication metadata for this branch, including which locales each retained version lists. Translation values are fetched only if you choose Inspect or Compare.</p>
           <div class="bundle-assistive-status" role="status" aria-atomic="true" name="manualBundleComparisonProgress">{{manualComparisonProgress()}}</div>
           @if(versionListState()==='loading'){<p [attr.role]="linkedComparisonPending()?null:'status'" name="bundleVersionsLoading">Reading retained publication metadata...</p>}
           @if(versionListState()==='error'){<p [attr.role]="linkedComparisonNotice()?null:'status'" name="bundleVersionsError">The version list could not be loaded. Try refreshing it. The current bundle view has not changed.</p>}
           @if(versionListState()==='missing'){<p [attr.role]="linkedComparisonNotice()?null:'status'" name="bundleVersionsMissing">This exact publication is no longer in the retained list for this branch and locale. No alternate links are shown. Open Settings to find a fresh publication.</p>}
           @if(versionListState()==='ready'){
             @if(listedPublicationLocales().length){
               <details name="samePublicationLocales">
                 <summary>{{samePublicationLocales().length?'Other locales in this publication ('+samePublicationLocales().length+')':'Locales in this publication (1)'}}</summary>
                 @if(samePublicationLocales().length){
                   <p class="muted">Open another locale from this exact publication, v{{b.version}} on <code>{{branch}}</code>, in a new tab. No comparison starts.</p>
                 }@else{<p class="muted">The open locale is the only one listed for this publication.</p>}
                 @if(samePublicationLocales().length>1||samePublicationLocaleFilter()){
                   <div class="bundle-locale-filter">
                     <label>Filter locale codes <input #samePublicationLocaleInput type="search" name="samePublicationLocaleFilter" maxlength="35" [ngModel]="samePublicationLocaleFilter()" (ngModelChange)="setSamePublicationLocaleFilter($event)" /></label>
                     <button type="button" name="clearSamePublicationLocaleFilter" [disabled]="!samePublicationLocaleFilter()" (click)="clearSamePublicationLocaleFilter(samePublicationLocaleInput)">Clear locale filter</button>
                   </div>
                   <p class="muted" role="status" aria-atomic="true" name="samePublicationLocaleFilterStatus">{{visibleSamePublicationLocales().length ? visibleSamePublicationLocales().length+' of '+samePublicationLocales().length+' other locale codes match.' : 'No other locale codes match. Clear the locale filter to see all locales in this list.'}}</p>
                 }
                 @if(visibleSamePublicationLocales().length){
                   <ul>
                     @for(code of visibleSamePublicationLocales();track code){
                       <li><a name="inspectSamePublicationLocale" target="_blank" rel="noopener" [attr.aria-label]="'Inspect '+code+' in this publication in a new tab'"
                         [routerLink]="['/projects',projectId,'ota',b.version,code]" [queryParams]="{branch:branch,publicationId:publicationId}">{{code}}</a></li>
                     }
                   </ul>
                 }
                 <button type="button" name="downloadSamePublicationLocaleInventory" aria-describedby="samePublicationLocaleInventoryScope" (click)="downloadPublicationLocaleInventory()">Download locale inventory (.json)</button>
                 <p class="muted" id="samePublicationLocaleInventoryScope">Includes every listed locale code and the exact publication context, regardless of the filter. No translation counts, key names, or values.</p>
                 <p class="bundle-empty-status" role="status" aria-atomic="true" name="samePublicationLocaleInventoryNotice">{{publicationLocaleInventoryNotice()}}</p>
               </details>
             }
             @if(otherVersions().length>1 || versionChoice()){
               <div class="bundle-version-filter">
                 <label>Show retained version <select name="bundleOtherVersionFilter" aria-describedby="bundleOtherVersionFilterScope" [ngModel]="versionChoiceValue(versionChoice())" (ngModelChange)="selectOtherVersion($event)">
                   <option value="">All other versions</option>
                   @if(versionChoiceMissing()&&versionChoice();as missing){<option [value]="versionChoiceValue(missing)">v{{missing.version}} (not in loaded list)</option>}
                   @for(candidate of otherVersions();track candidate.id){<option [value]="versionChoiceValue(candidate)">v{{candidate.version}}</option>}
                 </select></label>
                 <button type="button" name="clearBundleOtherVersionFilter" [disabled]="!versionChoice()" (click)="selectOtherVersion('')">Clear version filter</button>
               </div>
               <p class="muted" id="bundleOtherVersionFilterScope">Narrows the loaded version list only. It does not open a bundle or change an active comparison.</p>
               @if(versionChoiceMissing()&&versionChoice();as missing){
                 <p role="status" name="bundleOtherVersionMissing">The selected v{{missing.version}} publication is not in the loaded list. Clear the filter to reset the version list.</p>
               }@else if(versionChoice()){
                 <p role="status" name="bundleOtherVersionMatch">Showing 1 of {{otherVersions().length}} other retained versions.</p>
               }
             }
             @if(otherVersions().length){
               <p role="status" name="bundleVersionsCount">{{otherVersions().length}} other retained {{otherVersions().length===1?'version':'versions'}} for <code>{{branch}}</code> / <code>{{locale}}</code>.</p>
               @if(searchesPluralForms()){
                 <label class="bundle-plural-control"><input type="checkbox" name="comparePublishedPluralForms" [ngModel]="comparePluralForms()" (ngModelChange)="setComparePluralForms($event)" [disabled]="comparison()?.status==='loading'||linkedComparisonPending()"> Include plural forms in comparisons</label>
                 <p class="muted">Off by default. When on, Compare also checks stored plural categories and exact text. Both publications must have captured plural forms.</p>
               }
               @if(visibleOtherVersions().length){
               <ul name="bundleVersionLinks">
                 @for(candidate of visibleOtherVersions();track candidate.id){
                   <li><a [routerLink]="['/projects',projectId,'ota',candidate.version,locale]" [queryParams]="{branch:branch,publicationId:candidate.id}">Inspect v{{candidate.version}}</a>
                   <span class="muted"> published <time [attr.datetime]="validPublishedTime(candidate.createdAt)?candidate.createdAt:null">{{timeLabel(candidate.createdAt)}}</time></span>
                   <button type="button" name="compareBundleVersion" [value]="candidate.version" [attr.aria-disabled]="comparison()?.status==='loading'||linkedComparisonPending()?'true':null" (click)="compareWith(candidate.id)">Compare v{{candidate.version}}</button></li>
                 }
               </ul>
               }
               @if(!comparisonFromLink()){<ng-container *ngTemplateOutlet="comparisonPanel" />}
             }@else{<p role="status" name="bundleVersionsEmpty">No other retained versions for this branch and locale.</p>}
             @if(versionsWithoutCurrentLocale().length){
               <details class="bundle-other-locale-versions" name="bundleVersionsWithoutCurrentLocale">
                 <summary>Other retained versions without {{locale}} ({{versionsWithoutCurrentLocale().length}})</summary>
                 <p class="muted">These versions do not list <code>{{locale}}</code>. Choose a listed locale to inspect its bundle in a new tab. No comparison starts.</p>
                 @for(candidate of versionsWithoutCurrentLocale();track candidate.id){
                   <details name="bundleVersionWithoutCurrentLocale" [attr.data-version]="candidate.version">
                     <summary>
                       v{{candidate.version}} ({{candidate.locales.length}} {{candidate.locales.length===1?'locale':'locales'}})
                       <span class="muted bundle-other-locale-version-date">
                         @if(validPublishedTime(candidate.createdAt)){
                           Published <time name="bundleOtherLocaleVersionPublished" [attr.datetime]="candidate.createdAt">{{timeLabel(candidate.createdAt)}}</time>
                         }@else{Publication time unavailable}
                       </span>
                     </summary>
                     <ul>
                       @for(code of candidate.locales;track code){
                         <li><a name="inspectOtherLocaleVersion" target="_blank" rel="noopener" [attr.aria-label]="'Inspect '+code+' in v'+candidate.version+' in a new tab'"
                           [routerLink]="['/projects',projectId,'ota',candidate.version,code]" [queryParams]="{branch:branch,publicationId:candidate.id}">{{code}}</a></li>
                       }
                     </ul>
                   </details>
                 }
               </details>
             }
           }
         </section>
       }
       @if(includePluralForms()){
         <p class="muted" name="bundlePluralScope">{{b.pluralForms===null?'This publication did not capture plural forms. The flat translations are still available.':'Showing published plural forms where available. Search includes these forms when searching values. The value filter still uses flat values only. The download includes all loaded forms.'}}</p>
       }
       <p class="bundle-scope muted">Project: {{b.project}}; published <time name="bundlePublishedTime" [attr.datetime]="validPublishedTime(b.publishedAt)?b.publishedAt:null">{{timeLabel(b.publishedAt)}}</time>. {{rows().length}} translation values. Showing {{visibleRows().length}} on page {{page()+1}} of {{pageCount()}}.</p>
       <section class="bundle-key-coverage" aria-label="Current branch key coverage">
         <div class="bundle-compare-actions">
         <button #checkCoverageButton type="button" name="checkBundleKeyCoverage" [attr.aria-disabled]="keyCoverageState()==='loading'?'true':null" aria-describedby="bundleKeyCoverageScope" (click)="checkKeyCoverage()">{{keyCoverageState()==='loading'?'Checking current key names...':keyCoverageState()==='ready'?'Recheck current key coverage':'Check current key coverage'}}</button>
           @if(keyCoverageState()==='loading'){<button type="button" name="cancelBundleKeyCoverage" (click)="cancelKeyCoverage(checkCoverageButton)">Cancel check</button>}
         </div>
         <p class="muted" id="bundleKeyCoverageScope">Checks which current branch key names appear in this retained locale, independent of search and filters. Empty values count as present. No live translation values are read and nothing changes.</p>
         <div role="status" aria-atomic="true" name="bundleKeyCoverageStatus">
           @if(keyCoverageState()==='loading'){<p name="bundleKeyCoverageLoading">Reading current key names...</p>}
           @if(keyCoverageState()==='canceled'){<p name="bundleKeyCoverageCanceled">Key coverage check canceled. The retained locale is unchanged.</p>}
           @if(keyCoverageState()==='error'){<p name="bundleKeyCoverageError">Current key names could not be read. Nothing changed. Try again.</p>}
           @if(keyCoverage();as coverage){
             <p name="bundleKeyCoverageCounts">{{coverage.covered}} of {{coverage.current}} current keys appear in this retained locale. {{coverage.missing.length}} {{coverage.missing.length===1?'key is':'keys are'}} not listed here.</p>
             <p class="muted">Browser received the current key names at <time name="bundleKeyCoverageCheckedTime" [attr.datetime]="coverage.browserCheckedAt">{{timeLabel(coverage.browserCheckedAt)}}</time>. Recheck to get a newer result.</p>
           }
         </div>
         @if(keyCoverage();as coverage){
           <button type="button" name="downloadBundleKeyCoverage" aria-describedby="bundleKeyCoverageDownloadScope" (click)="downloadKeyCoverage()">Download key coverage (.json)</button>
           <p class="muted" id="bundleKeyCoverageDownloadScope">Includes publication context, browser check time, full counts and both lists of differing names. No translation values or search text. Key names may be private.</p>
           @if(keyCoverageNames().length){
             <button type="button" name="copyBundleKeyCoverageNames" [attr.aria-disabled]="keyCoverageCopyPending()||!filteredKeyCoverageNames().length?'true':null" aria-describedby="bundleKeyCoverageCopyScope" (click)="copyKeyCoverageNames()">{{keyCoverageCopyPending()?'Copying key names...':'Copy matching coverage names'}}</button>
             <p class="muted" id="bundleKeyCoverageCopyScope">Copies only matching names from the selected list, across all pages, as a JSON list. Key names may be private.</p>
           }
           <div role="status" aria-atomic="true" name="bundleKeyCoverageActionStatus">
             <p class="bundle-empty-status" name="bundleKeyCoverageCopyNotice">{{keyCoverageCopyNotice()}}</p>
             <p class="bundle-empty-status" name="bundleKeyCoverageDownloadNotice">{{keyCoverageDownloadNotice()}}</p>
           </div>
           @if(coverage.retired.length){<p name="bundleKeyCoverageRetired">{{coverage.retired.length}} published {{coverage.retired.length===1?'key is':'keys are'}} no longer on this branch.</p>}
           @if(coverage.missing.length&&coverage.retired.length){
             <div class="bundle-compare-actions" role="group" aria-label="Show a list of key differences">
               <button type="button" name="showBundleKeyCoverageMissing" [attr.aria-pressed]="keyCoverageSide()==='missing'" (click)="selectKeyCoverageSide('missing')">Missing here ({{coverage.missing.length}})</button>
               <button type="button" name="showBundleKeyCoverageRetired" [attr.aria-pressed]="keyCoverageSide()==='retired'" (click)="selectKeyCoverageSide('retired')">No longer on branch ({{coverage.retired.length}})</button>
             </div>
           }
           @if(keyCoverageNames().length){
             <h2 id="bundleKeyCoverageNamesHeading">{{keyCoverageSide()==='missing'?'Current keys not listed in this retained locale':'Published keys no longer on this branch'}}</h2>
             <div class="bundle-compare-actions">
               <label>Find a coverage key <input #coverageSearch type="search" maxlength="200" name="bundleKeyCoverageQuery" aria-describedby="bundleKeyCoverageQueryScope" [ngModel]="keyCoverageQuery()" (ngModelChange)="searchKeyCoverage($event)" /></label>
               <button type="button" name="clearBundleKeyCoverageQuery" [disabled]="!keyCoverageQuery()" (click)="clearKeyCoverageSearch(coverageSearch)">Clear coverage search</button>
             </div>
             <p class="muted" id="bundleKeyCoverageQueryScope">Searches names in this list only, ignoring case but keeping accent differences. The total counts and download stay unchanged.</p>
             <p class="muted" role="status" aria-atomic="true" name="bundleKeyCoverageMatches">{{filteredKeyCoverageNames().length ? filteredKeyCoverageNames().length+' of '+keyCoverageNames().length+' names match.' : 'No key names match this search. Clear the coverage search'+(coverage.missing.length&&coverage.retired.length?' or choose another list.':'.')}}</p>
             @if(keyCoveragePageCount()>1){
               <nav class="bundle-pages" aria-label="Key coverage pages">
                 <button type="button" name="previousBundleKeyCoveragePage" [attr.aria-disabled]="keyCoveragePage()===0?'true':null" (click)="moveKeyCoveragePage(-1)">Previous</button>
                 <span role="status" aria-atomic="true" name="bundleKeyCoveragePage">Page {{keyCoveragePage()+1}} of {{keyCoveragePageCount()}}</span>
                 <button type="button" name="nextBundleKeyCoveragePage" [attr.aria-disabled]="keyCoveragePage()+1>=keyCoveragePageCount()?'true':null" (click)="moveKeyCoveragePage(1)">Next</button>
               </nav>
             }
             @if(filteredKeyCoverageNames().length){
               <ul [attr.name]="keyCoverageSide()==='missing'?'bundleKeyCoverageMissing':'bundleKeyCoverageRetiredNames'" aria-labelledby="bundleKeyCoverageNamesHeading">
                 @for(name of visibleKeyCoverageNames();track name){<li><code>{{name}}</code></li>}
               </ul>
             }
           }
         }
       </section>
       <label>Published value <select name="bundleValueFilter" [ngModel]="valueFilter()" (ngModelChange)="setValueFilter($event)"><option value="">all values</option><option value="empty">empty values</option><option value="nonempty">non-empty values</option></select></label>
       <button type="button" name="clearBundleValueFilter" [disabled]="!valueFilter()" (click)="setValueFilter('')">Clear value filter</button>
       <p class="muted" name="bundleValueScope">Empty means exactly an empty string in this retained locale. Whitespace is non-empty. Nonstring values are not classified as empty or non-empty; all values and the raw download retain them. This filter does not find missing keys, run QA, read live editor values or confirm client delivery.</p>
       <div class="bundle-search-controls">
         <label>Search in <select name="bundleSearchScope" [ngModel]="searchScope()" (ngModelChange)="setSearchScope($event)">
           <option value="all">Keys and values</option><option value="keys">Keys only</option><option value="values">Values only</option>
         </select></label>
         <label>Search published text <input type="search" name="bundleSearch" maxlength="200" [ngModel]="query()" (ngModelChange)="search($event)" /></label>
         <button type="button" name="clearBundleSearch" [disabled]="!query()" (click)="search('')">Clear search</button>
       </div>
       <p class="muted" role="status" name="bundleMatches">{{filteredRows().length}} of {{rows().length}} values match. Search matches equivalent Unicode spellings and ignores case, but keeps accent differences. It searches {{searchScopeDescription()}} for this locale only and combines with the value filter.</p>
       <div class="bundle-key-export">
         <div class="bundle-compare-actions">
           <button type="button" name="copyBundleMatches" [attr.aria-disabled]="loadedKeysCopyPending()||!filteredRows().length?'true':null" aria-describedby="bundleLoadedKeysCopyScope" (click)="copyLoadedMatchingKeys()">{{loadedKeysCopyPending()?'Copying key names...':'Copy matching key names'}}</button>
           <button type="button" name="downloadBundleMatches" [disabled]="!filteredRows().length" aria-describedby="bundleKeyExportScope" (click)="downloadMatchingKeys()">Download matching keys (.json)</button>
         </div>
         <p class="muted" id="bundleLoadedKeysCopyScope">Copies only matching key names across all pages as a JSON list. Key names may be private.</p>
         <p class="muted" id="bundleKeyExportScope">All matching key names across pages, with publication context. No translation values, plural forms, or search text. Key names may still be private.</p>
         <div role="status" aria-atomic="true" name="bundleLoadedKeyActionStatus">
           <p class="bundle-empty-status" name="bundleLoadedKeysCopyNotice">{{loadedKeysCopyNotice()}}</p>
           @if(keyExportNotice()){<p name="bundleKeyExportNotice">{{keyExportNotice()}}</p>}
         </div>
       </div>
       <nav class="bundle-pages" aria-label="Bundle pages"><button type="button" name="previousBundlePage" [disabled]="page()===0" (click)="changePage(-1)">Previous</button><span>{{page()+1}} / {{pageCount()}}</span><button type="button" name="nextBundlePage" [disabled]="page()+1>=pageCount()" (click)="changePage(1)">Next</button></nav>
       <ul class="bundle-list" aria-live="polite">
         @for(row of visibleRows();track row[0]){
           <li class="bundle-row"><code class="bundle-key">{{row[0]}}</code><pre class="bundle-value">{{row[1]}}</pre>@if(row[1]===''){<span class="muted">Empty value</span>}
             @if(pluralEntries(row[0]);as forms){
               <dl class="bundle-plural" name="bundlePluralForms" aria-label="Published plural forms for {{row[0]}}">
                 @for(form of forms;track form[0]){<dt>{{form[0]}}</dt><dd>@if(form[1]===''){<span class="muted">Empty form</span>}@else {<span [textContent]="form[1]"></span>}</dd>}
               </dl>
             }
           </li>
         }
         @empty{<li class="muted" name="bundleEmpty">{{emptyLabel()}}</li>}
       </ul>
     }
   }
 </main>`,
})
export class OtaBundleComponent implements OnInit,OnDestroy{
 publicationId:string|undefined;projectId='';branch='main';version='';locale='';bundle=signal<OtaBundle|null>(null);rows=signal<[string,string][]>([]);page=signal(0);loading=signal(false);error=signal(false);
 hasLocalView(){return !!this.query()||!!this.valueFilter()||this.searchScope()!=='all'||this.page()!==0;}
 resetLocalView(){if(this.destroyed)return;this.query.set('');this.valueFilter.set('');this.searchScope.set('all');this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.page.set(0);}
 readonly ambiguousLink=signal(false);
 includePluralForms=signal(false);
 query=signal('');valueFilter=signal<''|'empty'|'nonempty'>('');downloadNotice=signal('');
 private loadedKeysCopyEpoch=0;
 readonly loadedKeysCopyNotice=signal('');
 readonly loadedKeysCopyPending=signal(false);
 private resetLoadedKeysCopy(){++this.loadedKeysCopyEpoch;this.loadedKeysCopyNotice.set('');}
 async copyLoadedMatchingKeys(){
   const matches=this.filteredRows();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!this.bundle()||!matches.length||this.loadedKeysCopyPending())return;
   const epoch=this.loadedKeysCopyEpoch;
   this.loadedKeysCopyPending.set(true);this.loadedKeysCopyNotice.set('');this.keyExportNotice.set('');this.downloadNotice.set('');
   let accepted=false;
   try{await navigator.clipboard.writeText(JSON.stringify(matches.map(([key])=>key)));accepted=true;}
   catch{ /* Keep the regular download available. */ }
   finally{
     this.loadedKeysCopyPending.set(false);
     if(!this.destroyed&&this.loadedKeysCopyEpoch===epoch)this.loadedKeysCopyNotice.set(accepted?
       `The browser accepted copying ${matches.length} ${matches.length===1?'key name':'key names'}. Nothing was sent or shared.`:
       'The browser did not confirm copying. Try downloading the matching keys instead.');
   }
 }
 readonly keyCoverageState=signal<'idle'|'loading'|'ready'|'error'|'canceled'>('idle');
 readonly keyCoverage=signal<{current:number;covered:number;missing:string[];retired:string[];browserCheckedAt:string}|null>(null);
 readonly keyCoverageSide=signal<KeyCoverageSide>('missing');
 readonly keyCoveragePage=signal(0);
 readonly keyCoverageDownloadNotice=signal('');
 readonly keyCoverageCopyNotice=signal('');
 readonly keyCoverageCopyPending=signal(false);
 private keyCoverageCopyEpoch=0;
 private resetKeyCoverageCopy(){++this.keyCoverageCopyEpoch;this.keyCoverageCopyNotice.set('');}
 readonly keyCoverageNames=computed(()=>this.keyCoverage()?.[this.keyCoverageSide()]??[]);
 readonly keyCoverageQuery=signal('');
 readonly filteredKeyCoverageNames=computed(()=>{
   const query=canonicalSearchText(this.keyCoverageQuery()),names=this.keyCoverageNames();
   return query?names.filter(name=>canonicalSearchText(name).includes(query)):names;
 });
 readonly keyCoveragePageCount=computed(()=>Math.ceil(this.filteredKeyCoverageNames().length/keyCoveragePageSize));
 readonly visibleKeyCoverageNames=computed(()=>{
   const start=this.keyCoveragePage()*keyCoveragePageSize;
   return this.filteredKeyCoverageNames().slice(start,start+keyCoveragePageSize);
 });
 searchKeyCoverage(value:unknown){
   if(this.destroyed||this.keyCoverageState()!=='ready'||typeof value!=='string')return;
   const query=value.slice(0,200);if(query===this.keyCoverageQuery())return;
   this.keyCoverageQuery.set(query);this.keyCoveragePage.set(0);this.resetKeyCoverageCopy();
 }
 clearKeyCoverageSearch(field:HTMLInputElement){
   if(this.destroyed||this.keyCoverageState()!=='ready'||!this.keyCoverageQuery())return;
   this.searchKeyCoverage('');field.focus();
 }
 selectKeyCoverageSide(side:KeyCoverageSide){
   if(this.destroyed||side===this.keyCoverageSide()||!this.keyCoverage()?.[side].length)return;
   this.keyCoverageSide.set(side);this.keyCoveragePage.set(0);this.resetKeyCoverageCopy();
 }
 moveKeyCoveragePage(delta:-1|1){
   if(this.destroyed||this.keyCoverageState()!=='ready'||(delta!==-1&&delta!==1))return;
   const page=this.keyCoveragePage()+delta;
   if(page>=0&&page<this.keyCoveragePageCount())this.keyCoveragePage.set(page);
 }
 private keyCoverageRead:AbortController|null=null;
 private stopKeyCoverageRead(){const read=this.keyCoverageRead;this.keyCoverageRead=null;read?.abort();}
 private clearKeyCoverageResult(){this.keyCoverage.set(null);this.keyCoverageSide.set('missing');this.keyCoveragePage.set(0);this.keyCoverageQuery.set('');this.keyCoverageDownloadNotice.set('');this.resetKeyCoverageCopy();}
 private resetKeyCoverage(){this.stopKeyCoverageRead();this.keyCoverageState.set('idle');this.clearKeyCoverageResult();}
 cancelKeyCoverage(button:HTMLButtonElement){
   if(this.destroyed||!this.keyCoverageRead||this.keyCoverageState()!=='loading')return;
   this.stopKeyCoverageRead();this.clearKeyCoverageResult();this.keyCoverageState.set('canceled');button.focus();
 }
 async checkKeyCoverage(){
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!this.bundle()||this.keyCoverageState()==='loading')return;
   const read=new AbortController();this.keyCoverageRead=read;
   const currentRead=()=>!this.destroyed&&this.keyCoverageRead===read;
   this.keyCoverageState.set('loading');this.clearKeyCoverageResult();
   try{
     const keys=await this.api.listKeyNames(this.projectId,this.branch,read.signal);
     if(!currentRead())return;
     const browserCheckedAt=new Date().toISOString();
     const published=new Set(this.rows().map(([key])=>key));
     if(!Array.isArray(keys)||keys.some(key=>typeof key!=='string'))throw new Error('Invalid key names');
     const current=Array.from(new Set(keys));
     const currentNames=new Set(current);
     const missing=current.filter(name=>!published.has(name));
     const retired=Array.from(published).filter(name=>!currentNames.has(name));
     if(!missing.length&&retired.length)this.keyCoverageSide.set('retired');
     this.keyCoverage.set({current:current.length,covered:current.length-missing.length,missing,retired,browserCheckedAt});
     this.keyCoverageState.set('ready');
   }catch{
     if(currentRead())this.keyCoverageState.set('error');
   }finally{if(currentRead())this.keyCoverageRead=null;}
 }
 readonly keyExportNotice=signal('');
 readonly searchScope=signal<SearchScope>('all');
 searchesPluralForms=computed(()=>this.includePluralForms() && !!this.bundle()?.pluralForms);
 searchScopeDescription=computed(()=>{
   const scope=this.searchScope();
   if(scope==='keys')return 'published keys only';
   const values=this.searchesPluralForms()?'flat values and loaded plural forms':'flat values';
   return scope==='values'?values:`published keys and ${values}`;
 });
 setSearchScope(value:unknown){
   if(this.destroyed||(value!=='all'&&value!=='keys'&&value!=='values')||value===this.searchScope())return;
   this.searchScope.set(value);this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.page.set(0);
 }
 filteredRows=computed(()=>{
   const query=canonicalSearchText(this.query()),filter=this.valueFilter(),scope=this.searchScope();
   const forms=scope!=='keys'&&this.searchesPluralForms()?this.bundle()?.pluralForms:null;
   if(!query&&!filter)return this.rows();
   return this.rows().filter(([key,value])=>{
     const matchesFilter=!filter||(filter==='empty'?value==='':typeof value==='string'&&value!=='');
     if(!matchesFilter)return false;
     if(!query||(scope!=='values'&&canonicalSearchText(key).includes(query)))return true;
     if(scope==='keys')return false;
     if(typeof value==='string'&&canonicalSearchText(value).includes(query))return true;
     return !!forms&&Object.prototype.hasOwnProperty.call(forms,key)&&Object.values(forms[key]).some(text=>canonicalSearchText(text).includes(query));
   });
 });
 setValueFilter(value:string){if(this.destroyed||!['','empty','nonempty'].includes(value))return;this.valueFilter.set(value as ''|'empty'|'nonempty');this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.page.set(0);}
 emptyLabel(){if(this.valueFilter())return 'No retained values match this value filter and search. Clear value filter or search to show other retained values.';if(!this.query())return 'No translation values in this published locale.';if(this.searchScope()==='keys')return 'No published keys match this search.';if(this.searchScope()==='values')return this.searchesPluralForms()?'No flat values or loaded plural forms match this search.':'No published values match this search.';return this.searchesPluralForms()?'No published keys, flat values, or plural forms match this search.':'No published keys or values match this search.';}
 readonly versionListState=signal<'idle'|'loading'|'ready'|'missing'|'error'>('idle');
 readonly otherVersions=signal<VersionLink[]>([]);
 readonly versionsWithoutCurrentLocale=signal<VersionWithLocales[]>([]);
 readonly versionChoice=signal<VersionLink|null>(null);
 readonly visibleOtherVersions=computed(()=>{
   const choice=this.versionChoice(),versions=this.otherVersions();
   return choice?versions.filter(row=>row.id===choice.id&&row.version===choice.version):versions;
 });
 readonly versionChoiceMissing=computed(()=>!!this.versionChoice()&&!this.visibleOtherVersions().length);
 versionChoiceValue(row:VersionLink|null){return row?`${row.id}:${row.version}`:'';}
 selectOtherVersion(value:unknown){
   if(this.destroyed||this.versionListState()!=='ready'||typeof value!=='string')return;
   if(value===''){this.versionChoice.set(null);return;}
   const selected=this.otherVersions().find(row=>this.versionChoiceValue(row)===value);
   if(selected)this.versionChoice.set(selected);
 }

 readonly comparison=signal<Comparison|null>(null);
 readonly comparisonFromLink=signal(false);
 readonly linkedComparison=signal<ComparisonLink|'invalid'|null>(null);
 readonly linkedComparisonPending=signal(false);
 private readonly linkedComparisonIssue=signal<''|'legacy-source'|'source-read'|'metadata'|'source-not-listed'|'target-not-listed'>('');
 readonly linkedLegacySource=computed(()=>this.linkedComparisonIssue()==='legacy-source');
 readonly linkedComparisonNotice=computed(()=>{
   switch(this.linkedComparisonIssue()){
     case 'legacy-source':return 'The open publication did not capture plural forms. No comparison was made.';
     case 'source-read':return 'The open publication could not supply captured plural forms. No comparison was made.';
     case 'metadata':return 'Could not check the retained version list. Choose Run linked comparison to retry the same two publications. No comparison was made.';
     case 'source-not-listed':return 'The open publication is not in the retained list for this branch and locale. No comparison was made. Open Settings to find a fresh publication.';
     case 'target-not-listed':return 'The linked target is not in the retained list for this branch and locale. No comparison was made. The open bundle is unchanged.';
     default:return '';
   }
 });
 readonly canRunLinkedComparison=computed(()=>!!this.bundle()&&!this.loading()&&!this.error()&&!this.ambiguousLink()&&
   !this.linkedComparisonPending()&&this.versionListState()!=='loading'&&this.comparison()?.status!=='loading');
 async runLinkedComparison(){
   const link=this.linkedComparison();
   if(!link||link==='invalid'||this.destroyed||!this.canRunLinkedComparison())return;
   const current=()=>!this.destroyed&&this.linkedComparison()===link;
   this.linkedComparisonPending.set(true);this.linkedComparisonIssue.set('');this.invalidateComparison();
   try{
     if(link.mode==='flat-and-plural'){
       await this.setIncludePluralForms(true);
       if(!current())return;
       if(!this.searchesPluralForms()){
         this.linkedComparisonIssue.set(this.bundle()?.pluralForms===null?'legacy-source':'source-read');return;
       }
     }
     await this.loadOtherVersions();
     if(!current())return;
     const metadata=this.versionListState();
     if(metadata!=='ready'){
       this.linkedComparisonIssue.set(metadata==='missing'?'source-not-listed':'metadata');return;
     }
     if(!this.otherVersions().some(row=>row.id===link.targetId)){
       this.linkedComparisonIssue.set('target-not-listed');return;
     }
     this.setComparePluralForms(link.mode==='flat-and-plural');
     await this.compareWith(link.targetId,true);
   }finally{if(current())this.linkedComparisonPending.set(false);}
 }

 private readonly comparisonReversed=signal(false);
 readonly comparisonView=computed(()=>{
   const result=this.comparison(),b=this.bundle();
   if(result?.status!=='ready'||!b)return null;
   const open={version:b.version,publicationId:result.fromPublicationId},other={version:result.version,publicationId:result.toPublicationId};
   if(!this.comparisonReversed())return {from:open,to:other,fromPublishedAt:b.publishedAt,toPublishedAt:result.targetPublishedAt,counts:result.counts,changes:result.changes};
   return {from:other,to:open,fromPublishedAt:result.targetPublishedAt,toPublishedAt:b.publishedAt,counts:{...result.counts,added:result.counts.removed,removed:result.counts.added},
     changes:result.changes.map((row):KeyChange=>row.kind==='changed'?row:{...row,kind:row.kind==='added'?'removed':'added'})};
 });
 private readonly retainedLocalesByPublication=signal<ReadonlyMap<string,readonly string[]>>(new Map());
 readonly listedPublicationLocales=computed(()=>{
   if(this.versionListState()!=='ready'||!this.publicationId)return [];
   const codes=this.retainedLocalesByPublication().get(this.publicationId);
   return codes?.includes(this.locale)?codes:[];
 });
 readonly samePublicationLocales=computed(()=>this.listedPublicationLocales().filter(code=>code!==this.locale));
 readonly publicationLocaleInventoryNotice=signal('');
 readonly samePublicationLocaleFilter=signal('');
 readonly visibleSamePublicationLocales=computed(()=>{
   const codes=this.samePublicationLocales(),query=this.samePublicationLocaleFilter().trim().toLowerCase();
   return query?codes.filter(code=>code.toLowerCase().includes(query)):codes;
 });
 setSamePublicationLocaleFilter(value:unknown){
   if(!this.destroyed&&this.samePublicationLocales().length&&typeof value==='string')this.samePublicationLocaleFilter.set(value.slice(0,35));
 }
 clearSamePublicationLocaleFilter(input:HTMLInputElement){
   if(this.destroyed||!this.samePublicationLocales().length||!this.samePublicationLocaleFilter())return;
   this.samePublicationLocaleFilter.set('');input.focus();
 }
 readonly comparisonLocaleCoverage=computed(()=>{
   const view=this.comparisonView();
   if(!view||this.versionListState()!=='ready')return null;
   const locales=this.retainedLocalesByPublication(),from=locales.get(view.from.publicationId),to=locales.get(view.to.publicationId);
   if(!from||!to)return null;
   const fromSet=new Set(from),toSet=new Set(to);
   const both=from.filter(code=>toSet.has(code));
   return {both,shared:both.filter(code=>code!==this.locale),
     fromOnly:from.filter(code=>!toSet.has(code)),toOnly:to.filter(code=>!fromSet.has(code))};
 });
 readonly comparisonLocaleFilter=signal('');
 readonly visibleComparisonLocaleCoverage=computed(()=>{
   const coverage=this.comparisonLocaleCoverage(),query=this.comparisonLocaleFilter().trim().toLowerCase();
   const matches=(code:string)=>code.toLowerCase().includes(query);
   return {shared:coverage?.shared.filter(matches)??[],fromOnly:coverage?.fromOnly.filter(matches)??[],toOnly:coverage?.toOnly.filter(matches)??[]};
 });
 setComparisonLocaleFilter(value:unknown){
   if(!this.destroyed&&this.comparisonLocaleCoverage()&&typeof value==='string')this.comparisonLocaleFilter.set(value.slice(0,35));
 }
 clearComparisonLocaleFilter(input:HTMLInputElement){
   if(this.destroyed||!this.comparisonLocaleCoverage()||!this.comparisonLocaleFilter())return;
   this.comparisonLocaleFilter.set('');input.focus();
 }
 readonly manualComparisonProgress=computed(()=>{
   if(this.comparisonFromLink())return '';
   const result=this.comparison(),open=this.bundle();
   if(!result||!open)return '';
   if(result.status==='loading')return `Comparing v${open.version} to v${result.version}.`;
   if(result.status==='error')return `Could not compare with v${result.version}. Retry the same publication or refresh the version list.`;
   if(result.status==='no-plural')return `v${result.version} did not capture plural forms. See the flat-only option below.`;
   const view=this.comparisonView();
   return view?`Comparison ready: v${view.from.version} to v${view.to.version}.`:'';
 });
 readonly linkedComparisonProgress=computed(()=>{
   if(this.comparisonFromLink()){
     const result=this.comparison(),view=this.comparisonView();
     if(result?.status==='ready'&&view)return `Comparison ready: v${view.from.version} to v${view.to.version}.`;
     if(result?.status==='error')return `Could not compare with v${result.version}. Retry with Run linked comparison.`;
     if(result?.status==='no-plural')return `v${result.version} did not capture plural forms. See the flat-only option below.`;
   }
   return this.linkedComparisonPending()?'Checking the exact publications…':'';
 });
 private comparisonLinkCopyEpoch=0;
 readonly comparisonLinkCopyPending=signal(false);
 readonly comparisonLinkCopyNotice=signal('');
 private resetComparisonLinkCopy(){++this.comparisonLinkCopyEpoch;this.comparisonLinkCopyNotice.set('');}
 async copyComparisonLink(href:string){
   const view=this.comparisonView(),result=this.comparison();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||this.comparisonLinkCopyPending()||!view||result?.status!=='ready'||
      this.publicationId!==result.fromPublicationId)return;
   const epoch=this.comparisonLinkCopyEpoch;
   this.comparisonLinkCopyPending.set(true);this.comparisonLinkCopyNotice.set('');
   let accepted=false;
   try{
     const url=new URL(href);
     const route=['projects',this.projectId,'ota',String(view.from.version),this.locale].map(encodeURIComponent).join('/');
     const expectedPath=new URL(route,document.baseURI).pathname;
     const params={branch:this.branch,publicationId:view.from.publicationId,compareTo:view.to.publicationId,compareMode:result.includePluralForms?'flat-and-plural':'flat'};
     const valid=url.origin===location.origin&&url.pathname===expectedPath&&!url.hash&&!url.username&&!url.password&&
       [...url.searchParams].length===4&&Object.entries(params).every(([name,value])=>url.searchParams.getAll(name).length===1&&url.searchParams.get(name)===value);
     if(valid){await navigator.clipboard.writeText(url.href);accepted=true;}
   }catch{ /* Use bounded feedback and keep the regular link available. */ }
   finally{
     this.comparisonLinkCopyPending.set(false);
     if(!this.destroyed&&epoch===this.comparisonLinkCopyEpoch)this.comparisonLinkCopyNotice.set(accepted?
       'The browser accepted copying the pinned comparison link. The link was not sent or shared.':
       'The browser did not confirm copying the link. Use the link above to open it or copy its address.');
   }
 }
 reverseComparison(){
   const result=this.comparison();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!this.bundle()||result?.status!=='ready'||
      this.publicationId!==result.fromPublicationId)return;
   this.comparisonReversed.update(value=>!value);this.comparisonPage.set(0);this.resetComparisonLinkCopy();this.resetComparisonKeysCopy();
   this.comparisonSummaryNotice.set('');this.comparisonExportNotice.set('');this.comparisonLocaleCoverageNotice.set('');
 }
 readonly comparisonDetails=signal(false);
 readonly comparePluralForms=signal(false);
 setComparePluralForms(value:unknown){
   if(this.destroyed||this.versionListState()!=='ready'||!this.searchesPluralForms()||typeof value!=='boolean'||value===this.comparePluralForms()||this.comparison()?.status==='loading')return;
   this.invalidateComparison();this.comparePluralForms.set(value);
 }
 private comparisonKeysCopyEpoch=0;
 readonly comparisonKeysCopyNotice=signal('');
 readonly comparisonKeysCopyPending=signal(false);
 private resetComparisonKeysCopy(){++this.comparisonKeysCopyEpoch;this.comparisonKeysCopyNotice.set('');}
 async copyComparisonKeys(){
   const result=this.comparison(),matches=this.filteredComparisonKeys();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!this.comparisonDetails()||
     result?.status!=='ready'||this.publicationId!==result.fromPublicationId||!matches.length||this.comparisonKeysCopyPending())return;
   const epoch=this.comparisonKeysCopyEpoch;
   this.comparisonKeysCopyPending.set(true);this.comparisonKeysCopyNotice.set('');this.comparisonExportNotice.set('');
   let accepted=false;
   try{await navigator.clipboard.writeText(JSON.stringify(matches.map(row=>row.key)));accepted=true;}
   catch{ /* Keep the regular download available. */ }
   finally{
     this.comparisonKeysCopyPending.set(false);
     if(!this.destroyed&&this.comparisonKeysCopyEpoch===epoch)this.comparisonKeysCopyNotice.set(accepted?
       `The browser accepted copying ${matches.length} ${matches.length===1?'key name':'key names'}. Nothing was sent or shared.`:
       'The browser did not confirm copying. Try downloading the comparison keys instead.');
   }
 }
 readonly comparisonExportNotice=signal('');
 readonly comparisonSummaryNotice=signal('');
 readonly comparisonLocaleCoverageNotice=signal('');
 readonly comparisonFilter=signal<ComparisonFilter>('all');
 readonly comparisonKeyOrder=signal<ComparisonKeyOrder>('name');
 readonly comparisonQuery=signal('');
 readonly comparisonPage=signal(0);
 readonly filteredComparisonKeys=computed(()=>{
   const result=this.comparisonView(),filter=this.comparisonFilter(),query=canonicalSearchText(this.comparisonQuery());
   if(!result)return [];
   if(filter==='all'&&!query)return result.changes;
   return result.changes.filter(row=>(isFieldsFilter(filter)?row.kind==='changed'&&row.changedFields===filter:filter==='all'||row.kind===filter)&&(!query||canonicalSearchText(row.key).includes(query)));
 });
 readonly comparisonPageCount=computed(()=>Math.max(1,Math.ceil(this.filteredComparisonKeys().length/comparisonPageSize)));
 private readonly orderedComparisonKeys=computed(()=>{
   const keys=this.filteredComparisonKeys();
   if(this.comparisonKeyOrder()==='name')return keys;
   const byType:Record<ChangeKind,KeyChange[]>={added:[],removed:[],changed:[]};
   for(const key of keys)byType[key.kind].push(key);
   return byType.added.concat(byType.removed,byType.changed);
 });
 readonly visibleComparisonKeys=computed(()=>this.orderedComparisonKeys().slice(this.comparisonPage()*comparisonPageSize,(this.comparisonPage()+1)*comparisonPageSize));
 readonly comparisonKeyGroupLabels:Record<ChangeKind,string>={added:'Added keys',removed:'Removed keys',changed:'Changed keys'};
 readonly comparisonGroupShortLabels:Record<ChangeKind,string>={added:'Added',removed:'Removed',changed:'Changed'};
 readonly comparisonGroupJumps=computed(()=>{
   if(this.comparisonKeyOrder()!=='type')return [];
   const keys=this.orderedComparisonKeys(),jumps:{kind:ChangeKind;page:number}[]=[];
   for(let i=0;i<keys.length;i++){
     if(i===0||keys[i].kind!==keys[i-1].kind)jumps.push({kind:keys[i].kind,page:Math.floor(i/comparisonPageSize)});
   }
   return jumps.length>1&&jumps.some(jump=>jump.page!==jumps[0].page)?jumps:[];
 });
 jumpToComparisonGroup(kind:ChangeKind){
   if(this.destroyed||!this.comparisonDetails()||this.comparison()?.status!=='ready')return;
   const jump=this.comparisonGroupJumps().find(option=>option.kind===kind);
   if(jump)this.comparisonPage.set(jump.page);
 }
 readonly visibleComparisonKeyGroups=computed(()=>{
   if(this.comparisonKeyOrder()!=='type')return [];
   const start=this.comparisonPage()*comparisonPageSize,previous=this.orderedComparisonKeys()[start-1];
   const groups:ComparisonKeyGroup[]=[];
   for(const key of this.visibleComparisonKeys()){
     const group=groups[groups.length-1];
     if(group?.kind===key.kind)group.keys.push(key);
     else groups.push({kind:key.kind,continued:!group&&previous?.kind===key.kind,keys:[key]});
   }
   return groups;
 });
 toggleComparisonDetails(){
   const result=this.comparison();if(this.destroyed||result?.status!=='ready'||!result.changes.length)return;
   this.comparisonExportNotice.set('');this.resetComparisonKeysCopy();this.comparisonDetails.update(open=>!open);
 }
 setComparisonFilter(value:unknown){
   const result=this.comparison();
   if(this.destroyed||!this.comparisonDetails()||result?.status!=='ready'||value===this.comparisonFilter())return;
   if(value!=='all'&&value!=='added'&&value!=='removed'&&value!=='changed'&&!(result.includePluralForms&&isFieldsFilter(value)))return;
   this.comparisonFilter.set(value);this.comparisonPage.set(0);this.comparisonExportNotice.set('');this.resetComparisonKeysCopy();
 }
 searchComparisonKeys(value:unknown){
   if(this.destroyed||!this.comparisonDetails()||this.comparison()?.status!=='ready'||typeof value!=='string')return;
   const query=value.slice(0,200);if(query===this.comparisonQuery())return;
   this.comparisonQuery.set(query);this.comparisonPage.set(0);this.comparisonExportNotice.set('');this.resetComparisonKeysCopy();
 }
 setComparisonKeyOrder(value:unknown){
   if(this.destroyed||!this.comparisonDetails()||this.comparison()?.status!=='ready'||
     (value!=='name'&&value!=='type')||value===this.comparisonKeyOrder())return;
   this.comparisonKeyOrder.set(value);this.comparisonPage.set(0);
 }
 hasComparisonKeyView(){return !!this.comparisonQuery()||this.comparisonFilter()!=='all'||this.comparisonKeyOrder()!=='name'||this.comparisonPage()!==0;}
 resetComparisonKeyView(){
   if(this.destroyed||!this.comparisonDetails()||this.comparison()?.status!=='ready'||!this.hasComparisonKeyView())return;
   this.comparisonQuery.set('');this.comparisonFilter.set('all');this.comparisonKeyOrder.set('name');this.comparisonPage.set(0);this.comparisonExportNotice.set('');this.resetComparisonKeysCopy();
 }
 comparisonKeyLabel(change:KeyChange):string{
   if(change.kind==='added')return 'Added';
   if(change.kind==='removed')return 'Removed';
   if(change.changedFields==='both')return 'Flat text and plural forms changed';
   if(change.changedFields==='plural')return 'Only plural forms changed';
   if(change.changedFields==='flat')return 'Only flat text changed';
   return 'Changed text';
 }
 moveComparisonPage(delta:-1|1){
   if(this.destroyed||!this.comparisonDetails()||this.comparison()?.status!=='ready'||(delta!==-1&&delta!==1))return;
   this.comparisonPage.update(page=>Math.max(0,Math.min(this.comparisonPageCount()-1,page+delta)));
 }
 private resetComparisonDetails(){this.comparisonReversed.set(false);this.resetComparisonLinkCopy();this.resetComparisonKeysCopy();this.comparisonSummaryNotice.set('');this.comparisonExportNotice.set('');this.comparisonLocaleCoverageNotice.set('');this.comparisonLocaleFilter.set('');this.comparisonDetails.set(false);this.comparisonFilter.set('all');this.comparisonQuery.set('');this.comparisonKeyOrder.set('name');this.comparisonPage.set(0);}
 private comparisonEpoch=0;
 @ViewChild('linkedRunButton',{read:ElementRef}) private linkedRunButton?:ElementRef<HTMLButtonElement>;
 @ViewChild('retainedVersionPicker',{read:ElementRef}) private retainedVersionPicker?:ElementRef<HTMLElement>;
 clearComparison(trigger?:HTMLButtonElement){
   if(this.destroyed)return;
   const result=this.comparison(),linked=this.comparisonFromLink();
   const owner=trigger?.ownerDocument,hadFocus=owner?.activeElement===trigger;
   this.invalidateComparison();
   if(!trigger||!owner||!hadFocus||!result)return;
   if(linked){this.linkedRunButton?.nativeElement.focus();return;}
   // A pending manual comparison had disabled the picker buttons until this render.
   const epoch=this.comparisonEpoch,version=String(result.version);
   owner.defaultView?.requestAnimationFrame(()=>{
     const picker=this.retainedVersionPicker?.nativeElement,active=owner.activeElement;
     if(this.destroyed||this.comparisonEpoch!==epoch||!picker?.isConnected||(active!==owner.body&&active!==trigger))return;
     const match=Array.from(picker.querySelectorAll<HTMLButtonElement>('button[name=compareBundleVersion]'))
       .find(button=>button.value===version&&!button.disabled&&button.getAttribute('aria-disabled')!=='true');
     (match??picker.querySelector<HTMLSelectElement>('select[name=bundleOtherVersionFilter]')??
       picker.querySelector<HTMLButtonElement>('button[name=loadBundleVersions]:enabled'))?.focus();
   });
 }
 retryManualComparison(status:HTMLElement){
   const failed=this.comparison();
   if(this.destroyed||this.comparisonFromLink()||failed?.status!=='error'||this.publicationId!==failed.fromPublicationId||
     this.comparePluralForms()!==failed.includePluralForms||!this.otherVersions().some(row=>row.id===failed.toPublicationId&&row.version===failed.version))return;
   void this.compareWith(failed.toPublicationId);
   if(this.comparison()?.status==='loading')status.focus();
 }
 private invalidateComparison(){++this.comparisonEpoch;this.resetComparisonDetails();this.comparisonFromLink.set(false);this.comparison.set(null);}
 async compareWith(id:string,fromLink=false){
   const {projectId,branch,locale,publicationId}=this,before=this.bundle();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!before||!publicationId||
     this.versionListState()!=='ready'||this.comparison()?.status==='loading'||(!fromLink&&this.linkedComparisonPending()))return;
   const candidate=this.otherVersions().find(row=>row.id===id);
   if(!candidate||candidate.id===publicationId)return;
   const withPlurals=this.comparePluralForms(),beforeForms=before.pluralForms;
   if(withPlurals&&(!beforeForms||!this.searchesPluralForms()||!this.validPluralBundle(before)))return;
   const epoch=++this.comparisonEpoch,current=()=>!this.destroyed&&epoch===this.comparisonEpoch;
   this.resetComparisonDetails();this.comparisonFromLink.set(fromLink);this.comparison.set({status:'loading',version:candidate.version});
   try{
     const args=[projectId,branch,String(candidate.version),locale,candidate.id] as const;
     const other=await (withPlurals?this.api.getOtaBundle(...args,true):this.api.getOtaBundle(...args));
     if(!current())return;
     if(withPlurals&&other.pluralForms===null){this.comparison.set({status:'no-plural',version:candidate.version,fromPublicationId:publicationId,toPublicationId:candidate.id});return;}
     if(withPlurals&&!this.validPluralBundle(other))throw new Error('Invalid plural comparison payload');
     const result=compareValues(before.translations,other.translations,withPlurals?beforeForms??undefined:undefined,withPlurals?other.pluralForms??undefined:undefined);
     this.comparison.set({status:'ready',version:candidate.version,targetPublishedAt:other.publishedAt,fromPublicationId:publicationId,toPublicationId:candidate.id,
       ...(withPlurals?{includePluralForms:true as const}:{}),...result});
   }catch{if(current())this.comparison.set({status:'error',version:candidate.version,fromPublicationId:publicationId,toPublicationId:candidate.id,includePluralForms:withPlurals});}
 }
 private versionListEpoch=0;
 hideOtherVersions(){if(!this.destroyed)this.clearVersionList();}
 private clearVersionList(){this.publicationLocaleInventoryNotice.set('');this.samePublicationLocaleFilter.set('');this.versionChoice.set(null);this.invalidateComparison();this.comparePluralForms.set(false);++this.versionListEpoch;this.otherVersions.set([]);this.versionsWithoutCurrentLocale.set([]);this.retainedLocalesByPublication.set(new Map());this.versionListState.set('idle');}
 async loadOtherVersions(){
   const {projectId,branch,locale,publicationId}=this, loaded=this.bundle();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!loaded||!publicationId||
     !publicationUuid.test(publicationId)||loaded.branch!==branch||loaded.locale!==locale||loaded.version!==Number(this.version)||
     this.versionListState()==='loading')return;
   const epoch=++this.versionListEpoch,version=loaded.version,current=()=>!this.destroyed&&epoch===this.versionListEpoch;
   this.invalidateComparison();this.publicationLocaleInventoryNotice.set('');this.otherVersions.set([]);this.versionsWithoutCurrentLocale.set([]);this.retainedLocalesByPublication.set(new Map());this.versionListState.set('loading');
   try{
     const publications=await this.api.listOtaPublications(projectId);
     if(!current())return;
     const branchRows=publications.filter(row=>row.branch===branch);
     if(branchRows.some(row=>typeof row.id!=='string'||!publicationUuid.test(row.id)||!Number.isSafeInteger(row.version)||row.version<1||row.version>2147483647)||
       new Set(branchRows.map(row=>row.id.toLowerCase())).size!==branchRows.length||new Set(branchRows.map(row=>row.version)).size!==branchRows.length){
       this.versionListState.set('error');return;
     }
     const readyRows:VersionWithLocales[]=branchRows.map(({id,version,createdAt,locales})=>({id,version,createdAt,
       locales:Array.isArray(locales)?[...new Set(locales.filter(code=>typeof code==='string'&&publicationLocaleCode.test(code)))].sort():[],
     })).sort((a,b)=>b.version-a.version);
     const candidates=readyRows.filter(row=>row.locales.includes(locale));
     // Do not offer a recreated branch's versions if the current pin vanished.
     if(!candidates.some(row=>row.id===publicationId&&row.version===version)){
       this.versionListState.set('missing');return;
     }
     this.retainedLocalesByPublication.set(new Map(candidates.map(({id,locales})=>[id,locales])));
     this.otherVersions.set(candidates.filter(row=>row.id!==publicationId).map(({id,version,createdAt})=>({id,version,createdAt})));
     this.versionsWithoutCurrentLocale.set(readyRows.filter(row=>row.locales.length&&!row.locales.includes(locale)));
     this.versionListState.set('ready');
   }catch{if(current())this.versionListState.set('error');}
 }
 private generation=0;private destroyed=false;private sub?:Subscription;
 constructor(private readonly route:ActivatedRoute,private readonly api:ApiService,@Inject(LOCALE_ID) private readonly displayLocale='en-US'){}
 validPublishedTime(value:unknown):value is string{return typeof value==='string'&&!!value.trim()&&Number.isFinite(Date.parse(value));}
 timeLabel(value:unknown):string{if(!this.validPublishedTime(value))return 'Publication time unavailable';try{const pipe=new DatePipe(this.displayLocale);return `${pipe.transform(value,'medium')} ${pipe.transform(value,'z')}`;}catch{return 'Publication time unavailable';}}
 ngOnInit(){
   // Angular can emit query and path updates separately within one navigation.
   // Wait for the final pair before reading any retained bundle.
   this.sub=combineLatest([this.route.paramMap,this.route.queryParamMap]).pipe(auditTime(0,asapScheduler)).subscribe(([p,q])=>{
     const projectId=p.get('id')??'',branches=q.getAll('branch'),publications=q.getAll('publicationId');
     if(branches.length>1||publications.length>1){this.rejectAmbiguousLink(projectId);return;}
     const targets=q.getAll('compareTo'),modes=q.getAll('compareMode');
     const link:ComparisonLink|'invalid'|null=!targets.length&&!modes.length?null:
       targets.length===1&&modes.length===1&&publicationUuid.test(publications[0]??'')&&publicationUuid.test(targets[0])&&
       targets[0].toLowerCase()!==publications[0].toLowerCase()&&(modes[0]==='flat'||modes[0]==='flat-and-plural')?
       {targetId:targets[0],mode:modes[0]}:'invalid';
     this.visit(projectId,branches[0]??'main',p.get('version')??'',p.get('locale')??'',publications[0],link);
   });
 }
 private setLinkedComparison(link:ComparisonLink|'invalid'|null){this.linkedComparison.set(link);this.linkedComparisonPending.set(false);this.linkedComparisonIssue.set('');}
 private clearLocalScope(){this.query.set('');this.valueFilter.set('');this.searchScope.set('all');this.includePluralForms.set(false);}
 private rejectAmbiguousLink(projectId:string){
   if(this.destroyed)return;
   ++this.generation;this.projectId=projectId;this.setLinkedComparison(null);this.clearLocalScope();this.clearLoadedBundle();
   this.loading.set(false);this.error.set(false);this.ambiguousLink.set(true);
 }
 visit(projectId:string,branch:string,version:string,locale:string,publicationId?:string,link:ComparisonLink|'invalid'|null=null){
   if(this.destroyed)return;
   this.projectId=projectId;this.branch=branch;this.version=version;this.locale=locale;this.publicationId=publicationId;
   this.ambiguousLink.set(false);this.setLinkedComparison(link);this.clearLocalScope();void this.reload();
 }
 search(query:string){if(this.destroyed)return;this.query.set(query.slice(0,200));this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.page.set(0);}
 visibleRows(){return this.filteredRows().slice(this.page()*50,(this.page()+1)*50);}
 pageCount(){return Math.max(1,Math.ceil(this.filteredRows().length/50));}
 changePage(delta:number){if(this.destroyed)return;this.page.set(Math.max(0,Math.min(this.pageCount()-1,this.page()+delta)));}
 refresh(){if(!this.loading())void this.reload();}
 async setIncludePluralForms(value:boolean){
   if(this.destroyed||this.ambiguousLink()||this.loading()||typeof value!=='boolean'||value===this.includePluralForms())return;
   this.includePluralForms.set(value);await this.reload();
 }
 pluralEntries(key:string):[string,string][]|null{
   const forms=this.includePluralForms()?this.bundle()?.pluralForms:null;
   return forms&&Object.prototype.hasOwnProperty.call(forms,key)?Object.entries(forms[key]):null;
 }
 private validPluralBundle(b:OtaBundle){
   const forms=b.pluralForms;
   return forms===null||!!forms&&typeof forms==='object'&&!Array.isArray(forms)&&
     Object.entries(forms).every(([key,entries])=>Object.prototype.hasOwnProperty.call(b.translations,key)&&!!entries&&typeof entries==='object'&&!Array.isArray(entries)&&
       Object.prototype.hasOwnProperty.call(entries,'other')&&Object.entries(entries).every(([category,value])=>['zero','one','two','few','many','other'].includes(category)&&typeof value==='string'));
 }
 private clearLoadedBundle(){this.resetKeyCoverage();this.clearVersionList();this.downloadNotice.set('');this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.bundle.set(null);this.rows.set([]);this.page.set(0);}
 async reload(){
   if(this.destroyed||this.ambiguousLink())return;
   const generation=++this.generation,{projectId,branch,version,locale,publicationId}=this,includePlural=this.includePluralForms(),current=()=>!this.destroyed&&generation===this.generation;
   this.linkedComparisonIssue.set('');this.clearLoadedBundle();this.error.set(false);this.loading.set(true);
   try{
     const b=includePlural?await this.api.getOtaBundle(projectId,branch,version,locale,publicationId,true):await this.api.getOtaBundle(projectId,branch,version,locale,publicationId);
     if(current()){
       if(includePlural&&!this.validPluralBundle(b))throw new Error('Invalid plural bundle response');
       this.rows.set(Object.entries(b.translations));this.bundle.set(b);
     }
   }
   catch{if(current())this.error.set(true);}
   finally{if(current())this.loading.set(false);}
 }
 private saveLocalJson(content:unknown,filename:string){
   let url:string|undefined;
   try{
     url=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:'application/json;charset=utf-8'}));
     const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;anchor.click();
   }finally{if(url)URL.revokeObjectURL(url);}
 }
 download(){
   const b=this.bundle();if(this.destroyed||this.loading()||this.error()||!b)return;
   this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.comparisonExportNotice.set('');this.comparisonSummaryNotice.set('');this.comparisonLocaleCoverageNotice.set('');
   try{
     this.saveLocalJson({schemaVersion:1,projectId:this.projectId,publicationId:this.publicationId??null,scope:'all-loaded-retained-locale-values',bundle:{project:b.project,branch:b.branch,locale:b.locale,version:b.version,publishedAt:b.publishedAt,translations:b.translations,...(this.includePluralForms()?{pluralForms:b.pluralForms}:{})}},'ota-locale-bundle.json');
     this.downloadNotice.set('Download requested for the loaded retained locale bundle. This does not confirm the file was saved, shared or delivered to clients.');
   }catch{this.downloadNotice.set('Download could not be started. Try again from the current locale bundle.');}
 }
 downloadMatchingKeys(){
   const b=this.bundle();if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!b)return;
   const matches=this.filteredRows();if(!matches.length)return;
   this.resetLoadedKeysCopy();
   this.downloadNotice.set('');this.comparisonExportNotice.set('');this.comparisonSummaryNotice.set('');this.comparisonLocaleCoverageNotice.set('');
   try{
     this.saveLocalJson({schemaVersion:1,scope:'matching-retained-locale-keys',projectId:this.projectId,
       publicationId:this.publicationId??null,branch:b.branch,locale:b.locale,version:b.version,
       matchCount:matches.length,loadedKeyCount:this.rows().length,keys:matches.map(([key])=>key)},'ota-matching-keys.json');
     this.keyExportNotice.set(`Download requested for ${matches.length} matching ${matches.length===1?'key':'keys'}. This does not confirm the file was saved or shared.`);
   }catch{this.keyExportNotice.set('Matching keys could not be downloaded. Try again from this view.');}
 }
 async copyKeyCoverageNames(){
   const names=this.filteredKeyCoverageNames();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!this.bundle()||this.keyCoverageState()!=='ready'||!names.length||this.keyCoverageCopyPending())return;
   const epoch=this.keyCoverageCopyEpoch;
   this.keyCoverageCopyPending.set(true);this.keyCoverageCopyNotice.set('');this.keyCoverageDownloadNotice.set('');
   let accepted=false;
   try{await navigator.clipboard.writeText(JSON.stringify(names));accepted=true;}
   catch{ /* The full key coverage download remains available. */ }
   finally{
     this.keyCoverageCopyPending.set(false);
     if(!this.destroyed&&epoch===this.keyCoverageCopyEpoch)this.keyCoverageCopyNotice.set(accepted?
       `The browser accepted copying ${names.length} ${names.length===1?'key name':'key names'}. Nothing was sent or shared.`:
       'The browser did not confirm copying. You can still download the full key coverage report.');
   }
 }
 downloadKeyCoverage(){
   const b=this.bundle(),coverage=this.keyCoverage();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!b||!coverage||this.keyCoverageState()!=='ready')return;
   this.resetKeyCoverageCopy();
   try{
     this.saveLocalJson({schemaVersion:1,scope:'retained-ota-current-branch-key-coverage',projectId:this.projectId,
       branch:b.branch,locale:b.locale,publication:{version:b.version,publicationId:this.publicationId??null},browserCheckedAt:coverage.browserCheckedAt,
       counts:{current:coverage.current,present:coverage.covered,missing:coverage.missing.length,noLongerOnBranch:coverage.retired.length},
       missingNames:coverage.missing,noLongerOnBranchNames:coverage.retired},'ota-branch-key-coverage.json');
     this.keyCoverageDownloadNotice.set('Download requested for key coverage. This does not confirm the file was saved or shared.');
   }catch{this.keyCoverageDownloadNotice.set('Key coverage could not be downloaded. Try again from this view.');}
 }
 downloadPublicationLocaleInventory(){
   const b=this.bundle(),publicationId=this.publicationId,locales=this.listedPublicationLocales();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!b||!publicationId||!locales.length)return;
   try{
     this.saveLocalJson({schemaVersion:1,scope:'retained-ota-publication-locale-inventory',projectId:this.projectId,
       branch:b.branch,version:b.version,publicationId,activeLocale:b.locale,localeCount:locales.length,locales},'ota-publication-locales.json');
     this.publicationLocaleInventoryNotice.set('Download requested for the locale inventory. This does not confirm the file was saved or shared.');
   }catch{this.publicationLocaleInventoryNotice.set('Locale inventory could not be downloaded. Try again from this view.');}
 }
 downloadComparisonLocaleCoverage(){
   const result=this.comparison(),view=this.comparisonView(),coverage=this.comparisonLocaleCoverage();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||result?.status!=='ready'||!view||!coverage||
     this.publicationId!==result.fromPublicationId)return;
   this.downloadNotice.set('');this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.comparisonSummaryNotice.set('');this.comparisonExportNotice.set('');
   try{
     this.saveLocalJson({schemaVersion:1,scope:'retained-ota-comparison-locale-coverage',projectId:this.projectId,branch:this.branch,
       from:view.from,to:view.to,sharedLocales:coverage.both,fromOnlyLocales:coverage.fromOnly,toOnlyLocales:coverage.toOnly},'ota-comparison-locale-coverage.json');
     this.comparisonLocaleCoverageNotice.set('Download requested for locale coverage. This does not confirm the file was saved or shared.');
   }catch{this.comparisonLocaleCoverageNotice.set('Locale coverage could not be downloaded. Try again from this view.');}
 }
 downloadComparisonSummary(){
   const result=this.comparison(),b=this.bundle();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!b||result?.status!=='ready'||
     this.publicationId!==result.fromPublicationId)return;
   const view=this.comparisonView();if(!view)return;
   this.downloadNotice.set('');this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.comparisonExportNotice.set('');this.comparisonLocaleCoverageNotice.set('');
   try{
     this.saveLocalJson({schemaVersion:1,scope:'retained-ota-comparison-totals',projectId:this.projectId,
       branch:b.branch,locale:b.locale,from:view.from,to:view.to,comparisonMode:result.includePluralForms?'flat-and-plural':'flat',
       totalCounts:view.counts,...(result.changedFieldsCounts?{totalChangedFields:result.changedFieldsCounts}:{})},'ota-comparison-totals.json');
     this.comparisonSummaryNotice.set('Download requested for comparison totals. This does not confirm the file was saved or shared.');
   }catch{this.comparisonSummaryNotice.set('Comparison totals could not be downloaded. Try again from this view.');}
 }
 downloadComparisonKeys(){
   const result=this.comparison(),b=this.bundle();
   if(this.destroyed||this.ambiguousLink()||this.loading()||this.error()||!b||!this.comparisonDetails()||result?.status!=='ready'||
     this.publicationId!==result.fromPublicationId)return;
   const view=this.comparisonView(),changes=this.filteredComparisonKeys(),filter=this.comparisonFilter();if(!view||!changes.length)return;
   this.resetComparisonKeysCopy();
   this.downloadNotice.set('');this.keyExportNotice.set('');this.resetLoadedKeysCopy();this.comparisonSummaryNotice.set('');this.comparisonLocaleCoverageNotice.set('');
   try{
     this.saveLocalJson({schemaVersion:1,scope:'filtered-retained-ota-comparison-keys',projectId:this.projectId,
       branch:b.branch,locale:b.locale,from:view.from,to:view.to,...(result.includePluralForms?{comparisonMode:'flat-and-plural'}:{}),changeType:isFieldsFilter(filter)?'changed':filter,
       ...(isFieldsFilter(filter)?{changedFieldsFilter:filter}:{}),
       ...(this.comparisonQuery()?{keyNameSearch:true}:{}),totalCounts:view.counts,
       ...(result.changedFieldsCounts?{totalChangedFields:result.changedFieldsCounts}:{}),matchCount:changes.length,changes:changes.map(({key,kind,changedFields})=>({key,kind,...(changedFields?{changedFields}:{})}))},'ota-comparison-keys.json');
     this.comparisonExportNotice.set(`Download requested for ${changes.length} ${changes.length===1?'key':'keys'} with changes. This does not confirm the file was saved or shared.`);
   }catch{this.comparisonExportNotice.set('Comparison keys could not be downloaded. Try again from this view.');}
 }
 ngOnDestroy(){this.destroyed=true;++this.generation;this.stopKeyCoverageRead();this.clearVersionList();this.sub?.unsubscribe();}
}
