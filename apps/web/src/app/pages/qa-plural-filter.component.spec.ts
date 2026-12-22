import { QaComponent } from './qa.component';

it('filters structured plural findings locally and clears without reading or changing scope', () => {
  const api={runQa:jest.fn()},c=new QaComponent({} as any,api as any);
  const rows:any[]=[{key:'cart',locale:'he',pluralCategory:'one',type:'untranslated'},
    {key:'cart',locale:'he',pluralCategory:'other',type:'placeholder_mismatch'},
    {key:'detail',locale:'he',detail:'category "one"',type:'untranslated'},
    {key:'bad',locale:'he',pluralCategory:{one:true},type:'untranslated'}];
  c.issues.set(rows);c.branch.set('release');c.locale.set('he');
  c.setPluralFilter('one');expect(c.visibleIssues()).toEqual([rows[0]]);
  c.setIssueType('placeholder_mismatch');expect(c.visibleIssues()).toEqual([]);expect(c.emptyLabel()).toContain('plural form');
  c.setIssueType('');c.setPluralFilter('any');expect(c.visibleIssues()).toEqual(rows.slice(0,2));
  c.setQuery('cart');expect(c.visibleIssues()).toEqual(rows.slice(0,2));
  c.clearFilters();expect(c.visibleIssues()).toBe(rows);expect(c.hasFilters()).toBe(false);
  expect([c.branch(),c.locale()]).toEqual(['release','he']);expect(api.runQa).not.toHaveBeenCalled();
});

it('retains the filter on rerun, resets it on another project, and rejects invalid input and late events', async () => {
  const rows:any[]=[{pluralCategory:'two',type:'untranslated'}];
  const api={runQa:jest.fn().mockResolvedValue({issues:rows}),getProject:async()=>({locales:[]}),listBranches:async()=>[]};
  const c=new QaComponent({} as any,api as any);
  c.setPluralFilter('two');c.setPluralFilter(['one']);c.setPluralFilter('constructor');await c.fetch();
  expect(c.pluralFilter()).toBe('two');expect(c.visibleIssues()).toEqual(rows);expect(c.hasFilters()).toBe(true);
  await c.loadProject('new');expect(c.pluralFilter()).toBe('');expect(c.issues()).toBe(rows);
  c.setPluralFilter('two');c.ngOnDestroy();c.setPluralFilter('one');c.clearFilters();expect(c.pluralFilter()).toBe('two');
});
