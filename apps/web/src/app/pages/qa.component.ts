import { Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { auditTime, combineLatest, Subscription } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService, BranchInfo, Project, QaIssue } from '../api.service';
import { canonicalSearchText } from '../canonical-search-text';

const pluralForms = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;
type PluralForm = typeof pluralForms[number];

@Component({
  selector: 'ol-qa',
  imports: [FormsModule, RouterLink],
  styles: [` .table-scroll:focus-visible {outline:2px solid #2563eb;outline-offset:2px;} .qa-table.qa-empty {min-width:0;} .qa-empty thead {display:none;} .qa-table.qa-empty td:nth-child(-n+3) {white-space:normal;max-width:none;} .qa-table { width:100%; min-width:680px; border-collapse:collapse; } .qa-table th,.qa-table td { text-align:left; padding:.5rem; vertical-align:top; border-bottom:1px solid #e5e7eb; } .qa-table td { overflow-wrap:anywhere; } .qa-table th:nth-child(-n+3),.qa-table td:nth-child(-n+3) { white-space:nowrap; } `],
  template: `
    <header class="bar">
      <a [routerLink]="['/projects', projectId]" class="back">&larr; Editor</a>
      <h1>QA checks</h1>
      <select aria-label="QA branch" name="qaBranch" style="min-width:0;max-width:100%" [attr.aria-busy]="branchesLoading()" [disabled]="!branch() && branchesLoading()" [ngModel]="branch()" (ngModelChange)="branch.set($event); void fetch()">
        @if(!branch()){<option value="" disabled>Choose a branch</option>}
        @if(branchMissing()){<option [value]="branch()">Selected branch outside options</option>}
        @for (b of branches(); track b.id) { <option [value]="b.name">{{ b.name }}</option> }
      </select>
    </header>
    <main [attr.aria-busy]="loading()">
      @if(branch()){<p class="muted" name="qaBranchScope">Checks cover saved translations on branch {{ branch() }} only.</p>}
      @if(editorBranch(); as selected){
        <p><a name="openQaBranchInEditor" [routerLink]="['/projects',projectId]" [queryParams]="{branchId:selected.id}">Open {{selected.name}} in Editor</a></p>
      } @else if(branch()) {
        <p class="muted">To fix findings, open Editor and select this branch.</p>
      }
      @if(branchMissing() || localeMissing()){<p class="muted" role="status" name="qaRetainedScope" style="overflow-wrap:anywhere">Selected scope outside loaded options: @if(branchMissing()){branch {{branch()}}; } @if(localeMissing()){locale {{locale()}}; } Selections and loaded findings are retained, not verified as currently available. Option refresh does not run checks again. Choose another scope to change it.</p>}
      @if(branchMissing()){<button type="button" name="refreshQaBranches" [disabled]="branchesLoading()" (click)="void loadBranches()">Refresh branch options</button>}
      @if(localeMissing()){<button type="button" name="refreshQaLocales" [disabled]="localesLoading()" (click)="void loadLocales()">Refresh locale options</button>}
      @if (branchesLoading()) { <p role="status" name="qaBranchesLoading">Loading branch options. Main checks load independently.</p> }
      @if (branchesError() && branch()) { <p role="alert" class="error" name="qaBranchesError">Branch options unavailable. Current checks remain available.</p><button type="button" name="retryQaBranches" (click)="void loadBranches()">Retry branch options</button> }
      @if (linkedBranchUnavailable() && !branch()) {
        <p class="error" role="alert" name="qaLinkedBranchUnavailable">The linked branch is unavailable. Checks did not run on another branch. Choose a branch or retry this link.</p>
        <button type="button" (click)="retryLinkedBranch()">Retry linked branch</button>
      }
      @if (error(); as e) { <p class="error" role="alert">{{ e }}</p><button type="button" name="retryQa" (click)="void fetch()">Retry QA checks</button> }
      @if (localesLoading()) { <p role="status" name="qaLocalesLoading">Loading locale filter options. Checks load independently.</p> }
      @if (localesError()) { <p class="error" role="alert" name="qaLocalesError">Locale filter options unavailable. Checks remain available.</p><button type="button" name="retryQaLocales" (click)="void loadLocales()">Retry locale options</button> }
      <div class="toolbar">
        <select aria-label="Filter by locale" name="qaLocale" style="min-width:0;max-width:100%" [attr.aria-busy]="localesLoading()" [ngModel]="locale()" (ngModelChange)="locale.set($event); void fetch()">
          <option value="">all target locales</option>
          @if(localeMissing()){<option [value]="locale()">Selected locale outside options</option>}
          @for (l of targetLocales(); track l) { <option [value]="l">{{ l }}</option> }
        </select>
        @if (!error() && branch()) { <button type="button" name="refreshQa" [disabled]="loading()" (click)="refresh()">Run checks again</button> }
        @if (!loading() && !error() && branch()) { <span class="muted" name="qaCount">{{ issues().length }} issue{{ issues().length === 1 ? '' : 's' }}</span> }
      </div>
      <div class="toolbar">
        <label>Issue type <select name="qaType" [ngModel]="issueType()" (ngModelChange)="setIssueType($event)"><option value="">all issue types</option><option value="unknown">Unknown issue</option>@for(type of issueTypes;track type){<option [value]="type">{{ label(type) }}</option>}</select></label>
        <button type="button" name="clearQaType" [disabled]="!issueType()" (click)="setIssueType('')">Clear type filter</button>
        <label>Plural form <select name="qaPluralFilter" [ngModel]="pluralFilter()" (ngModelChange)="setPluralFilter($event)">
          <option value="">all findings</option><option value="any">any plural form</option>
          @for (form of pluralForms; track form) { <option [value]="form">{{ form }}</option> }
        </select></label>
        @if (!loading() && !error() && branch()) { <span class="muted" role="status" name="qaTypeCount">{{ visibleIssues().length }} of {{ issues().length }} loaded findings shown. Local filters do not run checks again.</span> }
      </div>
      <label>Find in loaded keys, locales or details <input type="search" name="qaSearch" maxlength="200" [ngModel]="query()" (ngModelChange)="setQuery($event)" /></label>
      <button type="button" name="clearQaSearch" [disabled]="!query()" (click)="setQuery('')">Clear search</button>
      <p class="muted" name="qaSearchScope">Search matches equivalent Unicode spellings and ignores case, but keeps accent differences. It searches loaded findings, combines with the issue-type and plural-form filters, and does not run checks again.</p>
      <button type="button" name="clearAllQaFilters" [disabled]="!hasFilters()" aria-describedby="clearAllQaFiltersScope" (click)="clearFilters()">Clear all local filters</button>
      <p class="muted" id="clearAllQaFiltersScope" name="clearAllQaFiltersScope">Clears loaded-finding search, issue type and plural form only. Branch, locale and loaded findings stay. This does not run checks again, refresh options or download findings.</p>
      <button type="button" name="downloadQa" [disabled]="loading() || !!error() || !branch()" (click)="download()">Download findings (.json)</button>
      <p class="muted" name="qaDownloadScope">Downloads all loaded findings for the current project, branch and locale, regardless of local search, issue type or plural form. It does not include newer server changes or live editor drafts. The file can contain private project text. Downloading does not share it.</p>
      @if (downloadNotice()) { <p role="status" name="qaDownloadNotice">{{ downloadNotice() }}</p> }
      @if (loading()) { <p role="status" name="qaLoading">Loading QA checks...</p> }
      @if (!loading() && !error() && branch()) {
      <p class="muted" id="qaTableScrollHelp">On narrow screens, focus the findings table and use Left or Right arrow keys to scroll across columns.</p>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Loaded QA findings" aria-describedby="qaTableScrollHelp"><table class="qa-table" [class.qa-empty]="!visibleIssues().length">
        <thead><tr><th scope="col">Key</th><th scope="col">Locale</th><th scope="col">Issue</th><th scope="col">Detail</th></tr></thead>
        <tbody>
          @for (i of visibleIssues(); track $index) {
            <tr>
              <td>
                @if (editorBranch(); as selected) {
                  @if (i.keyId) { <a class="qa-key" [routerLink]="['/projects',projectId]" [queryParams]="{branchId:selected.id,qaKeyId:i.keyId,qaLocale:i.locale,qaCategory:i.pluralCategory}" [attr.aria-label]="'Open ' + i.key + ' for ' + i.locale + (i.pluralCategory ? ', ' + i.pluralCategory + ' form' : '') + ' in Editor on ' + selected.name">{{ i.key }}</a> }
                  @else { <code>{{ i.key }}</code> }
                } @else { <code class="qa-key">{{ i.key }}</code> }
              </td>
              <td><code>{{ i.locale }}</code></td>
              <td><span [class]="badgeClass(i.type)">{{ label(i.type) }}</span></td>
              <td class="muted">{{ i.detail }}</td>
            </tr>
          } @empty {
            <tr name="qaEmpty"><td colspan="4" class="muted">{{ emptyLabel() }}</td></tr>
          }
        </tbody>
      </table></div> }
    </main>
  `,
})
export class QaComponent implements OnInit, OnDestroy {
  projectId = '';
  issues = signal<QaIssue[]>([]);
  readonly issueTypes:QaIssue['type'][]=['untranslated','placeholder_mismatch','max_length','whitespace','number_mismatch','html_mismatch'];
  issueType=signal<QaIssue['type']|'unknown'|''>('');
  readonly pluralForms = pluralForms;
  pluralFilter = signal<PluralForm | 'any' | ''>('');
  setPluralFilter(value: unknown) {
    if (!this.destroyed && (value === '' || value === 'any' || this.isPluralForm(value))) this.pluralFilter.set(value);
  }
  private isPluralForm(value: unknown): value is PluralForm {
    return typeof value === 'string' && pluralForms.some(form => form === value);
  }
  query=signal('');
  setQuery(value:string){if(!this.destroyed)this.query.set(value.slice(0,200));}
  visibleIssues = computed(() => {
    const type = this.issueType(), form = this.pluralFilter(), query = canonicalSearchText(this.query().trim());
    if (!type && !form && !query) return this.issues();
    return this.issues().filter(issue =>
      (!type || (type === 'unknown' ? !this.knownIssueType(issue.type) : issue.type === type)) &&
      (!form || (form === 'any' ? this.isPluralForm(issue.pluralCategory) : issue.pluralCategory === form)) &&
      (!query || [issue.key, issue.locale, issue.detail].some(value =>
        typeof value === 'string' && canonicalSearchText(value).includes(query))));
  });
  setIssueType(type:string) {if(!this.destroyed&&(type===''||type==='unknown'||this.knownIssueType(type)))this.issueType.set(type as QaIssue['type']|'unknown'|'');}
  hasFilters(){return !!this.query()||!!this.issueType()||!!this.pluralFilter();}
  clearFilters(){if(this.destroyed)return;this.query.set('');this.issueType.set('');this.pluralFilter.set('');}
  targetLocales = signal<string[]>([]);
  locale = signal('');
  branch=signal('main');branches=signal<BranchInfo[]>([]);branchesLoading=signal(false);branchesError=signal(false);
  private branchGeneration=0;
  localesLoading=signal(false);
  localesError=signal(false);
  private localeGeneration=0;
  loading = signal(true);
  error = signal('');downloadNotice=signal('');

  constructor(private route: ActivatedRoute, private api: ApiService) {}

  private subscription?: Subscription;
  private generation=0;
  private projectGeneration=0;
  private destroyed=false;

  linkedBranchUnavailable = signal(false);
  private linkedBranchIds: string[] = [];

  ngOnInit() {
    const query = this.route.queryParamMap;
    if (!query) {
      this.subscription = this.route.paramMap.subscribe(params => { void this.loadProject(params.get('id') ?? ''); });
      return;
    }
    // Angular can emit query parameters and project parameters separately for
    // a single navigation. Never read a mixed old-project/new-link scope.
    this.subscription = combineLatest([this.route.paramMap, query]).pipe(auditTime(0)).subscribe(([params, query]) => {
      void this.loadProject(params.get('id') ?? '', query.getAll('branchId'));
    });
  }
  retryLinkedBranch() { if (!this.branch() && !this.branchesLoading()) void this.loadProject(this.projectId, this.linkedBranchIds); }

  async loadProject(projectId: string, linkedBranchIds: string[] = []) {
    if (this.destroyed) return;
    const scope = ++this.projectGeneration;
    this.projectId = projectId;
    this.linkedBranchIds = linkedBranchIds;
    this.linkedBranchUnavailable.set(false);
    this.locale.set(''); this.targetLocales.set([]); this.branch.set(linkedBranchIds.length ? '' : 'main');
    this.branches.set([]); this.clearFilters();
    this.loading.set(true); this.error.set(''); this.issues.set([]); this.downloadNotice.set('');
    const branchRead = this.loadBranches(), localeRead = this.loadLocales();
    if (!linkedBranchIds.length) {
      await Promise.all([branchRead, localeRead, this.fetch()]);
      return;
    }
    await branchRead;
    if (this.destroyed || scope !== this.projectGeneration) return;
    const [id] = linkedBranchIds;
    const selected = id && linkedBranchIds.length === 1 ? this.branches().find(branch => branch.id === id) : undefined;
    if (!selected) {
      this.linkedBranchUnavailable.set(true); this.loading.set(false);
      await localeRead;
      return;
    }
    this.branch.set(selected.name);
    await Promise.all([localeRead, this.fetch()]);
  }
  editorBranch = computed(() => !this.branchesLoading() && !this.branchesError()
    ? this.branches().find(option => option.name === this.branch() && !!option.id) : undefined);
  branchMissing(){return !!this.branch()&&!this.branches().some(branch=>branch.name===this.branch());}
  localeMissing(){return !!this.locale()&&!this.targetLocales().includes(this.locale());}

  async loadBranches() {
    if(this.destroyed)return;
    const scope=this.projectGeneration,generation=++this.branchGeneration,projectId=this.projectId;
    const current=()=>!this.destroyed&&scope===this.projectGeneration&&generation===this.branchGeneration;
    this.branchesLoading.set(true);this.branchesError.set(false);
    try { const branches=await this.api.listBranches(projectId);if(current())this.branches.set(branches); }
    catch {if(current())this.branchesError.set(true);}
    finally {if(current())this.branchesLoading.set(false);}
  }
  async loadLocales() {
    if(this.destroyed)return;
    const scope=this.projectGeneration,generation=++this.localeGeneration,projectId=this.projectId;
    const current=()=>!this.destroyed&&scope===this.projectGeneration&&generation===this.localeGeneration;
    this.localesLoading.set(true);this.localesError.set(false);
    try {const p:Project=await this.api.getProject(projectId);if(current())this.targetLocales.set(p.locales.map(l=>l.code).filter(c=>c!==p.baseLocale));}
    catch {if(current())this.localesError.set(true);}
    finally {if(current())this.localesLoading.set(false);}
  }
  ngOnDestroy() { this.destroyed=true;++this.generation;++this.projectGeneration;this.subscription?.unsubscribe(); }

  refresh() { if(!this.loading())void this.fetch(); }

  async fetch() {
    if(this.destroyed || !this.branch())return;
    const generation=++this.generation,scope=this.projectGeneration,projectId=this.projectId,locale=this.locale()||undefined,branch=this.branch();
    const current=()=>!this.destroyed&&scope===this.projectGeneration&&generation===this.generation;
    this.loading.set(true);this.error.set('');this.issues.set([]);this.downloadNotice.set('');
    try {
      const res=await this.api.runQa(projectId,locale,branch);
      if(current())this.issues.set(res.issues);
    } catch { if(current())this.error.set('QA checks unavailable. No findings are shown. Retry checks or reload this page.'); }
    finally { if(current())this.loading.set(false); }
  }

  download() {
    if(this.destroyed||this.loading()||this.error()||!this.branch())return;
    let url:string|undefined;
    try {
      const content=JSON.stringify({schemaVersion:1,projectId:this.projectId,branch:this.branch(),locale:this.locale()||null,issues:this.issues()},null,2)+'\n';
      url=URL.createObjectURL(new Blob([content],{type:'application/json;charset=utf-8'}));
      const anchor=document.createElement('a');anchor.href=url;anchor.download='qa-findings.json';anchor.click();
      this.downloadNotice.set('Download requested for the loaded findings. This does not confirm the file was saved or shared.');
    } catch { this.downloadNotice.set('Download could not be started. Try again from the current findings.'); }
    finally {if(url)URL.revokeObjectURL(url);}
  }

  emptyLabel() { if(this.pluralFilter())return 'No loaded findings match the current filters. Choose all findings in the plural form filter or clear all local filters.';if(this.query().trim())return 'No loaded findings match this search and current issue-type filter. Clear search or type filter to show other loaded findings.';if(this.issueType())return 'No loaded findings of type '+this.label(this.issueType() as QaIssue['type'])+' in the current branch and locale scope. Clear type filter to show all loaded findings.';return (this.locale() ? 'No QA issues found for ' + this.locale() : 'No QA issues found') + ' on branch ' + this.branch(); }

  knownIssueType(type:unknown):type is QaIssue['type'] { return typeof type==='string'&&this.issueTypes.includes(type as QaIssue['type']); }

  badgeClass(type: unknown): string {
    return 'qa-badge qa-' + (this.knownIssueType(type) ? type : 'unknown');
  }

  label(type: unknown): string {
    switch (type) {
      case 'untranslated': return 'Untranslated';
      case 'placeholder_mismatch': return 'Placeholder mismatch';
      case 'max_length': return 'Too long';
      case 'whitespace': return 'Whitespace';
      case 'number_mismatch': return 'Number mismatch';
      case 'html_mismatch': return 'HTML mismatch';
      default: return 'Unknown issue';
    }
  }
}
