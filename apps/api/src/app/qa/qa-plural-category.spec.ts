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
