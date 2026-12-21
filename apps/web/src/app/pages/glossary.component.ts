import { Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService, GlossaryTermItem, Project } from '../api.service';

// Compare canonical forms without changing the search field or loaded rows.
const glossarySearchText = (value: string) => value.normalize('NFC').toLowerCase().normalize('NFC');

@Component({
  selector: 'ol-glossary',
  imports: [FormsModule, RouterLink],
  styles: [`
    .new-term-rules { white-space:normal; overflow-wrap:anywhere; }
    @media (max-width: 600px) {
      .glossary-table, .glossary-table tbody, .glossary-table tr, .glossary-table td { display:block; width:100%; box-sizing:border-box; }
      .glossary-table thead { display:none; }
      .glossary-table tr { padding:0.75rem 0; border-bottom:1px solid #dce1ea; }
      .glossary-table td { padding:0.3rem 0; overflow-wrap:anywhere; }
      .glossary-table td[data-label]::before { content:attr(data-label); display:block; font-size:0.8rem; font-weight:600; margin-bottom:0.2rem; }
      .glossary-table input { width:100%; min-width:0; box-sizing:border-box; }
    }
  `],
  template: `
    <header class="bar">
      <a [routerLink]="['/projects', projectId]" class="back">&larr; Editor</a>
      <h1>Glossary</h1>
    </header>
    <main [attr.aria-busy]="loading()">
      @if (createNotice(); as message) { <p role="status" name="glossaryCreateNotice">{{ message }}</p> }
      @if (createUnknown()) { <p class="error" role="alert" name="glossaryCreateUnknown">Adding term outcome unconfirmed. Your new-term form is kept here. Copy local translation drafts, then refresh the glossary and check the list before adding again. Do not repeat the request without checking.</p> }
      @if (error(); as e) { @if (!createUnknown() || e !== 'Adding term failed. Check the glossary before trying again.') { <p class="error" role="alert">{{ e }}</p> } }
      <section class="panel">
        <h2>New term</h2>
        @if (hasNewTermDraft()) { <p role="status" name="glossaryNewTermDraft">{{ newTermDraftLabel() }}</p> }
        <form class="task-form" [attr.aria-busy]="creating()" (ngSubmit)="create()">
          <input aria-label="Term" placeholder="e.g. checkout" aria-describedby="newGlossaryTermRules" [attr.aria-invalid]="!!term() && !validNewTerm()" name="gTerm"
            [ngModel]="term()" (ngModelChange)="formDraftEdited();draftDownloadNotice.set('');term.set($event)" required />
          <input aria-label="Notes (optional)" placeholder="Context for translators" aria-describedby="newGlossaryTermRules" [attr.aria-invalid]="!validNewNotes()" name="gNotes"
            [ngModel]="notes()" (ngModelChange)="formDraftEdited();draftDownloadNotice.set('');notes.set($event)" />
          <label class="dnt"><input type="checkbox" name="gDnt"
            [ngModel]="doNotTranslate()" (ngModelChange)="formDraftEdited();draftDownloadNotice.set('');doNotTranslate.set($event)" /> do not translate</label>
          <button class="primary" type="submit" [disabled]="!validNewTerm() || !validNewNotes() || creating() || createUnknown()">Add term</button>
          @if (creating()) { <span role="status" name="glossaryCreating">Adding term...</span> }
        </form>
        <p class="muted new-term-rules" id="newGlossaryTermRules" name="newGlossaryTermRules">New term: 1-200 characters; optional notes: up to 1,000 characters using the API count. Outer whitespace is trimmed when adding. Text is not truncated or automatically added. These fields create a new glossary term, not an edit to loaded terms.</p>
        @if((term() && !validNewTerm()) || !validNewNotes()){<p class="new-term-rules" role="status" name="newGlossaryTermInvalid">Correct the term or notes before adding. Invalid text and your do-not-translate choice are kept here and not sent.</p>}
        <button type="button" name="downloadNewTermDraft" (pointerdown)="$event.preventDefault()" [disabled]="!newTermDownloadReady()" (click)="downloadNewTermDraft()">Download new-term form (.json)</button>
        <p class="muted" name="newTermDownloadScope">Backs up only the current local term, notes and do-not-translate choice, not loaded terms or translations. Available independently of glossary reads and row saves. Not imported here; does not add, retry or confirm a term. Unconfirmed creation stays unconfirmed. The file can contain private text; downloading does not share it.</p>
        @if (newTermDownloadNotice()) { <p role="status" name="newTermDownloadNotice">{{newTermDownloadNotice()}}</p> }
        <button type="button" name="resetNewTermDraft" (pointerdown)="$event.preventDefault()" [disabled]="!newTermResetReady()" (click)="askNewTermReset()">Discard local new-term form</button>
        @if (newTermResetPending()) { <section role="group" aria-label="Discard local new-term form" name="newTermResetConfirm">
          <p>Discard the current local term, notes and do-not-translate choice? Copy or download first to keep them. This cannot be undone here. Loaded translation drafts and server terms are not changed. Unconfirmed changes stay unconfirmed.</p>
          <div class="toolbar"><button type="button" name="keepNewTermDraft" (pointerdown)="$event.preventDefault()" (click)="cancelNewTermReset()">Keep form</button>
          <button type="button" name="confirmNewTermReset" (pointerdown)="$event.preventDefault()" (click)="confirmNewTermReset()">Discard local form</button></div>
        </section> }
        @if (newTermResetNotice()) { <p role="status" name="newTermResetNotice">{{newTermResetNotice()}}</p> }
      </section>
      @if (listError()) { <p class="error" role="alert" name="glossaryListError">Glossary unavailable. No terms are shown. Retry this read or reload the page.</p><button type="button" name="retryGlossaryList" (click)="void fetch()">Retry glossary</button> }
      @if (loading()) { <p role="status" name="glossaryListLoading">Loading glossary...</p> }
      @if (localesError()) { <p class="error" role="alert" name="glossaryLocalesError">Translation columns unavailable. Terms remain available.</p><button type="button" name="retryGlossaryLocales" (click)="void loadLocales()">Retry translation columns</button> }
      @if (localesLoading()) { <p role="status" name="glossaryLocalesLoading">Loading translation columns...</p> }
      @if (!listError()) { <button type="button" name="refreshGlossaryList" [disabled]="loading() || mutationsPending()" (click)="refresh()">Refresh glossary</button><p class="muted" name="glossaryRefreshHint">Refresh replaces translation fields with server values. Your new-term draft stays here.</p> }
      @if(localReset();as pending){<section role="region" aria-label="Confirm local text reset" name="glossaryResetConfirmation"><p>Discard unsaved local translation text for "{{pending.row.term}}"? This restores the last loaded or confirmed values in this page only. It does not read newer server values or undo server changes. Copy or download the local draft first if you need it.</p><button type="button" name="confirmGlossaryLocalReset" (pointerdown)="$event.preventDefault()" (click)="confirmLocalReset()">Discard local translation text</button><button type="button" name="cancelGlossaryLocalReset" (pointerdown)="$event.preventDefault()" (click)="localReset.set(null)">Keep local text</button></section>}
      <button type="button" name="downloadGlossaryDraft" (pointerdown)="$event.preventDefault()" [disabled]="!draftDownloadReady()" (click)="downloadDraft()">Download local glossary draft (.json)</button>
      <p class="muted" name="glossaryDraftScope">Backup of all loaded local terms, notes and translation text, regardless of search or attention filter, plus your new-term form. Includes private content and may include unsaved or unconfirmed changes. For reference only, not an import or proof of server state. Copy text separately while loading or saving. Downloading does not share or save changes to the project.</p>
      @if(draftDownloadNotice()){<p role="status" name="glossaryDraftNotice">{{draftDownloadNotice()}}</p>}
      <div class="toolbar" role="group" aria-label="Filter glossary attention" name="glossaryAttentionFilters">
        <button type="button" name="glossaryAttentionAll" (pointerdown)="$event.preventDefault()" [class.primary]="attention()==='all'" [attr.aria-pressed]="attention()==='all'" (click)="setAttention('all')">All loaded terms</button>
        <button type="button" name="glossaryAttentionSave" (pointerdown)="$event.preventDefault()" [class.primary]="attention()==='save'" [attr.aria-pressed]="attention()==='save'" (click)="setAttention('save')">Save unconfirmed</button>
        <button type="button" name="glossaryAttentionDelete" (pointerdown)="$event.preventDefault()" [class.primary]="attention()==='delete'" [attr.aria-pressed]="attention()==='delete'" (click)="setAttention('delete')">Delete unconfirmed</button>
      </div>
      <p class="muted" name="glossaryAttentionScope">Attention filters show only outcomes recorded as unconfirmed in this page, combined with text search. They do not read current server state, retry requests or clear uncertainty. Copy or download local drafts before refreshing to recover.</p>
      <label>Find in loaded terms, notes or translations <input type="search" name="glossarySearch" maxlength="200" [ngModel]="query()" (ngModelChange)="search($event)" /></label>
      <button type="button" name="clearGlossarySearch" [disabled]="!query()" (click)="search('')">Clear search</button>
      @if (!loading() && !listError()) { <p class="muted" role="status" name="glossaryMatches">{{ visibleTerms().length }} of {{ terms().length }} terms match. Text search matches equivalent Unicode spellings and ignores case, but keeps accent differences. It searches loaded rows and local translation text, applies the attention filter, and does not read newer server changes.</p> }
      @if (termEdit(); as edit) {
        <section class="panel" aria-label="Edit loaded glossary term" style="overflow-wrap:anywhere;min-width:0">
          <h2>Edit glossary term</h2>
          <p class="muted" name="termEditScope">Local term, notes and do-not-translate choice for loaded term {{edit.id}} in project {{edit.projectId}}. Save sends term and notes, plus the do-not-translate choice only when changed. Translations are not sent. This is not a fresh permission check or newer server state. Text is not saved automatically or restored after leaving. Copy or download this local edit before closing or reopening.</p>
          <label>Term <input name="editGlossaryTerm" aria-describedby="termEditRules" [attr.aria-invalid]="!validTermEditText()" style="width:100%;box-sizing:border-box" [disabled]="termEditSaving()" [ngModel]="termEditTerm()" (ngModelChange)="termEditDownloadResult.set(null);termEditTerm.set($event)" /></label>
          <label>Notes <textarea name="editGlossaryNotes" aria-describedby="termEditRules" rows="3" style="width:100%;box-sizing:border-box" [disabled]="termEditSaving()" [ngModel]="termEditNotes()" (ngModelChange)="termEditDownloadResult.set(null);termEditNotes.set($event)"></textarea></label>
          <label class="dnt" style="display:flex;align-items:center;gap:0.5rem"><input style="width:auto;margin:0;flex:0 0 auto" type="checkbox" name="editGlossaryDnt" [disabled]="termEditSaving()" [ngModel]="termEditDnt()" (ngModelChange)="termEditDownloadResult.set(null);termEditDnt.set($event)" /> do not translate this term</label>
          <p class="muted" id="termEditRules" name="termEditRules">Term: 1-200 characters; notes: up to 1,000 using the API count. Outer whitespace is trimmed on Save. Empty notes clears the stored notes. Text is not truncated.</p>
          @if (!validTermEditText()) { <p role="status" name="termEditInvalid">Correct the term or notes before saving. Your text is kept here and not sent.</p> }
          @if (!termEditCurrent() && !termEditSaving()) { <p role="status" name="termEditStale">This loaded term is no longer current or available for editing. Your local text is kept here. Copy it, close this editor, check the glossary and reopen the term before saving. No automatic retry is made.</p> }
          @if (termEditSaving()) { <p role="status" name="termEditSaving">Saving term details. Do not repeat this request.</p> }
          <div class="toolbar"><button type="button" name="saveGlossaryTermEdit" [disabled]="!termEditSaveReady()" (click)="saveTermEdit()">Save term details</button><button type="button" name="cancelGlossaryTermEdit" [disabled]="termEditSaving()" (click)="closeTermEdit()">Close local editor</button></div>
          <button type="button" name="downloadTermEdit" (pointerdown)="$event.preventDefault()" [disabled]="!termEditDownloadReady()" (click)="downloadTermEdit()">Download local term edit (.json)</button>
          <p class="muted" name="termEditDownloadScope">Copies only this editor identity, local term, notes and do-not-translate choice. Excludes translations and the new-term form. May contain private text and unconfirmed changes. Not newer server state, a restorable backup, an import or proof of a write. Downloading does not share, save or retry changes.</p>
          @if(termEditDownloadNotice()){<p role="status" name="termEditDownloadNotice">{{termEditDownloadNotice()}}</p>}
        </section>
      }
      @if (!listError()) { <table class="glossary-table">
        <thead><tr><th scope="col">Term</th>@for (l of locales(); track l) { <th scope="col">{{ l }}</th> }<th scope="col">Notes</th><th scope="col">Actions</th></tr></thead>
        <tbody>
          @for (t of visibleTerms(); track t.id) {
            <tr [attr.aria-busy]="rowPending(t.id)">
              <td data-label="Term"><code>{{ t.term }}</code>@if (t.doNotTranslate) { <span class="dnt-badge">do not translate</span> }</td>
              @for (l of locales(); track l) {
                <td [attr.data-label]="l">
                  <input [readOnly]="unknownSaveIds().includes(t.id)" [disabled]="rowPending(t.id) && !unknownSaveIds().includes(t.id)" [attr.aria-label]="t.term + ' in ' + l" [ngModel]="translationValue(t, l)"
                    (ngModelChange)="setTranslation(t, l, $event)" (blur)="translationBlur(t)" />
                </td>
              }
              <td class="muted" data-label="Notes">{{ t.notes }}</td>
              <td data-label="Actions">@if (localTextChanged(t)) { <span role="status" name="glossaryLocalDraft">Unsaved local text. Leave the translation field to save, or copy/download the local draft before refreshing.</span><button type="button" name="resetGlossaryLocalText" (pointerdown)="$event.preventDefault()" (click)="resetLocalText(t)">Reset local translation text</button> }@if (unknownSaveIds().includes(t.id)) { <span class="error" role="alert" name="glossarySaveUnknown">Save unconfirmed. Copy text before Refresh.</span> }@if (unknownDeleteIds().includes(t.id)) { <span class="error" role="alert" name="glossaryDeleteUnknown">Delete unconfirmed. Refresh required.</span> }@if (savingIds().includes(t.id)) { <span role="status" name="glossarySaving">Saving translation...</span> }@if (deletingIds().includes(t.id)) { <span role="status" name="glossaryDeleting">Deleting term...</span> }<button type="button" [disabled]="!canOpenTermEdit(t)" [attr.aria-label]="'Edit details for ' + t.term" (pointerdown)="$event.preventDefault()" (click)="openTermEdit(t)">Edit details</button><button [disabled]="rowPending(t.id)" class="danger" [attr.aria-label]="'Delete term ' + t.term" (pointerdown)="$event.preventDefault()" (click)="requestRemove(t)">&times;</button></td>
            </tr>
          } @empty {
            @if (!loading() && !listError()) { <tr name="glossaryListEmpty"><td [attr.colspan]="locales().length + 3" class="muted">{{ query() || attention()!=='all' ? 'No loaded terms match these filters. Clear search and choose All loaded terms to show all loaded terms.' : 'No glossary terms yet' }}</td></tr> }
          }
        </tbody>
      </table> }
    </main>
    @if (pendingTermDelete(); as pending) {
      <div class="modal-backdrop"><section class="modal" role="dialog" aria-label="Confirm glossary term deletion" style="max-height:calc(100dvh - 2rem);overflow-y:auto;overflow-wrap:anywhere;min-width:0">
        <h3>Delete glossary term?</h3>
        <p>This deletes the glossary term and its stored term translations. Any unsaved translation text for this term will be lost if deleted. Copy or download text you need before continuing. This page does not offer term undo.</p>
        <p class="muted" name="termDeleteScope">Identity from the loaded term only, not a fresh permission check or newer server state. No deletion has run. Other term drafts and the local new-term form are not included.</p>
        <dl><dt>Project ID</dt><dd name="termDeleteProjectId">{{pending.projectId}}</dd><dt>Term ID</dt><dd name="termDeleteId">{{pending.id}}</dd><dt>Loaded term</dt><dd name="termDeleteName">{{pending.term}}</dd></dl>
        <div class="modal-actions"><button type="button" class="danger" name="confirmTermDelete" (pointerdown)="$event.preventDefault()" (click)="confirmRemove()">Delete term</button><button type="button" name="cancelTermDelete" (pointerdown)="$event.preventDefault()" (click)="cancelRemove()">Keep term</button></div>
      </section></div>
    }
  `,
})
export class GlossaryComponent implements OnInit, OnDestroy {
  termEdit=signal<{row:GlossaryTermItem;projectId:string;scope:number;generation:number;id:string;term:string;notes:string;doNotTranslate:boolean}|null>(null);
  termEditDownloadResult=signal<{snapshot:string;message:string}|null>(null);
  termEditDownloadNotice=computed(()=>{const result=this.termEditDownloadResult();return result&&this.termEdit()&&result.snapshot===this.termEditDownloadJson()?result.message:'';});
  termEditDownloadReady(){const edit=this.termEdit();return !this.destroyed&&!!edit&&edit.projectId===this.projectId&&edit.scope===this.projectGeneration&&!this.termEditSaving();}
  private termEditDownloadJson(){const edit=this.termEdit();return JSON.stringify({schemaVersion:1,scope:'current-local-glossary-term-edit',projectId:edit?.projectId,termId:edit?.id,serverStateConfirmed:false,importable:false,canWrite:false,saveOutcomeUnconfirmed:!!edit&&this.unknownSaveIds().includes(edit.id),loadedRowStillCurrent:this.termEditCurrent(),draft:{term:this.termEditTerm(),notes:this.termEditNotes(),doNotTranslate:this.termEditDnt()}},null,2);}
  downloadTermEdit(){
    if(!this.termEditDownloadReady())return;
    const snapshot=this.termEditDownloadJson();let url:string|undefined;
    try{url=URL.createObjectURL(new Blob([snapshot],{type:'application/json;charset=utf-8'}));const anchor=document.createElement('a');anchor.href=url;anchor.download='glossary-term-local-edit.json';anchor.click();this.termEditDownloadResult.set({snapshot,message:'Download requested for this local term edit. This does not confirm the file was saved, shared or any change reached the server.'});}
    catch{this.termEditDownloadResult.set({snapshot,message:'Download could not be started. Copy your local edit before closing.'});}
    finally{if(url)URL.revokeObjectURL(url);}
  }
  private termEditFocusing=false;
  termEditTerm=signal('');termEditNotes=signal('');termEditDnt=signal(false);termEditSaving=signal(false);
  canOpenTermEdit(t:GlossaryTermItem){return !this.destroyed&&!this.rowPending(t.id)&&!this.termEdit()&&!this.mutationsPending()&&!this.createUnknown()&&!this.loading()&&!this.listError()&&this.terms().some(row=>row===t);}
  openTermEdit(t:GlossaryTermItem){
    if(!this.canOpenTermEdit(t))return;
    this.termEditDownloadResult.set(null);this.cancelRemove();this.termEditTerm.set(t.term);this.termEditNotes.set(t.notes??'');this.termEditDnt.set(t.doNotTranslate);
    const edit={row:t,projectId:this.projectId,scope:this.projectGeneration,generation:this.fetchSeq,id:t.id,term:t.term,notes:t.notes??'',doNotTranslate:t.doNotTranslate};this.termEdit.set(edit);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{if(this.destroyed||this.termEdit()!==edit)return;const input=document.querySelector<HTMLInputElement>('[name=editGlossaryTerm]');input?.scrollIntoView({block:'center'});this.termEditFocusing=true;try{input?.focus({preventScroll:true});}finally{this.termEditFocusing=false;}}));
  }
  closeTermEdit(){if(this.termEditSaving())return;this.termEdit.set(null);this.termEditTerm.set('');this.termEditNotes.set('');this.termEditDnt.set(false);}
  termEditCurrent(){const e=this.termEdit();return !this.destroyed&&!!e&&!this.loading()&&!this.listError()&&e.projectId===this.projectId&&e.scope===this.projectGeneration&&e.generation===this.fetchSeq&&e.row.id===e.id&&e.row.term===e.term&&(e.row.notes??'')===e.notes&&e.row.doNotTranslate===e.doNotTranslate&&this.terms().some(row=>row===e.row)&&!this.rowPending(e.id)&&!this.createUnknown();}
  validTermEditText(){const term=this.termEditTerm().trim();return !!term&&this.apiTextLength(term)<=200&&this.apiTextLength(this.termEditNotes().trim())<=1000;}
  termEditSaveReady(){const e=this.termEdit();return !!e&&!this.termEditSaving()&&!this.mutationsPending()&&this.termEditCurrent()&&this.validTermEditText()&&(this.termEditTerm().trim()!==e.term||this.termEditNotes().trim()!==e.notes||this.termEditDnt()!==e.doNotTranslate);}
  async saveTermEdit(){
    if(!this.termEditSaveReady())return;
    const edit=this.termEdit()!,pid=this.projectId,scope=this.projectGeneration,listGeneration=this.fetchSeq,patch={term:this.termEditTerm().trim(),notes:this.termEditNotes().trim(),...(this.termEditDnt()!==edit.doNotTranslate?{doNotTranslate:this.termEditDnt()}: {})};
    this.cancelRemove();this.localReset.set(null);this.draftDownloadNotice.set('');++this.saveEpoch;this.termEditSaving.set(true);this.savingIds.update(ids=>[...ids,edit.id]);this.error.set('');this.createNotice.set('');
    try{
      const updated=await this.api.updateGlossaryTerm(pid,edit.id,patch);
      if(!this.current(scope))return;
      if(this.termEdit()===edit){this.termEdit.set(null);this.termEditTerm.set('');this.termEditNotes.set('');this.termEditDnt.set(false);}
      if(listGeneration===this.fetchSeq&&this.terms().some(x=>x===edit.row)){
        this.terms.update(all=>all.map(x=>x===edit.row?{...x,term:updated.term,notes:updated.notes??'',doNotTranslate:updated.doNotTranslate}:x).sort((a,b)=>a.term.localeCompare(b.term)));
        this.createNotice.set('Term details were updated. Translations were not changed.');
      } else {
        this.createNotice.set('Term details were updated. The current list was kept; refresh the glossary to read the change.');
      }
    }catch{if(this.current(scope)){++this.saveEpoch;this.unknownSaveIds.update(ids=>[...new Set([...ids,edit.id])]);this.error.set('Term details save outcome unconfirmed. Copy your local edit text, then refresh the glossary and check the term before trying again.');}}
    finally{if(this.current(scope)){this.termEditSaving.set(false);this.savingIds.update(ids=>ids.filter(id=>id!==edit.id));}}
  }
  pendingTermDelete=signal<{row:GlossaryTermItem;projectId:string;scope:number;generation:number;id:string;term:string;translations:string}|null>(null);
  projectId = '';
  draftDownloadNotice=signal('');
  loaded=signal(false);
  terms = signal<GlossaryTermItem[]>([]);
  query=signal('');
  attention=signal<'all'|'save'|'delete'>('all');
  setAttention(value:string){if(!this.destroyed&&['all','save','delete'].includes(value))this.attention.set(value as 'all'|'save'|'delete');}
  visibleTerms = computed(() => {
    const query = glossarySearchText(this.query());
    const attention = this.attention();
    if (!query && attention === 'all') return this.terms();
    const flaggedIds = attention === 'all' ? null : attention === 'save' ? this.unknownSaveIds() : this.unknownDeleteIds();
    return this.terms().filter(t => (!flaggedIds || flaggedIds.includes(t.id)) && (!query ||
      [t.term, t.notes ?? '', ...Object.values(t.translations)]
        .some(value => typeof value === 'string' && glossarySearchText(value).includes(query))));
  });
  search(query:string) {if(!this.destroyed)this.query.set(query.slice(0,200));}
  locales = signal<string[]>([]);
  localesError=signal(false);
  localesLoading=signal(false);
  loading = signal(true);
  error = signal(''); createNotice = signal('');
  creating=signal(false);
  createUnknown=signal(false);private createEpoch=0;
  deletingIds=signal<string[]>([]);
  savingIds=signal<string[]>([]);
  unknownDeleteIds=signal<string[]>([]);
  unknownSaveIds=signal<string[]>([]);
  private saveEpoch=0;
  listError = signal(false);
  private fetchSeq=0;
  private savedTranslations=new Map<string,Record<string,string>>();
  private projectGeneration=0;
  private routeSub?:Subscription;
  private destroyed=false;
  hasNewTermDraft=computed(()=>!!(this.term()||this.notes()||this.doNotTranslate()));
  newTermDraftLabel=computed(()=>this.creating()?'Adding a term is pending. Current new-term fields are kept here; they may differ from the submitted term. Do not add again.':this.createUnknown()?'Current new-term form is kept here, but adding the term is unconfirmed. Copy the form before leaving and check the glossary before adding again.':'New-term form has local text or choices. It is not automatically saved or restored after leaving. Copy the form before leaving, or download the local glossary draft when available. A copy does not add a term.');
  term = signal('');
  notes = signal('');
  doNotTranslate = signal(false);

  private newTermDownloadResult=signal<{snapshot:string;message:string}|null>(null);
  newTermDownloadNotice=computed(()=>{const result=this.newTermDownloadResult();return result&&result.snapshot===this.newTermDownloadJson()?result.message:'';});
  newTermDownloadReady(){return !this.destroyed&&!!this.projectId&&!this.creating();}
  private newTermDownloadJson(){return JSON.stringify({schemaVersion:1,projectId:this.projectId,scope:'current-local-new-glossary-term-form',serverStateConfirmed:false,importable:false,canCreate:false,createOutcomeUnconfirmed:this.createUnknown(),draft:{term:this.term(),notes:this.notes(),doNotTranslate:this.doNotTranslate()}},null,2);}
  downloadNewTermDraft(){
    if(!this.newTermDownloadReady())return;
    let url:string|undefined;const snapshot=this.newTermDownloadJson();
    try{
      url=URL.createObjectURL(new Blob([snapshot],{type:'application/json;charset=utf-8'}));
      const anchor=document.createElement('a');anchor.href=url;anchor.download='new-glossary-term-form.json';anchor.click();
      this.newTermDownloadResult.set({snapshot,message:'Download requested for the current local new-term form. This does not confirm the file was saved, shared or a term was added.'});
    }catch{this.newTermDownloadResult.set({snapshot,message:'Download could not be started. Copy your form text before leaving.'});}
    finally{if(url)URL.revokeObjectURL(url);}
  }
  private newTermResetSnapshot=signal<string|null>(null);
  private newTermResetResult=signal<string|null>(null);
  private newTermJson(){return JSON.stringify({projectId:this.projectId,scope:this.projectGeneration,term:this.term(),notes:this.notes(),doNotTranslate:this.doNotTranslate(),createUnknown:this.createUnknown()});}
  newTermResetReady(){return !this.destroyed&&!!this.projectId&&!this.creating()&&this.hasNewTermDraft();}
  newTermResetPending=computed(()=>this.newTermResetSnapshot()!==null&&this.newTermResetSnapshot()===this.newTermJson()&&!this.creating());
  newTermResetNotice=computed(()=>this.newTermResetResult()===this.newTermJson()?'Local new-term form discarded. Loaded translation drafts and server terms were not changed. Unconfirmed changes stay unconfirmed.':'');
  askNewTermReset(){if(this.newTermResetReady()){this.newTermResetResult.set(null);this.newTermResetSnapshot.set(this.newTermJson());}}
  formDraftEdited(){this.cancelNewTermReset();this.newTermResetResult.set(null);this.newTermDownloadResult.set(null);}
  cancelNewTermReset(){this.newTermResetSnapshot.set(null);}
  confirmNewTermReset(){
    if(!this.newTermResetReady()||!this.newTermResetPending()){this.cancelNewTermReset();return;}
    this.term.set('');this.notes.set('');this.doNotTranslate.set(false);this.newTermDownloadResult.set(null);this.draftDownloadNotice.set('');this.cancelNewTermReset();this.newTermResetResult.set(this.newTermJson());
  }

  constructor(private route: ActivatedRoute, private api: ApiService) {}

  ngOnInit() {
    this.routeSub=this.route.paramMap.subscribe(pm=>this.initForProject(pm.get('id')??''));
  }

  private initForProject(pid:string) {
    if(this.destroyed)return;
    ++this.projectGeneration;
    this.cancelRemove();this.cancelNewTermReset();this.newTermResetResult.set(null);this.newTermDownloadResult.set(null);this.projectId=pid;++this.fetchSeq;this.savedTranslations.clear();
    this.termEdit.set(null);this.termEditTerm.set('');this.termEditNotes.set('');this.termEditDnt.set(false);this.termEditSaving.set(false);this.localReset.set(null);this.loaded.set(false);this.draftDownloadNotice.set('');this.terms.set([]);this.locales.set([]);this.error.set('');this.createNotice.set('');this.listError.set(false);this.creating.set(false);this.deletingIds.set([]);this.savingIds.set([]);this.unknownDeleteIds.set([]);this.unknownSaveIds.set([]);++this.saveEpoch;this.createUnknown.set(false);++this.createEpoch;
    this.term.set('');this.notes.set('');this.doNotTranslate.set(false);this.query.set('');this.attention.set('all');
    void this.fetch();
    this.localesLoading.set(false);this.localesError.set(false);
    void this.loadLocales();
  }

  async loadLocales() {
    if(this.destroyed||this.localesLoading())return;
    const scope=this.projectGeneration,pid=this.projectId;
    this.localesLoading.set(true);this.localesError.set(false);
    try {const p:Project=await this.api.getProject(pid);if(this.current(scope))this.locales.set(p.locales.map(l=>l.code).filter(c=>c!==p.baseLocale));}
    catch {if(this.current(scope)){this.locales.set([]);this.localesError.set(true);}}
    finally {if(this.current(scope))this.localesLoading.set(false);}
  }

  private current(scope:number) { return !this.destroyed&&scope===this.projectGeneration; }
  ngOnDestroy() { this.termEdit.set(null);this.termEditSaving.set(false);this.cancelRemove();this.newTermDownloadResult.set(null);this.cancelNewTermReset();this.newTermResetResult.set(null);this.localReset.set(null);this.destroyed=true;++this.fetchSeq;++this.projectGeneration;this.routeSub?.unsubscribe(); }

  draftDownloadReady() {return !this.destroyed&&this.loaded()&&!this.loading()&&!this.listError()&&!this.mutationsPending();}
  downloadDraft() {
    if(!this.draftDownloadReady())return;
    let url:string|undefined;
    try {
      const content=JSON.stringify({schemaVersion:1,projectId:this.projectId,scope:'all-loaded-local-glossary-drafts',serverStateConfirmed:false,importable:false,newTermDraft:{term:this.term(),notes:this.notes(),doNotTranslate:this.doNotTranslate(),createOutcomeUnconfirmed:this.createUnknown()},terms:this.terms().map(t=>({id:t.id,term:t.term,notes:t.notes??null,doNotTranslate:t.doNotTranslate,translations:{...t.translations},saveOutcomeUnconfirmed:this.unknownSaveIds().includes(t.id),deleteOutcomeUnconfirmed:this.unknownDeleteIds().includes(t.id)}))},null,2);
      url=URL.createObjectURL(new Blob([content],{type:'application/json;charset=utf-8'}));
      const anchor=document.createElement('a');anchor.href=url;anchor.download='glossary-local-draft.json';anchor.click();
      this.draftDownloadNotice.set('Download requested for the local glossary draft. This does not confirm the file was saved or any change reached the server.');
    }catch{this.draftDownloadNotice.set('Download could not be started. Copy your local text before refreshing.');}
    finally{if(url)URL.revokeObjectURL(url);}
  }

  mutationsPending() { return this.creating()||this.savingIds().length>0||this.deletingIds().length>0; }
  refresh() { if(!this.loading()&&!this.mutationsPending())void this.fetch(); }

  async fetch() {
    if(this.destroyed||this.deletingIds().length>0)return;
    this.cancelRemove();
    const seq=++this.fetchSeq,epoch=this.saveEpoch,pendingSave=this.savingIds().length>0,createEpoch=this.createEpoch,pendingCreate=this.creating();
    this.localReset.set(null);this.loaded.set(false);this.draftDownloadNotice.set('');this.terms.set([]);this.listError.set(false);this.loading.set(true);
    try {
      const terms=await this.api.listGlossary(this.projectId);
      if(seq===this.fetchSeq){this.loaded.set(true);this.terms.set(terms);if(!pendingCreate&&!this.creating()&&createEpoch===this.createEpoch){if(this.createUnknown()&&this.error()==='Adding term failed. Check the glossary before trying again.')this.error.set('');this.createUnknown.set(false);}this.savedTranslations=new Map(terms.map(t=>[t.id,{...t.translations} ]));if(this.unknownDeleteIds().length&&this.error()==='Delete outcome unconfirmed. Copy local translation drafts, then refresh the glossary before trying again.')this.error.set('');this.unknownDeleteIds.set([]);if(!pendingSave&&!this.savingIds().length&&epoch===this.saveEpoch){if(this.unknownSaveIds().length&&(this.error()==='Save outcome unconfirmed. Copy local translation drafts, then refresh the glossary before trying again.'||this.error()==='Term details save outcome unconfirmed. Copy your local edit text, then refresh the glossary and check the term before trying again.'))this.error.set('');this.unknownSaveIds.set([]);}}
    } catch { if(seq===this.fetchSeq)this.listError.set(true); }
    finally { if(seq===this.fetchSeq)this.loading.set(false); }
  }

  private apiTextLength(value:string):number {
    // Match installed class-validator/validator isLength, not UTF-16 or grapheme length.
    return value.length-(value.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g)||[]).length-(value.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)||[]).length;
  }
  validNewTerm():boolean {const value=this.term().trim();return !!value && this.apiTextLength(value)<=200;}
  validNewNotes():boolean {return this.apiTextLength(this.notes().trim())<=1000;}
  async create() {
    const term = this.term().trim();
    if (!this.validNewTerm() || !this.validNewNotes() || this.destroyed||this.creating()||this.createUnknown()) return;
    const scope=this.projectGeneration,pid=this.projectId,listGeneration=this.fetchSeq;
    const draft={term:this.term(),notes:this.notes(),doNotTranslate:this.doNotTranslate()};
    this.cancelNewTermReset();this.newTermResetResult.set(null);this.newTermDownloadResult.set(null);this.draftDownloadNotice.set('');++this.createEpoch;this.creating.set(true);this.error.set('');this.createNotice.set('');
    try {
      const created = await this.api.createGlossaryTerm(pid, {
        term,
        ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
        doNotTranslate: draft.doNotTranslate,
      });
      if(!this.current(scope))return;
      // Inputs stay editable while the request is pending. Clear only its draft.
      if(this.term()===draft.term&&this.notes()===draft.notes&&this.doNotTranslate()===draft.doNotTranslate){
        this.term.set(''); this.notes.set(''); this.doNotTranslate.set(false);
      }
      const insert = listGeneration === this.fetchSeq && !this.loading() && !this.listError();
      if (insert && !this.terms().some(t => t.id === created.id)) {
        this.terms.update(terms => [...terms, created].sort((a,b) => a.term.localeCompare(b.term)));
        this.savedTranslations.set(created.id, { ...created.translations });
      }
      this.createNotice.set(`Term "${term}" was added.${insert ? ' Existing local translation values were kept.' : ' The current glossary was kept. Copy local translation drafts before refreshing to find the new term.'}`);
    } catch { if(this.current(scope)){++this.createEpoch;this.createUnknown.set(true);this.error.set('Adding term failed. Check the glossary before trying again.');} }
    finally {if(this.current(scope))this.creating.set(false);}
  }

  translationValue(t:GlossaryTermItem,locale:string) { return Object.prototype.hasOwnProperty.call(t.translations,locale)?t.translations[locale]??'':''; }

  private translationEditLineage=new WeakMap<GlossaryTermItem,object>();
  private currentTranslationRow(t:GlossaryTermItem) {
    const row=this.terms().find(current=>current.id===t.id),lineage=this.translationEditLineage.get(t);
    return row&&(row===t||!!lineage&&this.translationEditLineage.get(row)===lineage)?row:undefined;
  }
  setTranslation(t: GlossaryTermItem, locale: string, value: string) {
    if(this.destroyed||this.unknownSaveIds().includes(t.id))return;
    const row=this.currentTranslationRow(t);
    if(!row)return;
    const lineage=this.translationEditLineage.get(t);
    this.cancelRemove();this.localReset.set(null);this.draftDownloadNotice.set('');
    const token=lineage??{};
    this.translationEditLineage.set(row,token);
    const updated={...row,translations:{...row.translations,[locale]:value}};
    this.translationEditLineage.set(updated,token);
    this.terms.update(all=>all.map(current=>current===row?updated:current));
  }

  localTextChanged(t:GlossaryTermItem) {
    if(this.destroyed||this.loading()||this.listError()||this.rowPending(t.id))return false;
    const row=this.terms().find(x=>x===t),saved=this.savedTranslations.get(t.id);
    return !!row&&!!saved&&(Object.keys(saved).length!==Object.keys(row.translations).length||Object.entries(row.translations).some(([locale,value])=>saved[locale]!==value));
  }

  localReset=signal<{row:GlossaryTermItem,saved:Record<string,string>,scope:number,generation:number}|null>(null);
  resetLocalText(t:GlossaryTermItem) {
    if(!this.localTextChanged(t))return;
    const saved=this.savedTranslations.get(t.id);if(!saved)return;
    this.localReset.set({row:t,saved,scope:this.projectGeneration,generation:this.fetchSeq});
  }
  confirmLocalReset() {
    const pending=this.localReset();this.localReset.set(null);if(!pending)return;
    const {row,saved,scope,generation}=pending;
    if(!this.current(scope)||generation!==this.fetchSeq||saved!==this.savedTranslations.get(row.id)||!this.localTextChanged(row))return;
    this.draftDownloadNotice.set('');
    this.terms.update(all=>all.map(t=>t===row?{...t,translations:{...saved}}:t));
  }

  rowPending(id:string) {return this.deletingIds().includes(id)||this.savingIds().includes(id)||this.unknownDeleteIds().includes(id)||this.unknownSaveIds().includes(id);}

  translationBlur(t:GlossaryTermItem) {const row=this.currentTranslationRow(t);if(!this.termEditFocusing&&row&&this.visibleTerms().includes(row))void this.saveTranslations(row);}

  async saveTranslations(t: GlossaryTermItem) {
    if(this.destroyed||this.rowPending(t.id))return;
    const scope=this.projectGeneration,pid=this.projectId;
    // Read the current immutable row, not an older event-handler snapshot.
    const row=this.terms().find(x=>x.id===t.id);
    if(!row)return;
    const translations={...row.translations},saved=this.savedTranslations.get(t.id),listGeneration=this.fetchSeq;
    if(saved&&Object.keys(saved).length===Object.keys(translations).length&&Object.entries(translations).every(([key,value])=>saved[key]===value))return;
    this.localReset.set(null);this.draftDownloadNotice.set('');++this.saveEpoch;this.savingIds.update(ids=>[...ids,t.id]);this.error.set('');
    try {
      const updated=await this.api.updateGlossaryTerm(pid, t.id, { translations });
      if(!this.current(scope))return;
      const confirmed={...updated.translations};
      // Preserve later local text, but advance its comparison on this same read.
      // A newer list owns its own comparison and must not be overwritten.
      if(listGeneration===this.fetchSeq&&this.terms().some(x=>x.id===t.id))this.savedTranslations.set(t.id,confirmed);
      if(this.terms().find(x=>x.id===t.id)===row){
        this.terms.update(all=>all.map(x=>x===row?{...x,translations:confirmed}:x));
      }
    } catch {if(this.current(scope)){++this.saveEpoch;this.unknownSaveIds.update(ids=>[...new Set([...ids,t.id])]);this.error.set('Save outcome unconfirmed. Copy local translation drafts, then refresh the glossary before trying again.');}}
    finally {if(this.current(scope))this.savingIds.update(ids=>ids.filter(id=>id!==t.id));}
  }

  private deleteReviewReady(t:GlossaryTermItem) {
    return !this.destroyed&&!this.loading()&&!this.listError()&&!this.rowPending(t.id)&&this.terms().some(row=>row===t);
  }

  requestRemove(t:GlossaryTermItem) {
    if(!this.deleteReviewReady(t))return;
    this.pendingTermDelete.set({row:t,projectId:this.projectId,scope:this.projectGeneration,generation:this.fetchSeq,id:t.id,term:t.term,translations:JSON.stringify(t.translations)});
  }

  cancelRemove() {this.pendingTermDelete.set(null);}

  async confirmRemove() {
    const pending=this.pendingTermDelete();this.cancelRemove();
    if(!pending||pending.projectId!==this.projectId||!this.current(pending.scope)||pending.generation!==this.fetchSeq||pending.row.id!==pending.id||pending.row.term!==pending.term||JSON.stringify(pending.row.translations)!==pending.translations||!this.deleteReviewReady(pending.row))return;
    await this.remove(pending.row);
  }

  async remove(t: GlossaryTermItem) {
    if(this.destroyed||this.loading()||this.listError()||this.rowPending(t.id)||!this.terms().some(x=>x.id===t.id))return;
    const scope=this.projectGeneration,pid=this.projectId,listGeneration=this.fetchSeq;
    this.localReset.set(null);this.draftDownloadNotice.set('');this.deletingIds.update(ids=>[...ids,t.id]);this.error.set('');
    try {
      await this.api.deleteGlossaryTerm(pid, t.id);
      if(this.current(scope)&&listGeneration===this.fetchSeq){
        this.terms.update(all=>all.filter(x=>x.id!==t.id));this.savedTranslations.delete(t.id);
      }
    } catch {
      if(!this.current(scope))return;
      this.unknownDeleteIds.update(ids=>[...new Set([...ids,t.id])]);
      this.error.set('Delete outcome unconfirmed. Copy local translation drafts, then refresh the glossary before trying again.');
    } finally {if(this.current(scope))this.deletingIds.update(ids=>ids.filter(id=>id!==t.id));}
  }
}
