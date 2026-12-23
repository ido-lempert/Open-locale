import { NotFoundException } from '@nestjs/common';
import { OtaService } from './ota.service';
import { ProjectsService } from '../projects/projects.service';
import type { ActivityService } from '../activity/activity.service';
import type { BranchesService } from '../branches/branches.service';
import type { LocksService } from '../locks/locks.service';
import type { PrismaService } from '../prisma/prisma.service';

const project = { slug: 'project-slug', locales: [{ code: 'en' }] };
const publication = { id:'publication', version:3, createdAt:new Date('2026-12-22T12:00:00.000Z'),
  payload:{en:{title:'Published text'}}, branch:{name:'main'} };

function setup() {
  const prisma = {
    teamMember:{findMany:jest.fn().mockResolvedValue([{teamId:'allowed-team'}])},
    project:{findFirst:jest.fn().mockResolvedValue(project)},
    $queryRaw:jest.fn().mockResolvedValue([{id:publication.id,version:publication.version,createdAt:publication.createdAt,
      branch:'main',locales:['he','en'],translations:3}]),
    otaPublication:{findMany:jest.fn().mockResolvedValue([publication]),findFirst:jest.fn().mockResolvedValue(publication), findUnique:jest.fn().mockResolvedValue(publication)},
  };
  const branches = {branchFor:jest.fn().mockResolvedValue({id:'main-branch'})};
  const client = prisma as unknown as PrismaService;
  const activity = {} as ActivityService;
  const service = new OtaService(client, new ProjectsService(client, activity), activity,
    branches as unknown as BranchesService, {} as LocksService);
  return {prisma,branches,service};
}

describe('OTA read scope', () => {
  it.each([undefined, 3])('authorizes once before reading a bundle (version: %s)', async (version) => {
    const {prisma,branches,service} = setup();
    prisma.$queryRaw.mockResolvedValue([{id:'publication',version:3,createdAt:publication.createdAt,branch:'main',translations:{title:'Published text'}}]);
    const bundle = await service.bundle('member','project-id',{locale:'en',version,publicationId:'publication'});
    expect(bundle.body.translations).toEqual({title:'Published text'});
    expect(bundle.body.project).toBe('project-slug');
    expect(bundle.publicationId).toBe('publication');
    expect(prisma.teamMember.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.teamMember.findMany).toHaveBeenCalledWith({where:{userId:'member'},select:{teamId:true}});
    expect(prisma.project.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.project.findFirst).toHaveBeenCalledWith({where:{id:'project-id',teamId:{in:['allowed-team']}},
      select:{slug:true,locales:{select:{code:true}}}});
    expect(branches.branchFor).toHaveBeenCalledWith('project-id','main');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.project.findFirst.mock.invocationCallOrder[0]).toBeLessThan(prisma.$queryRaw.mock.invocationCallOrder[0]);
  });

  it.each([{version:undefined, includePluralForms:false},{version:3,includePluralForms:true}])(
    'pulls only the selected locale from storage ($version, plural: $includePluralForms)', async ({version,includePluralForms}) => {
      const {prisma,service} = setup();
      prisma.$queryRaw.mockResolvedValue([{id:'publication',version:3,createdAt:publication.createdAt,branch:'main',
        translations:{title:'Published text'},...(includePluralForms?{pluralForms:{title:{other:'Recorded form'}}}:{})}]);
      prisma.otaPublication.findUnique.mockResolvedValue({...publication,pluralPayload:{en:{title:{other:'Recorded form'}}}});
      const data = await service.bundle('member','project-id',{locale:'en',version,publicationId:'publication',includePluralForms:String(includePluralForms)});
      expect(data.body.translations).toEqual({title:'Published text'});
      if (includePluralForms) expect(data.body.pluralForms).toEqual({title:{other:'Recorded form'}});
      else expect(data.body).not.toHaveProperty('pluralForms');
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      const [statement] = prisma.$queryRaw.mock.calls[0] as unknown as [{sql:string;values:unknown[]}];
      expect(statement.sql).toContain('p.payload -> ?::text AS translations');
      expect(statement.sql.includes('p.plural_payload')).toBe(includePluralForms);
      expect(statement.sql.includes('AND p.version = ?::integer')).toBe(version!==undefined);
      expect(statement.values).toEqual(['en',...(includePluralForms?['en']:[]),'project-id','main-branch',...(version===undefined?[]:[version])]);
      expect(prisma.otaPublication.findFirst).not.toHaveBeenCalled();
      expect(prisma.otaPublication.findUnique).not.toHaveBeenCalled();
    },
  );

  it('lists only projected publication metadata after checking membership without live key counts', async () => {
    const {prisma,service} = setup();
    expect(await service.list('member','project-id')).toEqual([{
      id:'publication',version:3,createdAt:publication.createdAt,branch:'main',locales:['en','he'],translations:3,
    }]);
    expect(prisma.project.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.project.findFirst).toHaveBeenCalledWith({where:{id:'project-id',teamId:{in:['allowed-team']}},select:{id:true}});
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw.mock.calls[0].slice(1)).toEqual(['project-id']);
    expect(prisma.project.findFirst.mock.invocationCallOrder[0]).toBeLessThan(prisma.$queryRaw.mock.invocationCallOrder[0]);
    expect(prisma.otaPublication.findMany).not.toHaveBeenCalled();
  });

  it('denies a list before requesting any projections', async () => {
    const {prisma,service} = setup();
    prisma.project.findFirst.mockResolvedValue(null);
    await expect(service.list('outsider','project-id')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.otaPublication.findMany).not.toHaveBeenCalled();
  });

  it('rejects an inaccessible project before fetching the branch or either publication path', async () => {
    const {prisma,branches,service} = setup();
    prisma.project.findFirst.mockResolvedValue(null);
    await expect(service.bundle('outsider','project-id',{locale:'en',version:3})).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.project.findFirst).toHaveBeenCalledTimes(1);
    expect(branches.branchFor).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.otaPublication.findFirst).not.toHaveBeenCalled();
    expect(prisma.otaPublication.findUnique).not.toHaveBeenCalled();
  });
});
