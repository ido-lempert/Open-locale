import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { OtaService } from './ota.service';
import { matchesIfNoneMatch } from './ota-etag';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SessionOnlyGuard } from '../auth/session-only.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthPrincipal } from '../auth/auth.service';

class PublishDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  branch?: string;
}

@Controller('projects/:projectId/ota')
export class OtaController {
  constructor(private readonly ota: OtaService) {}

  // Publish is a release action: admin + signed-in session (like branches).
  @Post('publish')
  @UseGuards(JwtAuthGuard, SessionOnlyGuard)
  publish(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Body() dto: PublishDto) {
    return this.ota.publish(user.userId, projectId, dto.branch);
  }

  // Pull endpoints: any project member or read-scope API token. Never public.
  @Get()
  @UseGuards(JwtAuthGuard)
  list(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string) {
    return this.ota.list(user.userId, projectId);
  }

  @Get('latest')
  @UseGuards(JwtAuthGuard)
  async latest(
    @CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query('locale') locale: unknown, @Query('branch') branch: unknown,
    @Query('publicationId') publicationId: unknown,
    @Query('includePluralForms') includePluralForms: unknown,
    @Req() req: { headers: Record<string, string | undefined> }, @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(this.ota, user, projectId, { locale, branch, publicationId, includePluralForms }, req, res);
  }

  @Get(':version/:locale')
  @UseGuards(JwtAuthGuard)
  async version(
    @CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('version', ParseIntPipe) version: number, @Param('locale') locale: string,
    @Query('branch') branch: unknown,
    @Query('publicationId') publicationId: unknown,
    @Query('includePluralForms') includePluralForms: unknown,
    @Req() req: { headers: Record<string, string | undefined> }, @Res({ passthrough: true }) res: Response,
  ) {
    // Prisma Int is a signed 32-bit value, not every JavaScript integer.
    if (!Number.isSafeInteger(version) || version < -2147483648 || version > 2147483647) {
      throw new BadRequestException('OTA version is outside the supported integer range');
    }
    return this.respond(this.ota, user, projectId, { locale, branch, version, publicationId, includePluralForms }, req, res);
  }

  private async respond(
    ota: OtaService, user: AuthPrincipal, projectId: string,
    opts: { locale?: unknown; branch?: unknown; version?: number; publicationId?: unknown; includePluralForms?: unknown },
    req: { headers: Record<string, string | undefined> }, res: Response,
  ) {
    if (!opts.locale) throw new NotFoundException('locale query parameter is required');
    const { etag, sha256, body, publicationId } = await ota.bundle(user.userId, projectId, { ...opts, locale: opts.locale });
    res.setHeader('ETag', etag);
    res.setHeader('X-OpenLocale-Bundle-SHA256', sha256);
    res.setHeader('X-OpenLocale-Publication-Id', publicationId);
    res.setHeader('Cache-Control', 'private, no-cache');
    // Cross-origin SDK clients need these headers on both 200 and 304.
    res.setHeader('Access-Control-Expose-Headers', 'ETag, X-OpenLocale-Bundle-SHA256, X-OpenLocale-Publication-Id');
    if (matchesIfNoneMatch(req.headers['if-none-match'], etag)) {
      // The digest header rides the 304 too: a client holding the body can
      // re-verify integrity without re-downloading it.
      res.status(304);
      return null;
    }
    return body;
  }
}
