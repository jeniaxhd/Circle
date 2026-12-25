import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { SchedulerRegistry } from '@nestjs/schedule';
import { getQueueToken, getSharedConfigToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { JobsService } from '../src/jobs/jobs.service.js';
import { FileCleanupProcessor } from '../src/jobs/file-cleanup.processor.js';
import { StorageService } from '../src/storage/storage.service.js';

describe('File cleanup with PostgreSQL, Redis and MinIO', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: Queue;
  let storage: StorageService;
  let jobs: JobsService;
  let s3: S3Client;
  let bucket: string;
  let circleId: number;
  const circleIds: number[] = [];
  let userId: number;
  let token: string;
  const keys = new Set<string>();
  const prefix = 'outbox-verification-' + randomUUID();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=',
    'base64',
  );
  const crons = () => [...app.get(SchedulerRegistry).getCronJobs().values()];
  const stopCron = async () => {
    for (const cron of crons()) await cron.stop();
  };
  const startCron = () => crons().forEach((cron) => cron.start());
  async function exists(key: string) {
    try {
      await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return true;
    } catch (error) {
      if (
        (error as { $metadata?: { httpStatusCode?: number } }).$metadata
          ?.httpStatusCode === 404
      )
        return false;
      throw error;
    }
  }
  async function waitForCleanup(key: string) {
    const until = Date.now() + 15000;
    while (Date.now() < until) {
      const record = await prisma.fileCleanupTask.findFirst({
        where: { imageKey: key },
      });
      if (record?.dispatchedAt && !(await exists(key))) {
        const job = await queue.getJob('file-cleanup-' + record.id);
        if (job && (await job.getState()) === 'completed') return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(
      'Outbox task was not dispatched and completed within 15 seconds',
    );
  }
  async function createPost() {
    const result = await request(app.getHttpServer())
      .post(`/circles/${circleId}/posts`)
      .auth(token, { type: 'bearer' })
      .send({ text: 'Disposable outbox test' })
      .expect(201);
    return `/circles/${circleId}/posts/${result.body.id}`;
  }
  async function upload(path: string) {
    const result = await request(app.getHttpServer())
      .post(path + '/image')
      .auth(token, { type: 'bearer' })
      .attach('file', png, { filename: 'test.png', contentType: 'image/png' })
      .expect(201);
    return result.body.imageKey as string;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getSharedConfigToken())
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService) => {
          const redis = new URL(config.getOrThrow<string>('REDIS_URL'));
          return {
            connection: {
              host: redis.hostname,
              port: Number(redis.port || 6379),
            },
            prefix,
          };
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useLogger(false);
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    prisma = app.get(PrismaService);
    storage = app.get(StorageService);
    jobs = app.get(JobsService);
    const realFindMany = prisma.fileCleanupTask.findMany.bind(
      prisma.fileCleanupTask,
    );
    // Restrict this process's dispatcher to its disposable image keys.
    vi.spyOn(prisma.fileCleanupTask, 'findMany').mockImplementation(
      (args: any) =>
        realFindMany({
          ...args,
          where: { AND: [args?.where ?? {}, { imageKey: { in: [...keys] } }] },
        }) as any,
    );
    const realUpload = storage.uploadImage.bind(storage);
    vi.spyOn(storage, 'uploadImage').mockImplementation(async (...args) => {
      const key = await realUpload(...args);
      keys.add(key);
      return key;
    });
    await app.init();
    await stopCron();
    expect(crons()).toHaveLength(2);
    queue = app.get(getQueueToken('file-cleanup'));
    expect(queue.opts.prefix).toBe(prefix);
    await queue.waitUntilReady();
    await app.get(FileCleanupProcessor).worker.waitUntilReady();
    const config = app.get(ConfigService);
    bucket = config.getOrThrow<string>('S3_BUCKET');
    s3 = new S3Client({
      endpoint: config.getOrThrow<string>('S3_ENDPOINT'),
      region: config.getOrThrow<string>('S3_REGION'),
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.getOrThrow<string>('S3_ACCESS_KEY_ID'),
        secretAccessKey: config.getOrThrow<string>('S3_SECRET_ACCESS_KEY'),
      },
      maxAttempts: 1,
    });
    const user = await prisma.user.create({
      data: {
        email: `outbox-${randomUUID()}@example.invalid`,
        name: 'Outbox test',
        passwordHash: 'unused-test-fixture',
      },
    });
    userId = user.id;
    token = app.get(JwtService).sign({ sub: userId });
    const circle = await prisma.circle.create({
      data: {
        name: 'Outbox disposable test',
        memberships: { create: { userId, role: 'OWNER' } },
      },
    });
    circleId = circle.id;
    circleIds.push(circleId);
  }, 20000);

  afterAll(async () => {
    try {
      if (app) {
        await stopCron();
        await app.get(FileCleanupProcessor).worker.close();
      }
      vi.restoreAllMocks();
      if (storage) for (const key of keys) await storage.deleteImage(key);
      if (prisma && keys.size)
        await prisma.fileCleanupTask.deleteMany({
          where: { imageKey: { in: [...keys] } },
        });
      if (prisma && circleIds.length)
        await prisma.circle.deleteMany({ where: { id: { in: circleIds } } });
      if (prisma && userId)
        await prisma.user.deleteMany({ where: { id: userId } });
      if (queue && queue.opts.prefix === prefix)
        await queue.obliterate({ force: true });
      if (prisma && keys.size)
        expect(
          await prisma.fileCleanupTask.count({
            where: { imageKey: { in: [...keys] } },
          }),
        ).toBe(0);
      if (prisma && userId)
        expect(await prisma.user.count({ where: { id: userId } })).toBe(0);
    } finally {
      s3?.destroy();
      await app?.close();
    }
  }, 20000);

  it('replaces a photo through outbox and cron while keeping the new object', async () => {
    await stopCron();
    const path = await createPost();
    const oldKey = await upload(path);
    expect(
      await prisma.fileCleanupTask.count({ where: { imageKey: oldKey } }),
    ).toBe(0);
    const newKey = await upload(path);
    expect(newKey).not.toBe(oldKey);
    expect(await exists(oldKey)).toBe(true);
    expect(await exists(newKey)).toBe(true);
    const pending = await prisma.fileCleanupTask.findFirstOrThrow({
      where: { imageKey: oldKey },
    });
    expect(pending.dispatchedAt).toBeNull();
    expect(
      await prisma.fileCleanupTask.count({ where: { imageKey: newKey } }),
    ).toBe(0);
    startCron();
    await waitForCleanup(oldKey);
    expect(await exists(newKey)).toBe(true);
    const link = await request(app.getHttpServer())
      .get(path + '/image')
      .auth(token, { type: 'bearer' })
      .expect(200);
    const file = await fetch(link.text, { signal: AbortSignal.timeout(5000) });
    expect(file.status).toBe(200);
    expect(Buffer.from(await file.arrayBuffer())).toEqual(png);
  }, 20000);

  it('removes only the image through outbox while preserving the post', async () => {
    await stopCron();
    const path = await createPost();
    const key = await upload(path);
    await request(app.getHttpServer())
      .delete(path + '/image')
      .auth(token, { type: 'bearer' })
      .expect(204);
    const post = await request(app.getHttpServer())
      .get(path)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(post.body.imageKey).toBeNull();
    expect(
      (
        await prisma.fileCleanupTask.findFirstOrThrow({
          where: { imageKey: key },
        })
      ).dispatchedAt,
    ).toBeNull();
    startCron();
    await waitForCleanup(key);
    await request(app.getHttpServer())
      .get(path + '/image')
      .auth(token, { type: 'bearer' })
      .expect(404);
  }, 20000);

  it('deletes a post and retains its cleanup task until worker completion', async () => {
    await stopCron();
    const path = await createPost();
    const key = await upload(path);
    await request(app.getHttpServer())
      .delete(path)
      .auth(token, { type: 'bearer' })
      .expect(204);
    await request(app.getHttpServer())
      .get(path)
      .auth(token, { type: 'bearer' })
      .expect(404);
    expect(
      (
        await prisma.fileCleanupTask.findFirstOrThrow({
          where: { imageKey: key },
        })
      ).dispatchedAt,
    ).toBeNull();
    startCron();
    await waitForCleanup(key);
  }, 20000);

  it('keeps tasks pending after a simulated Redis enqueue failure and recovers', async () => {
    await stopCron();
    const path = await createPost();
    const key = await upload(path);
    await request(app.getHttpServer())
      .delete(path + '/image')
      .auth(token, { type: 'bearer' })
      .expect(204);
    const failure = new Error('Simulated Redis enqueue failure');
    const enqueue = vi.spyOn(queue, 'addBulk').mockRejectedValueOnce(failure);
    const log = vi
      .spyOn((jobs as any).logger, 'error')
      .mockImplementation(() => {});
    try {
      await expect(jobs.dispatchPendingFileCleanupTasks()).rejects.toBe(
        failure,
      );
    } finally {
      enqueue.mockRestore();
      log.mockRestore();
    }
    expect(
      (
        await prisma.fileCleanupTask.findFirstOrThrow({
          where: { imageKey: key },
        })
      ).dispatchedAt,
    ).toBeNull();
    expect(await exists(key)).toBe(true);
    startCron();
    await waitForCleanup(key);
  }, 20000);

  async function createCircle() {
    const created = await prisma.circle.create({
      data: {
        name: 'Disposable circle cleanup',
        memberships: { create: { userId, role: 'OWNER' } },
      },
    });
    circleIds.push(created.id);
    return created.id;
  }
  async function createPostIn(id: number) {
    const created = await request(app.getHttpServer())
      .post(`/circles/${id}/posts`)
      .auth(token, { type: 'bearer' })
      .send({ text: 'Circle cleanup fixture' })
      .expect(201);
    return `/circles/${id}/posts/${created.body.id}`;
  }

  it('cleans every photo in a deleted circle and preserves files in another circle', async () => {
    await stopCron();
    const target = await createCircle();
    const first = await createPostIn(target);
    const second = await createPostIn(target);
    await createPostIn(target);
    const firstKey = await upload(first);
    const secondKey = await upload(second);
    const preserved = await upload(await createPost());
    await request(app.getHttpServer())
      .delete(`/circles/${target}`)
      .auth(token, { type: 'bearer' })
      .expect(204);
    expect(
      await prisma.circle.findUnique({ where: { id: target } }),
    ).toBeNull();
    expect(await prisma.post.count({ where: { circleId: target } })).toBe(0);
    const tasks = await prisma.fileCleanupTask.findMany({
      where: { imageKey: { in: [firstKey, secondKey] } },
    });
    expect(tasks.map((task) => task.imageKey).sort()).toEqual(
      [firstKey, secondKey].sort(),
    );
    expect(tasks.every((task) => task.dispatchedAt === null)).toBe(true);
    expect(
      await prisma.fileCleanupTask.count({ where: { imageKey: preserved } }),
    ).toBe(0);
    startCron();
    await Promise.all([waitForCleanup(firstKey), waitForCleanup(secondKey)]);
    expect(await exists(preserved)).toBe(true);
  }, 20000);

  it('deletes an empty circle without creating cleanup tasks', async () => {
    await stopCron();
    const target = await createCircle();
    const before = await prisma.fileCleanupTask.count({
      where: { imageKey: { in: [...keys] } },
    });
    await request(app.getHttpServer())
      .delete(`/circles/${target}`)
      .auth(token, { type: 'bearer' })
      .expect(204);
    expect(
      await prisma.fileCleanupTask.count({
        where: { imageKey: { in: [...keys] } },
      }),
    ).toBe(before);
  });

  it('cleans both files if circle deletion wins over a concurrent upload', async () => {
    await stopCron();
    const target = await createCircle();
    const path = await createPostIn(target);
    const oldKey = await upload(path);
    let uploaded!: () => void;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      uploaded = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = vi.mocked(storage.uploadImage).getMockImplementation()!;
    let newKey = '';
    vi.mocked(storage.uploadImage).mockImplementationOnce(async (...args) => {
      const key = await original(...args);
      newKey = key;
      uploaded();
      await gate;
      return key;
    });
    const uploading = request(app.getHttpServer())
      .post(path + '/image')
      .auth(token, { type: 'bearer' })
      .attach('file', png, { filename: 'race.png', contentType: 'image/png' })
      .then((response) => response);
    try {
      await ready;
      await request(app.getHttpServer())
        .delete(`/circles/${target}`)
        .auth(token, { type: 'bearer' })
        .expect(204);
    } finally {
      release();
    }
    expect((await uploading).status).toBe(409);
    expect(
      await prisma.fileCleanupTask.count({
        where: { imageKey: { in: [oldKey, newKey] } },
      }),
    ).toBe(2);
    startCron();
    await Promise.all([waitForCleanup(oldKey), waitForCleanup(newKey)]);
  }, 20000);

  it('collects the latest key when replacement commits before post locks are acquired', async () => {
    await stopCron();
    const target = await createCircle();
    const path = await createPostIn(target);
    const oldKey = await upload(path);
    let reached!: () => void;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const realTransaction = prisma.$transaction.bind(prisma);
    let intercepted = false;
    const transaction = vi.spyOn(prisma, '$transaction').mockImplementation(((
      callback: any,
      options: any,
    ) =>
      realTransaction(
        async (tx: any) =>
          callback(
            new Proxy(tx, {
              get(target, property) {
                if (property === '$queryRaw')
                  return async (...args: any[]) => {
                    const sql = Array.isArray(args[0]) ? args[0].join('') : '';
                    if (!intercepted && sql.includes('FROM "Post"')) {
                      intercepted = true;
                      reached();
                      await gate;
                    }
                    return target.$queryRaw(...args);
                  };
                return target[property];
              },
            }),
          ),
        options,
      )) as any);
    const deletion = request(app.getHttpServer())
      .delete(`/circles/${target}`)
      .auth(token, { type: 'bearer' })
      .then((response) => response);
    let newKey = '';
    try {
      await ready;
      newKey = await upload(path);
    } finally {
      release();
    }
    try {
      expect((await deletion).status).toBe(204);
    } finally {
      transaction.mockRestore();
    }
    expect(
      await prisma.fileCleanupTask.count({
        where: { imageKey: { in: [oldKey, newKey] } },
      }),
    ).toBe(2);
    startCron();
    await Promise.all([waitForCleanup(oldKey), waitForCleanup(newKey)]);
  }, 20000);
});
