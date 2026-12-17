import { ApiService } from './api.service';

const payload={project:'slug',branch:'feature/path',locale:'en',version:7,publishedAt:'2026-12-17T10:00:00Z',translations:{key:'value'}};
const read=(response:unknown)=>{
 const api=new ApiService();
 const request=jest.spyOn(api as any,'request').mockResolvedValue(response);
 return {request,result:api.getOtaBundle('project','feature/path','7','en','pin',true)};
};

describe('OTA response scope',()=>{
 it('accepts the requested bundle without changing its contents or the pinned request',async()=>{
   const {request,result}=read(payload);
   await expect(result).resolves.toBe(payload);
   expect(request).toHaveBeenCalledWith('/projects/project/ota/7/en?branch=feature%2Fpath&publicationId=pin&includePluralForms=true',{},expect.any(Function));
 });
 for(const response of [null,{...payload,branch:'main'},{...payload,version:6},{...payload,locale:'he'},
   {...payload,version:'7'},{...payload,translations:[]},{...payload,translations:null}]){
   it(`rejects a 200 carrying a different or malformed representation ${JSON.stringify(response)}`,async()=>{
     await expect(read(response).result).rejects.toThrow('OTA response did not match the requested bundle');
   });
 }
 it('uses main for the explicitly empty branch as the API does',async()=>{
   const api=new ApiService(),main={...payload,branch:'main'};
   jest.spyOn(api as any,'request').mockResolvedValue(main);
   await expect(api.getOtaBundle('project','','7','en')).resolves.toBe(main);
 });
});


describe('OTA response publication identity',()=>{
 for(const delivered of ['pin','other',null])it(`handles publication header ${String(delivered)}`,async()=>{
   const api=new ApiService(),json=jest.fn().mockResolvedValue(payload),headers={get:jest.fn().mockReturnValue(delivered)};
   jest.spyOn(api as any,'request').mockImplementation((_path,_init,parse:any)=>parse({headers,json}));
   const result=api.getOtaBundle('project','feature/path','7','en','pin');
   if(delivered==='pin'){await expect(result).resolves.toBe(payload);expect(json).toHaveBeenCalledTimes(1);}
   else {await expect(result).rejects.toThrow('OTA response did not confirm the requested publication');expect(json).not.toHaveBeenCalled();}
   expect(headers.get).toHaveBeenCalledWith('X-OpenLocale-Publication-Id');
 });
});
