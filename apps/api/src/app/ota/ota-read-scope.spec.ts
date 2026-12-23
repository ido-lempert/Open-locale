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
    otaPublication:{findFirst:jest.fn().mockResolvedValue(publication), findUnique:jest.fn().mockResolvedValue(publication)},
  };
  const branches = {branchFor:jest.fn().mockResolvedValue({id:'main-branch'})};
  const client = prisma as unknown as PrismaService;
  const activity = {} as ActivityService;
  const service = new OtaService(client, new ProjectsService(client, activity), activity,
    branches as unknown as BranchesService, {} as LocksService);
  return {prisma,branches,service};
}

describe('OTA read scope', () => {
  it.each([undefined, 3])('authorizes once and selects only bundle metadata (version: %s)', async (version) => {
    const {prisma,branches,service} = setup();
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
    expect(prisma.otaPublication.findFirst).toHaveBeenCalledTimes(version === undefined ? 1 : 0);
    expect(prisma.otaPublication.findUnique).toHaveBeenCalledTimes(version === undefined ? 0 : 1);
  });

  it('rejects an inaccessible project before fetching the branch or either publication path', async () => {
    const {prisma,branches,service} = setup();
    prisma.project.findFirst.mockResolvedValue(null);
    await expect(service.bundle('outsider','project-id',{locale:'en',version:3})).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.project.findFirst).toHaveBeenCalledTimes(1);
    expect(branches.branchFor).not.toHaveBeenCalled();
    expect(prisma.otaPublication.findFirst).not.toHaveBeenCalled();
    expect(prisma.otaPublication.findUnique).not.toHaveBeenCalled();
  });
});
