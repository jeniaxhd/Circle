import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { CirclesService } from '../circles/circles.service.js';
import { CreatePostDto } from './dto/create-post.dto.js';
import { UpdatePostDto } from './dto/update-post.dto.js';
import { ListPostsDto } from './dto/list-posts.dto.js';
import { PostsService } from './posts.service.js';
import { StorageService } from '../storage/storage.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import { ImagesService } from '../images/images.service.js';
import { Prisma } from '../generated/prisma/client.js';

const prisma = {
  $transaction: vi.fn(),
  fileCleanupTask: { create: vi.fn() },
  post: {
    create: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
};
const circles = { findCircleById: vi.fn() };
const storages = { uploadImage: vi.fn(), deleteImage: vi.fn() };
const jobs = { removeImage: vi.fn() };
const tx = {
  $queryRaw: vi.fn(),
  post: { update: vi.fn(), updateMany: vi.fn(), delete: vi.fn() },
  fileCleanupTask: { create: vi.fn(), createMany: vi.fn() },
};
let service: PostsService;
let images: ImagesService;

beforeEach(() => {
  vi.resetAllMocks();
  prisma.$transaction.mockImplementation(async (callback) => callback(tx));
  tx.$queryRaw.mockResolvedValue([]);
  circles.findCircleById.mockResolvedValue({ id: 10 });
  prisma.post.findMany.mockResolvedValue([]);

  images = new ImagesService(
    prisma as unknown as PrismaService,
    storages as unknown as StorageService,
    jobs as unknown as JobsService,
  );
  service = new PostsService(
    prisma as unknown as PrismaService,
    circles as unknown as CirclesService,
    images,
  );
});

describe('Posts access control', () => {
  it.each(['create', 'findAll', 'findOne', 'update', 'remove'] as const)(
    'rejects %s when the requester is outside the circle',
    async (operation) => {
      circles.findCircleById.mockRejectedValue(new NotFoundException());
      const actions = {
        create: () => service.create(1, 10, { text: 'Hello' }),
        findAll: () => service.findAll(1, 10, new ListPostsDto()),
        findOne: () => service.findOne(1, 10, 20),
        update: () => service.update(1, 10, 20, { text: 'Edited' }),
        remove: () => service.remove(1, 10, 20),
      };

      await expect(actions[operation]()).rejects.toBeInstanceOf(
        NotFoundException,
      );
      for (const query of Object.values(prisma.post)) {
        expect(query).not.toHaveBeenCalled();
      }
    },
  );

  it('looks up a post by both post ID and circle ID', async () => {
    prisma.post.findFirst.mockResolvedValue(null);

    await expect(service.findOne(1, 10, 20)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.post.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 20, circleId: 10 } }),
    );
  });

  it.each(['update', 'remove'] as const)(
    'rejects %s for another author even when the requester can access the circle',
    async (operation) => {
      prisma.post.findFirst.mockResolvedValue({
        id: 20,
        circleId: 10,
        authorId: 2,
      });
      const action =
        operation === 'update'
          ? service.update(1, 10, 20, { text: 'Edited' })
          : service.remove(1, 10, 20);

      await expect(action).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.post.update).not.toHaveBeenCalled();
      expect(prisma.post.delete).not.toHaveBeenCalled();
    },
  );

  it('takes the author and circle from trusted arguments, not body fields', async () => {
    const dto = { text: 'Hello', authorId: 999, circleId: 999 };
    await service.create(1, 10, dto);

    expect(prisma.post.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { authorId: 1, circleId: 10, text: 'Hello' },
        include: { author: { select: { id: true, name: true } } },
      }),
    );
  });

  it('scopes the feed to its circle and limits the returned author fields', async () => {
    await service.findAll(1, 10, new ListPostsDto());

    expect(prisma.post.findMany).toHaveBeenCalledWith({
      where: { circleId: 10, id: undefined },
      orderBy: { id: 'desc' },
      take: 21,
      include: { author: { select: { id: true, name: true } } },
    });
  });

  it("updates the author's own post and returns the result", async () => {
    prisma.post.findFirst.mockResolvedValue({
      id: 20,
      circleId: 10,
      authorId: 1,
    });
    const edited = { id: 20, text: 'Edited' };
    prisma.post.update.mockResolvedValue(edited);

    await expect(
      service.update(1, 10, 20, { text: 'Edited' }),
    ).resolves.toEqual(edited);
    expect(prisma.post.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 20, circleId: 10, authorId: 1 },
        data: { text: 'Edited' },
      }),
    );
  });

  it("deletes the author's own post without returning a body", async () => {
    prisma.post.findFirst.mockResolvedValue({
      id: 20,
      circleId: 10,
      authorId: 1,
    });

    prisma.post.findFirst.mockResolvedValue({
      id: 20,
      circleId: 10,
      authorId: 1,
      imageKey: null,
    });
    await expect(service.remove(1, 10, 20)).resolves.toBeUndefined();
    expect(tx.post.delete).toHaveBeenCalledWith({
      where: { id: 20, circleId: 10, authorId: 1, imageKey: null },
    });
    expect(tx.fileCleanupTask.create).not.toHaveBeenCalled();
  });
});

describe('Posts pagination', () => {
  it('returns only the requested page and a cursor for the last returned post', async () => {
    prisma.post.findMany.mockResolvedValue([{ id: 9 }, { id: 7 }, { id: 3 }]);
    const page = await service.findAll(1, 10, { limit: 2, cursor: 12 });
    expect(page).toEqual({ items: [{ id: 9 }, { id: 7 }], nextCursor: 7 });
    expect(prisma.post.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { circleId: 10, id: { lt: 12 } },
        take: 3,
      }),
    );
  });
  it('returns no next cursor when exactly one page remains', async () => {
    prisma.post.findMany.mockResolvedValue([{ id: 9 }, { id: 7 }]);
    expect(await service.findAll(1, 10, { limit: 2 })).toEqual({
      items: [{ id: 9 }, { id: 7 }],
      nextCursor: null,
    });
  });
  it('returns an empty page without a next cursor', async () => {
    expect(await service.findAll(1, 10, { limit: 2 })).toEqual({
      items: [],
      nextCursor: null,
    });
  });
});

describe.each([CreatePostDto, UpdatePostDto])('%s validation', (Dto) => {
  it.each([undefined, null, '', '   ', 123, 'x'.repeat(5001)])(
    'rejects missing, empty, non-string, or oversized text (case %#)',
    async (text) => {
      const dto = Object.assign(new Dto(), { text });
      expect(await validate(dto)).not.toHaveLength(0);
    },
  );

  it('accepts non-empty text within the limit', async () => {
    const dto = Object.assign(new Dto(), { text: 'Hello, circle!' });
    expect(await validate(dto)).toHaveLength(0);
  });
});

describe('Post image outbox', () => {
  const file = {
    buffer: Buffer.from('test'),
    mimetype: 'image/png',
  } as Express.Multer.File;
  beforeEach(() => {
    prisma.post.findFirst.mockResolvedValue({
      id: 20,
      circleId: 10,
      authorId: 1,
      imageKey: 'old-key',
    });
    storages.uploadImage.mockResolvedValue('new-key');
    tx.post.update.mockResolvedValue({ id: 20, imageKey: 'new-key' });
  });

  it('saves the new key and schedules only the old image in the same transaction', async () => {
    const updated = { id: 20, imageKey: 'new-key' };
    tx.post.update.mockResolvedValue(updated);
    await expect(service.uploadImage(1, 20, 10, file)).resolves.toBe(updated);
    expect(tx.post.update).toHaveBeenCalledWith({
      where: { id: 20, circleId: 10, authorId: 1, imageKey: 'old-key' },
      data: { imageKey: 'new-key' },
    });
    expect(tx.fileCleanupTask.create).toHaveBeenCalledExactlyOnceWith({
      data: { imageKey: 'old-key' },
    });
    expect(prisma.fileCleanupTask.create).not.toHaveBeenCalled();
    expect(storages.deleteImage).not.toHaveBeenCalled();
    expect(jobs.removeImage).not.toHaveBeenCalled();
  });

  it('does not schedule cleanup on the first successful upload', async () => {
    prisma.post.findFirst.mockResolvedValue({
      id: 20,
      circleId: 10,
      authorId: 1,
      imageKey: null,
    });
    await service.uploadImage(1, 20, 10, file);
    expect(tx.fileCleanupTask.create).not.toHaveBeenCalled();
    expect(prisma.fileCleanupTask.create).not.toHaveBeenCalled();
  });

  it('schedules the unattached new image outside a failed transaction', async () => {
    const error = new Error('Database update failed');
    tx.post.update.mockRejectedValue(error);
    await expect(service.uploadImage(1, 20, 10, file)).rejects.toBe(error);
    expect(prisma.fileCleanupTask.create).toHaveBeenCalledExactlyOnceWith({
      data: { imageKey: 'new-key' },
    });
    expect(tx.fileCleanupTask.create).not.toHaveBeenCalled();
  });

  it('preserves the original error when scheduling cleanup also fails', async () => {
    const error = new Error('Database update failed');
    tx.post.update.mockRejectedValue(error);
    prisma.fileCleanupTask.create.mockRejectedValue(
      new Error('Cleanup scheduling failed'),
    );
    const log = vi
      .spyOn(
        (
          images as unknown as {
            logger: { error: (...args: unknown[]) => void };
          }
        ).logger,
        'error',
      )
      .mockImplementation(() => {});
    try {
      await expect(service.uploadImage(1, 20, 10, file)).rejects.toBe(error);
      expect(log).toHaveBeenCalledOnce();
    } finally {
      log.mockRestore();
    }
  });

  it('schedules the new image if creating the transactional old-image task fails', async () => {
    const error = new Error('Outbox insert failed');
    tx.fileCleanupTask.create.mockRejectedValue(error);
    await expect(service.uploadImage(1, 20, 10, file)).rejects.toBe(error);
    expect(prisma.fileCleanupTask.create).toHaveBeenCalledExactlyOnceWith({
      data: { imageKey: 'new-key' },
    });
  });

  it('returns a conflict after concurrent replacement and schedules the unused upload', async () => {
    tx.post.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('No matching post', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
    await expect(service.uploadImage(1, 20, 10, file)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.fileCleanupTask.create).toHaveBeenCalledExactlyOnceWith({
      data: { imageKey: 'new-key' },
    });
    expect(tx.fileCleanupTask.create).not.toHaveBeenCalled();
  });

  it('leaves the database untouched when uploading fails', async () => {
    const error = new Error('Upload failed');
    storages.uploadImage.mockRejectedValue(error);
    await expect(service.uploadImage(1, 20, 10, file)).rejects.toBe(error);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.fileCleanupTask.create).not.toHaveBeenCalled();
  });

  it('deletes a post and schedules its photo through the transaction', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 20 }])
      .mockResolvedValueOnce([{ imageKey: 'comment-key' }, { imageKey: null }]);
    await service.remove(1, 10, 20);
    expect(tx.fileCleanupTask.createMany).toHaveBeenCalledWith({
      data: [{ imageKey: 'comment-key' }],
    });
    expect(tx.post.delete).toHaveBeenCalledWith({
      where: { id: 20, circleId: 10, authorId: 1, imageKey: 'old-key' },
    });
    expect(tx.fileCleanupTask.create).toHaveBeenCalledExactlyOnceWith({
      data: { imageKey: 'old-key' },
    });
    expect(jobs.removeImage).not.toHaveBeenCalled();
  });

  it('does not schedule cleanup when conditional image removal conflicts', async () => {
    tx.post.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.removeImage(1, 20, 10)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.fileCleanupTask.create).not.toHaveBeenCalled();
  });

  it('clears the image and schedules cleanup without deleting the post', async () => {
    tx.post.updateMany.mockResolvedValue({ count: 1 });
    await service.removeImage(1, 20, 10);
    expect(tx.fileCleanupTask.create).toHaveBeenCalledExactlyOnceWith({
      data: { imageKey: 'old-key' },
    });
    expect(tx.post.delete).not.toHaveBeenCalled();
  });
});
