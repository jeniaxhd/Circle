import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from '../auth/auth.service.js';
import { CirclesService } from '../circles/circles.service.js';
import { CommentsService } from '../comments/comments.service.js';
import { EventsService } from '../events/events.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import { MemoriesService } from '../memories/memories.service.js';
import { PostsService } from '../posts/posts.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ImagesService } from './images.service.js';

const file = {
  buffer: Buffer.from('photo'),
  mimetype: 'image/png',
} as Express.Multer.File;

function setup() {
  const record = { id: 5, authorId: 1, imageKey: 'old-key' };
  const table = () => ({
    findFirst: vi.fn().mockResolvedValue(record),
    update: vi.fn().mockResolvedValue({ ...record, imageKey: 'new-key' }),
  });
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(record), update: vi.fn() },
    circle: table(),
    circleMembership: {
      findUnique: vi.fn().mockResolvedValue({ role: 'ADMIN' }),
    },
    comment: table(),
    event: table(),
    memory: table(),
    fileCleanupTask: { create: vi.fn() },
    $transaction: vi.fn((run) => run(prisma)),
  };
  const db = prisma as unknown as PrismaService;
  const storage = {
    uploadImage: vi.fn().mockResolvedValue('new-key'),
    getImage: vi.fn(),
  };
  const images = new ImagesService(
    db,
    storage as unknown as StorageService,
    {} as JobsService,
  );
  const circles = new CirclesService(db, images);
  const posts = { findOne: vi.fn().mockResolvedValue({ id: 4 }) };
  const comments = new CommentsService(
    db,
    posts as unknown as PostsService,
    images,
  );
  const events = new EventsService(db, circles, images);
  const memories = new MemoriesService(db, circles, images);
  const auth = new AuthService(db, {} as JwtService, images);
  return { prisma, storage, circles, posts, comments, events, memories, auth };
}

describe('Image access and ownership', () => {
  it('updates the comment in the requested post and schedules its previous image', async () => {
    const { prisma, comments, posts } = setup();
    await comments.changeImage(1, 2, 4, 5, file);
    expect(posts.findOne).toHaveBeenCalledWith(1, 2, 4);
    expect(prisma.comment.update).toHaveBeenCalledWith({
      where: { id: 5, postId: 4, authorId: 1, imageKey: 'old-key' },
      data: { imageKey: 'new-key' },
    });
    expect(prisma.memory.update).not.toHaveBeenCalled();
    expect(prisma.fileCleanupTask.create).toHaveBeenCalledWith({
      data: { imageKey: 'old-key' },
    });
  });

  it('rejects unauthorized writes before uploading to storage', async () => {
    const { prisma, storage, comments, circles, events, memories } = setup();
    prisma.circleMembership.findUnique.mockResolvedValue({ role: 'MEMBER' });
    await expect(circles.changeImage(2, 5, file)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(comments.changeImage(2, 3, 4, 5, file)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(events.changeImage(2, 3, 5, file)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(memories.uploadImage(2, 5, 3, file)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(storage.uploadImage).not.toHaveBeenCalled();
  });

  it('checks membership before signing a URL', async () => {
    const { prisma, storage, events } = setup();
    prisma.circle.findFirst.mockResolvedValue(null);
    await expect(events.getImage(1, 2, 5)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(storage.getImage).not.toHaveBeenCalled();
  });

  it('restricts avatar updates to the current user and selects only safe fields', async () => {
    const { prisma, auth } = setup();
    await auth.changeImage(1, file);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 1, imageKey: 'old-key' },
      data: { imageKey: 'new-key' },
      select: { id: true, name: true, email: true, imageKey: true },
    });
  });

  it('replaces a circle cover and removes an event image using the expected keys', async () => {
    const { prisma, circles, events } = setup();
    await circles.changeImage(1, 5, file);
    expect(prisma.circle.update).toHaveBeenCalledWith({
      where: {
        id: 5,
        imageKey: 'old-key',
        memberships: { some: { userId: 1, role: { in: ['OWNER', 'ADMIN'] } } },
      },
      data: { imageKey: 'new-key' },
    });
    await events.changeImage(1, 2, 5, null);
    expect(prisma.event.update).toHaveBeenCalledWith({
      where: { id: 5, circleId: 2, authorId: 1, imageKey: 'old-key' },
      data: { imageKey: null },
    });
  });
});
