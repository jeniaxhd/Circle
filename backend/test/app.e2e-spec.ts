import { JobsService } from '../src/jobs/jobs.service.js';
import { FileCleanupProcessor } from '../src/jobs/file-cleanup.processor.js';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      // Background cleanup is exercised in file-cleanup.e2e-spec.ts.
      // Keep these unrelated API tests from dispatching existing outbox rows.
      .overrideProvider(JobsService)
      .useValue({})
      .overrideProvider(FileCleanupProcessor)
      .useValue({})
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  afterEach(async () => {
    await app.close();
  });
});
