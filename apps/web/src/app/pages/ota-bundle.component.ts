import { DatePipe } from '@angular/common';
import { Component, Inject, LOCALE_ID, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { asapScheduler, auditTime, combineLatest, Subscription } from 'rxjs';
import { ApiService, OtaBundle } from '../api.service';
import { canonicalSearchText } from '../canonical-search-text';

@Component({
 selector:'ol-ota-bundle',imports:[RouterLink,FormsModule],
 styles:[`.bundle-scope,.bundle-key,.bundle-value{overflow-wrap:anywhere}.bundle-list{list-style:none;padding:0}.bundle-row{padding:1rem 0;border-bottom:1px solid #ddd}.bundle-value{white-space:pre-wrap;margin:.5rem 0}.bundle-plural{margin:.65rem 0 0}.bundle-plural dt{font-weight:600}.bundle-plural dd{margin:0 0 .4rem;white-space:pre-wrap;overflow-wrap:anywhere}.bundle-plural-control{display:flex;align-items:center;gap:.45rem;width:fit-content;margin:.6rem 0}.bundle-plural-control input{width:auto;margin:0}.bundle-pages{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}.bundle-link-error{color:#9c2424}`],
 template:`
 <header class="bar"><a [routerLink]="['/projects',projectId,'settings']">&larr; Settings</a><h1>OTA bundle</h1></header>
 <main>
   @if(ambiguousLink()){
     <p role="alert" class="bundle-link-error" name="bundleAmbiguousLink">This link has more than one branch or publication ID. No translation values are shown. Open a fresh Inspect link from Settings.</p>
   }@else{
     <p class="bundle-scope">Branch: <code>{{branch}}</code>; version: {{version}}; locale: <code>{{locale}}</code></p>
     <p class="bundle-scope muted" name="bundleIdentity">{{publicationId===undefined?'Unpinned legacy link: branch recreation can select another publication. Open a fresh Inspect link from Settings to pin it.':'Pinned publication ID: '+publicationId}}</p>
     <p class="muted">Read-only retained publication, not live editor content. Empty values and unreviewed translations can be included. Publishing keeps up to 25 recent versions per branch; deleted or pruned bundles cannot be read here. This view does not publish or confirm client delivery.</p>
     <label class="bundle-plural-control"><input type="checkbox" name="includeBundlePluralForms" [ngModel]="includePluralForms()" (ngModelChange)="setIncludePluralForms($event)" [disabled]="loading()"> Include published plural forms</label>
     <button type="button" name="refreshBundle" (click)="refresh()" [disabled]="loading()" [attr.aria-busy]="loading()">Refresh bundle</button>
     <button type="button" name="downloadBundle" [disabled]="loading() || error() || !bundle()" (click)="download()">Download loaded locale bundle (.json)</button>
     <p class="muted" name="bundleDownloadScope">Downloads all loaded retained translation values in this locale, regardless of search, value filter or page. Includes private translation content and publication context, not live editor changes. An unpinned link remains unpinned in the file. Downloading does not share, publish or confirm client delivery.</p>
     <button type="button" name="resetBundleView" [disabled]="!hasLocalView()" aria-describedby="bundleLocalViewScope" (click)="resetLocalView()">Reset local view</button>
     <p class="muted" id="bundleLocalViewScope" name="bundleLocalViewScope">Clears local search and value filter, then returns to the first loaded page. Retained publication, loaded values and full download stay unchanged. This does not refresh, publish or confirm client delivery.</p>
     @if(downloadNotice()){<p role="status" name="bundleDownloadNotice">{{downloadNotice()}}</p>}
     @if(loading()){<p role="status" name="bundleLoading">Loading published bundle...</p>}
     @if(error()){<p role="alert" class="error">Bundle unavailable. Project membership and a retained publication are required. No translation values are shown. Try refreshing.</p>}
     @if(bundle();as b){
       @if(includePluralForms()){
         <p class="muted" name="bundlePluralScope">{{b.pluralForms===null?'This publication did not capture plural forms. The flat translations are still available.':'Showing published plural forms where available. Search includes these forms. The value filter still uses flat values only. The download includes all loaded forms.'}}</p>
       }
       <p class="bundle-scope muted">Project: {{b.project}}; published <time name="bundlePublishedTime" [attr.datetime]="validPublishedTime(b.publishedAt)?b.publishedAt:null">{{timeLabel(b.publishedAt)}}</time>. {{rows().length}} translation values. Showing {{visibleRows().length}} on page {{page()+1}} of {{pageCount()}}.</p>
       <label>Published value <select name="bundleValueFilter" [ngModel]="valueFilter()" (ngModelChange)="setValueFilter($event)"><option value="">all values</option><option value="empty">empty values</option><option value="nonempty">non-empty values</option></select></label>
       <button type="button" name="clearBundleValueFilter" [disabled]="!valueFilter()" (click)="setValueFilter('')">Clear value filter</button>
       <p class="muted" name="bundleValueScope">Empty means exactly an empty string in this retained locale. Whitespace is non-empty. Nonstring values are not classified as empty or non-empty; all values and the raw download retain them. This filter does not find missing keys, run QA, read live editor values or confirm client delivery.</p>
       <label>Find in published keys or values <input type="search" name="bundleSearch" maxlength="200" [ngModel]="query()" (ngModelChange)="search($event)" /></label>
       <button type="button" name="clearBundleSearch" [disabled]="!query()" (click)="search('')">Clear search</button>
       <p class="muted" role="status" name="bundleMatches">{{filteredRows().length}} of {{rows().length}} values match. Search matches equivalent Unicode spellings and ignores case, but keeps accent differences. It searches {{searchesPluralForms()?'published keys, flat values, and loaded plural forms':'published keys and flat values'}} for this locale only and combines with the value filter.</p>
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
 hasLocalView(){return !!this.query()||!!this.valueFilter()||this.page()!==0;}
 resetLocalView(){if(this.destroyed)return;this.query.set('');this.valueFilter.set('');this.page.set(0);}
 readonly ambiguousLink=signal(false);
 includePluralForms=signal(false);
 query=signal('');valueFilter=signal<''|'empty'|'nonempty'>('');downloadNotice=signal('');
 searchesPluralForms=computed(()=>this.includePluralForms() && !!this.bundle()?.pluralForms);
 filteredRows=computed(()=>{
   const query=canonicalSearchText(this.query()),filter=this.valueFilter(),forms=this.searchesPluralForms()?this.bundle()?.pluralForms:null;
   if(!query&&!filter)return this.rows();
   return this.rows().filter(([key,value])=>{
     const matchesFilter=!filter||(filter==='empty'?value==='':typeof value==='string'&&value!=='');
     if(!matchesFilter)return false;
     if(!query||canonicalSearchText(key).includes(query)||(typeof value==='string'&&canonicalSearchText(value).includes(query)))return true;
     return !!forms&&Object.prototype.hasOwnProperty.call(forms,key)&&Object.values(forms[key]).some(text=>canonicalSearchText(text).includes(query));
   });
 });
 setValueFilter(value:string){if(this.destroyed||!['','empty','nonempty'].includes(value))return;this.valueFilter.set(value as ''|'empty'|'nonempty');this.page.set(0);}
 emptyLabel(){if(this.valueFilter())return 'No retained values match this value filter and search. Clear value filter or search to show other retained values.';return this.query()?(this.searchesPluralForms()?'No published keys, flat values, or plural forms match this search.':'No published keys or values match this search.'):'No translation values in this published locale.';}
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
     this.visit(projectId,branches[0]??'main',p.get('version')??'',p.get('locale')??'',publications[0]);
   });
 }
 private clearLocalScope(){this.query.set('');this.valueFilter.set('');this.includePluralForms.set(false);}
 private rejectAmbiguousLink(projectId:string){
   if(this.destroyed)return;
   ++this.generation;this.projectId=projectId;this.clearLocalScope();this.clearLoadedBundle();
   this.loading.set(false);this.error.set(false);this.ambiguousLink.set(true);
 }
 visit(projectId:string,branch:string,version:string,locale:string,publicationId?:string){
   if(this.destroyed)return;
   this.projectId=projectId;this.branch=branch;this.version=version;this.locale=locale;this.publicationId=publicationId;
   this.ambiguousLink.set(false);this.clearLocalScope();void this.reload();
 }
 search(query:string){if(this.destroyed)return;this.query.set(query.slice(0,200));this.page.set(0);}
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
 private clearLoadedBundle(){this.downloadNotice.set('');this.bundle.set(null);this.rows.set([]);this.page.set(0);}
 async reload(){
   if(this.destroyed||this.ambiguousLink())return;
   const generation=++this.generation,{projectId,branch,version,locale,publicationId}=this,includePlural=this.includePluralForms(),current=()=>!this.destroyed&&generation===this.generation;
   this.clearLoadedBundle();this.error.set(false);this.loading.set(true);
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
 download(){
   const b=this.bundle();if(this.destroyed||this.loading()||this.error()||!b)return;
   let url:string|undefined;
   try{
     const content=JSON.stringify({schemaVersion:1,projectId:this.projectId,publicationId:this.publicationId??null,scope:'all-loaded-retained-locale-values',bundle:{project:b.project,branch:b.branch,locale:b.locale,version:b.version,publishedAt:b.publishedAt,translations:b.translations,...(this.includePluralForms()?{pluralForms:b.pluralForms}:{})}},null,2);
     url=URL.createObjectURL(new Blob([content],{type:'application/json;charset=utf-8'}));
     const anchor=document.createElement('a');anchor.href=url;anchor.download='ota-locale-bundle.json';anchor.click();
     this.downloadNotice.set('Download requested for the loaded retained locale bundle. This does not confirm the file was saved, shared or delivered to clients.');
   }catch{this.downloadNotice.set('Download could not be started. Try again from the current locale bundle.');}
   finally{if(url)URL.revokeObjectURL(url);}
 }
 ngOnDestroy(){this.destroyed=true;++this.generation;this.sub?.unsubscribe();}
}
