import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { Cron } from '@nestjs/schedule';

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    @InjectQueue('file-cleanup')
    private readonly fileQueue: Queue,
    private readonly prisma: PrismaService,
  ) {}

  removeImage(imageKey: string) {
    const key = { imageKey };
    return this.fileQueue.add('delete-image', key, {
      backoff: { delay: 2000, type: 'exponential' },
      attempts: 5,
    });
  }

  async dispatchPendingFileCleanupTasks() {
    let operation = 'read pending file cleanup tasks from PostgreSQL';

    try {
      const records = await this.prisma.fileCleanupTask.findMany({
        where: { dispatchedAt: null },
        orderBy: { id: 'asc' },
        take: 50,
        select: { id: true, imageKey: true },
      });

      if (records.length === 0) return;

      const tasks = records.map(({ id, imageKey }) => ({
        name: 'delete-image',
        data: { id, imageKey },
        opts: {
          jobId: `file-cleanup-${id}`,
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
        },
      }));

      operation = 'add file cleanup tasks to BullMQ';
      await this.fileQueue.addBulk(tasks);

      operation = 'mark file cleanup tasks as dispatched in PostgreSQL';
      await this.prisma.fileCleanupTask.updateMany({
        where: {
          id: { in: records.map(({ id }) => id) },
          dispatchedAt: null,
        },
        data: { dispatchedAt: new Date() },
      });
    } catch (error) {
      this.logger.error(`Failed to ${operation}`, error);
      throw error;
    }
  }

@Cron('*/5 * * * * *', {waitForCompletion: true})
  async startTimer(){
    await this.dispatchPendingFileCleanupTasks()
  }
}
