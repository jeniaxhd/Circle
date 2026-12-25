import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { ImagesService } from './images.service.js';

@Module({
  imports: [StorageModule, JobsModule],
  providers: [ImagesService],
  exports: [ImagesService],
})
export class ImagesModule {}
