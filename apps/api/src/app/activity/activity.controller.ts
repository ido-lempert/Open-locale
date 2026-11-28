import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ActivityService } from './activity.service';
import { ProjectsService } from '../projects/projects.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthPrincipal } from '../auth/auth.service';

@Controller('projects/:projectId/activity')
@UseGuards(JwtAuthGuard)
export class ActivityController {
  constructor(
    private readonly activity: ActivityService,
    private readonly projects: ProjectsService,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthPrincipal,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query('action') action?: string,
    @Query('actorId') actorId?: string,
    @Query('key') key?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    await this.projects.getFor(user.userId, projectId);
    // Validate only after membership, without changing empty-filter behavior.
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    for (const [field, value] of [['actorId', actorId], ['cursor', cursor]]) {
      if (value && (typeof value !== 'string' || !uuid.test(value))) {
        throw new BadRequestException(`${field} must be a uuid`);
      }
    }
    const pageSize = Number(limit);
    if (limit !== undefined && (typeof limit !== 'string' || !Number.isInteger(pageSize))) {
      throw new BadRequestException('limit must be a finite integer');
    }
    return this.activity.list(projectId, {
      action: action || undefined,
      actorId: actorId || undefined,
      key: key || undefined,
      limit: Math.min(Math.max(pageSize || 50, 1), 100),
      cursor: cursor || undefined,
    });
  }
}
