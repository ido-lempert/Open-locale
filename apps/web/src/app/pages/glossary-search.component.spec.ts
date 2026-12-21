import { GlossaryComponent } from './glossary.component';
const rows:any[]=[{id:'one',term:'Checkout [A]',notes:'Billing note',translations:{he:'תשלום',fr:'Valeur'}},{id:'two',term:'Account',notes:null,translations:{}}];
describe('loaded glossary search',()=>{
 it('matches literal case-insensitive term notes and translations without mutating loaded rows',()=>{const c=new GlossaryComponent({} as any,{} as any);c.terms.set(rows);for(const q of ['CHECKOUT','billing','VALEUR','תשלום','[a]']){c.search(q);expect(c.visibleTerms().map(t=>t.id)).toEqual(['one']);}c.search('.*');expect(c.visibleTerms()).toEqual([]);expect(c.terms()).toBe(rows);c.search('');expect(c.visibleTerms()).toBe(rows);});
 it('matches canonical equivalents in loaded terms, notes, and local translations without rewriting them', () => {
  const row = {id:'canonical',term:'Cafe\u0301',notes:'Ångström',translations:{fr:'Original'},doNotTranslate:false};
  const c = new GlossaryComponent({} as any,{} as any);
  c.terms.set([row]);
  c.setTranslation(row,'fr','E\u0301cole');
  for (const query of ['CAFÉ','A\u030angstro\u0308m','école']) {
    c.search(query);
    expect(c.query()).toBe(query);
    expect(c.visibleTerms().map(term=>term.id)).toEqual(['canonical']);
  }
  expect(c.visibleTerms()[0]).toMatchObject({term:'Cafe\u0301',notes:'Ångström',translations:{fr:'E\u0301cole'}});
  c.search('cafe');
  expect(c.visibleTerms()).toEqual([]);
 });
 it('uses local translation text, retaining hidden drafts and new-term form',()=>{const c=new GlossaryComponent({} as any,{} as any);c.terms.set(rows);c.term.set('New draft');c.notes.set('Keep notes');c.setTranslation(rows[0],'he','Local draft');c.search('Account');expect(c.visibleTerms().map(t=>t.id)).toEqual(['two']);c.search('Local draft');expect(c.visibleTerms()[0].translations.he).toBe('Local draft');expect([c.term(),c.notes()]).toEqual(['New draft','Keep notes']);expect(c.terms().length).toBe(2);});
 it('caps input and blocks search after destroy',()=>{const c=new GlossaryComponent({} as any,{} as any);c.search('x'.repeat(300));expect(c.query().length).toBe(200);c.ngOnDestroy();c.search('late');expect(c.query().length).toBe(200);});
});
