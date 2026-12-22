import { QaService } from './qa.service';

it('only adds structured category metadata to findings for a specific plural form', async () => {
  const keys = [{ id:'plural', name:'items', isPlural:true, maxLength:null, translations:[
    {localeCode:'en', value:'{count} items', pluralForms:{one:'{count} item', other:'{count} items'}},
    {localeCode:'he', value:'items', pluralForms:{other:'items'}},
  ] }, { id:'plain', name:'label', isPlural:false, maxLength:null, translations:[
    {localeCode:'en', value:'{name}'}, {localeCode:'he', value:'label'},
  ] }];
  const qa = new QaService({key:{findMany:async()=>keys}} as any,
    {getFor:async()=>({baseLocale:'en',locales:[{code:'en'},{code:'he'}]})} as any,
    {branchFor:async()=>({id:'branch'})} as any);
  const {issues} = await qa.run('user','project');
  expect(issues).toHaveLength(3);
  expect(issues[0]).toMatchObject({keyId:'plural', type:'untranslated', pluralCategory:'one'});
  expect(issues[1]).toMatchObject({keyId:'plural', type:'placeholder_mismatch', pluralCategory:'other'});
  expect(issues[2]).toMatchObject({keyId:'plain', type:'placeholder_mismatch'});
  expect(issues[2]).not.toHaveProperty('pluralCategory');
});

it('does not report source-only plural categories a known target locale cannot use', async () => {
  const key = {id:'plural',name:'items',isPlural:true,maxLength:null,translations:[
    {localeCode:'en',value:'{count} items',pluralForms:{one:'{count} item',other:'{count} items'}},
    {localeCode:'ja',value:'items',pluralForms:{other:'items'}},
    {localeCode:'he',value:'{count} items',pluralForms:{other:'{count} items'}},
    {localeCode:'zz',value:'{count} items',pluralForms:{other:'{count} items'}},
  ]};
  const qa = new QaService({key:{findMany:async()=>[key]}} as any,
    {getFor:async()=>({baseLocale:'en',locales:[{code:'en'},{code:'ja'},{code:'he'},{code:'zz'}]})} as any,
    {branchFor:async()=>({id:'branch'})} as any);
  const {issues}=await qa.run('user','project');
  expect(issues.map(({locale,pluralCategory,type})=>[locale,pluralCategory,type])).toEqual([
    ['ja','other','placeholder_mismatch'],['he','one','untranslated'],['zz','one','untranslated'],
  ]);
});

it('checks saved plural forms independently when other is empty, but keeps a single finding for no translation', async () => {
  const key={id:'plural',name:'items',isPlural:true,maxLength:null,translations:[
    {localeCode:'en',value:'{count} items',pluralForms:{one:'{count} item',other:'{count} items'}},
    {localeCode:'he',value:'',pluralForms:{one:'item',other:''}},
  ]};
  const qa=new QaService({key:{findMany:async()=>[key]}} as any,
    {getFor:async()=>({baseLocale:'en',locales:[{code:'en'},{code:'he'},{code:'fr'}]})} as any,
    {branchFor:async()=>({id:'branch'})} as any);
  const {issues}=await qa.run('user','project');
  expect(issues.map(({locale,pluralCategory,type})=>[locale,pluralCategory,type])).toEqual([
    ['he','one','placeholder_mismatch'],['he','other','untranslated'],['fr',undefined,'untranslated'],
  ]);
});

it('reports an unsaved applicable target form when the source has content only outside other', async () => {
  const key={id:'plural',name:'source.partial',isPlural:true,maxLength:null,translations:[
    {localeCode:'en',value:'',pluralForms:{one:'One item',other:''}},
    {localeCode:'fr',value:'',pluralForms:null},
  ]};
  const qa=new QaService({key:{findMany:async()=>[key]}} as any,
    {getFor:async()=>({baseLocale:'en',locales:['en','he','ja','fr'].map(code=>({code}))})} as any,
    {branchFor:async()=>({id:'branch'})} as any);
  expect((await qa.run('user','project')).issues.map(({locale,pluralCategory,type})=>[locale,pluralCategory,type])).toEqual([
    ['he','one','untranslated'],['fr','one','untranslated'],
  ]);
  key.translations[0].pluralForms!.one='';
  expect((await qa.run('user','project')).issues).toEqual([]);
});

it('checks length once per saved target form, even without a matching source form', async () => {
  const keys=[{id:'paired',name:'paired',isPlural:true,maxLength:5,translations:[
    {localeCode:'en',value:'items',pluralForms:{one:'item',other:'items'}},
    {localeCode:'ar',value:'a long other',pluralForms:{one:'short',two:'a long two',other:'a long other'}},
  ]},{id:'target-only',name:'target-only',isPlural:true,maxLength:5,translations:[
    {localeCode:'ar',value:'',pluralForms:{two:'a long two',other:''}},
  ]},{id:'plain',name:'plain',isPlural:false,maxLength:5,translations:[
    {localeCode:'en',value:'items'},{localeCode:'ar',value:'longer'},
  ]}];
  const qa=new QaService({key:{findMany:async()=>keys}} as any,
    {getFor:async()=>({baseLocale:'en',locales:['en','ar'].map(code=>({code}))})} as any,
    {branchFor:async()=>({id:'branch'})} as any);
  const {issues}=await qa.run('user','project');
  expect(issues.map(({key,pluralCategory,type})=>[key,pluralCategory,type])).toEqual([
    ['paired','two','max_length'],['paired','other','max_length'],
    ['target-only','two','max_length'],['plain',undefined,'max_length'],
  ]);
});
