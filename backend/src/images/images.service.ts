import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { JobsService } from '../jobs/jobs.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';

@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
  ) {}

  get(imageKey: string | null) {
    if (!imageKey) throw new NotFoundException('Image not found');
    return this.storage.getImage(imageKey);
  }

  async change<T>(
    oldKey: string | null,
    file: Express.Multer.File | null,
    update: (
      tx: Prisma.TransactionClient,
      imageKey: string | null,
    ) => Promise<T>,
  ): Promise<T> {
    if (!file && !oldKey) throw new NotFoundException('Image not found');
    const newKey = file
      ? await this.storage.uploadImage(file.buffer, file.mimetype)
      : null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await update(tx, newKey);
        if (oldKey) {
          await tx.fileCleanupTask.create({ data: { imageKey: oldKey } });
        }
        return updated;
      });
    } catch (error) {
      if (newKey) await this.cleanupUnattached(newKey);
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new ConflictException(
          'The image or its owner changed during the request',
        );
      }
      throw error;
    }
  }

  private async cleanupUnattached(imageKey: string) {
    try {
      await this.prisma.fileCleanupTask.create({ data: { imageKey } });
    } catch (error) {
      this.logger.error(
        'Failed to schedule cleanup of an unattached image',
        error,
      );
      try {
        await this.jobs.removeImage(imageKey);
      } catch (queueError) {
        this.logger.error(
          'Failed to enqueue cleanup of an unattached image',
          queueError,
        );
      }
    }
  }
}
