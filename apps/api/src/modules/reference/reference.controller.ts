import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { WilayaDto } from '@dentclinic/shared';
import { Public } from '../../common/decorators/auth.decorators.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@ApiTags('Reference data')
@Controller('reference')
export class ReferenceController {
  constructor(private readonly prisma: PrismaService) {}

  /** Public: needed by the setup wizard before any account exists. */
  @Public()
  @Get('wilayas')
  wilayas(): Promise<WilayaDto[]> {
    return this.prisma.wilaya.findMany({ orderBy: { code: 'asc' } });
  }
}
