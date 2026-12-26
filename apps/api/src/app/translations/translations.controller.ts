import { BadRequestException, Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { Response } from 'express';

import { TranslationsService } from './translations.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthPrincipal } from '../auth/auth.service';
import { BulkStatusDto, ImportJsonDto, SetStatusDto, UpsertTranslationDto } from './dto';

function exposeExportReceipt(res: Response, header: string, value: string) {
  res.setHeader(header, value);
  res.append('Access-Control-Expose-Headers', header);
}

@Controller('projects/:projectId')
@UseGuards(JwtAuthGuard)
export class TranslationsController {
  constructor(private readonly translations: TranslationsService) {}

  @Put('keys/:keyId/translations')
  upsert(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('keyId', new ParseUUIDPipe()) keyId: string, @Body() dto: UpsertTranslationDto) {
    return this.translations.upsert(user.userId, projectId, keyId, dto.locale, dto.value, dto.expectedVersion, dto.expectedRowId, dto.pluralForms);
  }

  @Post('review/bulk-status')
  bulkSetStatus(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Body() dto: BulkStatusDto) {
    return this.translations.bulkSetStatus(user.userId, projectId, dto);
  }

  @Patch('keys/:keyId/translations/:locale/status')
  setStatus(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('keyId', new ParseUUIDPipe()) keyId: string, @Param('locale') locale: string, @Body() dto: SetStatusDto) {
    return this.translations.setStatus(user.userId, projectId, keyId, locale, dto.status, dto.expectedVersion, dto.expectedRowId);
  }

  @Get('keys/:keyId/translations/:locale/history')
  history(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('keyId', new ParseUUIDPipe()) keyId: string, @Param('locale') locale: string) {
    return this.translations.history(user.userId, projectId, keyId, locale);
  }

  @Get('export/:locale')
  @Header('Cache-Control', 'no-store')
  exportJson(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('flat') flat?: unknown, @Query('format') format?: unknown, @Query('branch') branch?: unknown) {
    return this.translations.exportJsonQuery(user.userId, projectId, locale, flat, format, branch);
  }

  @Get('export/:locale/csv')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('mode') mode: unknown, @Query('branch') branch: unknown, @Res({ passthrough: true }) res: Response) {
    const content = await this.translations.exportCsv(user.userId, projectId, locale, mode, branch);
    if (mode === 'raw') exposeExportReceipt(res, 'X-OpenLocale-CSV-Mode', 'raw');
    return content;
  }

  @Get('export/:locale/android')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/xml; charset=utf-8')
  exportAndroid(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportAndroid(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/stringsdict')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/xml; charset=utf-8')
  exportStringsdict(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportStringsdict(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/xcstrings')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/json; charset=utf-8')
  exportXcstrings(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportXcstrings(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/ios')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  exportIos(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportIos(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/po')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  exportPo(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportPo(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/pot')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  exportPot(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportPot(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/xliff')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/x-xliff+xml; charset=utf-8')
  async exportXliff(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch: unknown, @Query('includeUntranslated') includeUntranslated: unknown, @Query('version') version: unknown, @Res({ passthrough: true }) res: Response) {
    if (version !== undefined && version !== '2.0') throw new BadRequestException('version must be 2.0, or omitted for XLIFF 1.2');
    const text = await this.translations.exportXliff(user.userId, projectId, locale, branch, includeUntranslated, version);
    if (version === '2.0') exposeExportReceipt(res, 'X-OpenLocale-XLIFF-Version', version);
    if (includeUntranslated === 'true') exposeExportReceipt(res, 'X-OpenLocale-XLIFF-Include-Untranslated', 'true');
    return text;
  }

  @Get('export/:locale/resx')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/xml; charset=utf-8')
  exportResx(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportResx(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/reactnative')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/javascript; charset=utf-8')
  exportReactNative(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportReactNative(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/stf')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  exportStf(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportStf(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/srt')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  exportSrt(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportSrt(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/js')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/javascript; charset=utf-8')
  exportJs(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportJs(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/ini')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  exportIni(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportIni(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/properties')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/x-java-properties; charset=utf-8')
  async exportProperties(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch: unknown, @Query('encoding') encoding: unknown, @Res({ passthrough: true }) res: Response) {
    const content = await this.translations.exportProperties(user.userId, projectId, locale, branch, encoding);
    if (encoding === 'ascii') exposeExportReceipt(res, 'X-OpenLocale-Properties-Encoding', 'ascii');
    return content;
  }

  @Get('export/:locale/plist')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  exportPlist(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportPlist(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/php')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  exportPhp(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportPhp(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/qt')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  exportQtTs(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportQtTs(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/xlsx')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  async exportXlsx(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch: unknown, @Res({ passthrough: true }) res: Response) {
    const workbook = await this.translations.exportXlsx(user.userId, projectId, locale, branch);
    res.setHeader('Content-Disposition', `attachment; filename="${locale}.xlsx"`);
    return new StreamableFile(workbook);
  }

  @Get('export/:locale/arb')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/arb+json; charset=utf-8')
  exportArb(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportArb(user.userId, projectId, locale, branch);
  }

  @Get('export/:locale/yaml')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/yaml; charset=utf-8')
  exportYaml(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch?: unknown) {
    return this.translations.exportYaml(user.userId, projectId, locale, branch);
  }

  @Get('export-bundle/:format')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/zip')
  async exportBundle(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('format') format: string, @Query('branch') branch: unknown, @Query('mode') mode: unknown, @Query('encoding') encoding: unknown, @Res({ passthrough: true }) res: Response) {
    const { zip, filename } = await this.translations.exportBundle(user.userId, projectId, format, branch, mode, encoding);
    if (format === 'properties' && encoding === 'ascii') exposeExportReceipt(res, 'X-OpenLocale-Properties-Encoding', 'ascii');
    if (format === 'csv' && mode === 'raw') exposeExportReceipt(res, 'X-OpenLocale-CSV-Mode', 'raw');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return new StreamableFile(zip);
  }

  @Get('tm/:locale/tmx')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/x-tmx+xml; charset=utf-8')
  exportTmx(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string) {
    return this.translations.exportTmx(user.userId, projectId, locale);
  }

  @Get('tm/suggest')
  suggest(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query('locale') locale?: unknown, @Query('source') source?: unknown) {
    return this.translations.suggest(user.userId, projectId, locale ?? '', source ?? '');
  }

  @Post('import-bundle/:format')
  importBundle(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('format') format: string, @Query('branch') branch: unknown, @Body() zip: Buffer) {
    if (!Buffer.isBuffer(zip) || zip.length === 0) throw new BadRequestException('Send the zip archive as an application/zip request body');
    return this.translations.importBundle(user.userId, projectId, format, zip, branch);
  }

  @Get('imports')
  listImportRuns(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string) {
    return this.translations.listImportRuns(user.userId, projectId);
  }

  @Post('import/:locale')
  async importJson(@CurrentUser() user: AuthPrincipal, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Param('locale') locale: string, @Query('branch') branch: unknown, @Query('dryRun') dryRun: unknown, @Body() dto: ImportJsonDto) {
    const query = await this.translations.validateImportQuery(user.userId, projectId, locale, branch, dryRun, dto);
    if (query.dryRun === 'true') return this.translations.importPreview(user.userId, projectId, locale, dto, query.branch);
    if (dto.po != null) return this.translations.importPo(user.userId, projectId, locale, dto.po, query.branch);
    if (dto.pot != null) return this.translations.importPot(user.userId, projectId, locale, dto.pot, query.branch);
    if (dto.xliff != null) return this.translations.importXliff(user.userId, projectId, locale, dto.xliff, query.branch);
    if (dto.resx != null) return this.translations.importResx(user.userId, projectId, locale, dto.resx, query.branch);
    if (dto.properties != null) return this.translations.importProperties(user.userId, projectId, locale, dto.properties, query.branch);
    if (dto.qt != null) return this.translations.importQtTs(user.userId, projectId, locale, dto.qt, query.branch);
    if (dto.php != null) return this.translations.importPhp(user.userId, projectId, locale, dto.php, query.branch);
    if (dto.plist != null) return this.translations.importPlist(user.userId, projectId, locale, dto.plist, query.branch);
    if (dto.arb != null) return this.translations.importArb(user.userId, projectId, locale, dto.arb, query.branch);
    if (dto.yaml != null) return this.translations.importYaml(user.userId, projectId, locale, dto.yaml, query.branch);
    if (dto.csv != null) return this.translations.importCsv(user.userId, projectId, locale, dto.csv, query.branch);
    if (dto.xlsx != null) return this.translations.importXlsx(user.userId, projectId, locale, dto.xlsx, query.branch);
    if (dto.xml != null) return this.translations.importAndroid(user.userId, projectId, locale, dto.xml, query.branch);
    if (dto.strings != null) return this.translations.importIos(user.userId, projectId, locale, dto.strings, query.branch);
    if (dto.stringsdict != null) return this.translations.importStringsdict(user.userId, projectId, locale, dto.stringsdict, query.branch);
    if (dto.xcstrings != null) return this.translations.importXcstrings(user.userId, projectId, locale, dto.xcstrings, query.branch);
    if (dto.ini != null) return this.translations.importIni(user.userId, projectId, locale, dto.ini, query.branch);
    if (dto.js != null) return this.translations.importJs(user.userId, projectId, locale, dto.js, query.branch);
    if (dto.srt != null) return this.translations.importSrt(user.userId, projectId, locale, dto.srt, query.branch);
    if (dto.stf != null) return this.translations.importStf(user.userId, projectId, locale, dto.stf, query.branch);
    if (dto.reactnative != null) return this.translations.importReactNative(user.userId, projectId, locale, dto.reactnative, query.branch);
    if (dto.entries != null) return this.translations.importJson(user.userId, projectId, locale, dto.entries, query.branch);
    throw new BadRequestException('Provide entries (JSON), csv, xlsx, xml, strings, stringsdict, po, pot, xliff, properties, ini, js, srt, stf, reactnative, qt, php, plist, arb, yaml, xcstrings or resx');
  }
}
