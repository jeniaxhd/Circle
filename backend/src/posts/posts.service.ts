import { ImagesService } from '../images/images.service.js';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CirclesService } from '../circles/circles.service.js';
import { CreatePostDto } from './dto/create-post.dto.js';
import { UpdatePostDto } from './dto/update-post.dto.js';
import { ListPostsDto } from './dto/list-posts.dto.js';
import { Prisma } from '../generated/prisma/client.js';

const authorInclude = {
  author: { select: { id: true, name: true } },
} as const;

@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly circlesService: CirclesService,
    private readonly images: ImagesService,
  ) {}

  async create(userId: number, circleId: number, dto: CreatePostDto) {
    await this.circlesService.findCircleById(userId, circleId);

    return this.prisma.post.create({
      data: {
        authorId: userId,
        circleId,
        text: dto.text,
      },
      include: authorInclude,
    });
  }

  async findAll(userId: number, circleId: number, dto: ListPostsDto) {
    await this.circlesService.findCircleById(userId, circleId);

    const posts = await this.prisma.post.findMany({
      where: {
        circleId,
        id: dto.cursor === undefined ? undefined : { lt: dto.cursor },
      },
      orderBy: { id: 'desc' },
      take: dto.limit + 1,
      include: authorInclude,
    });

    const hasMore = posts.length > dto.limit;
    const items = posts.slice(0, dto.limit);

    return {
      items,
      nextCursor: hasMore ? items[items.length - 1].id : null,
    };
  }

  async findOne(userId: number, circleId: number, postId: number) {
    await this.circlesService.findCircleById(userId, circleId);

    const post = await this.prisma.post.findFirst({
      where: { id: postId, circleId },
      include: authorInclude,
    });

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    return post;
  }

  async update(
    userId: number,
    circleId: number,
    postId: number,
    dto: UpdatePostDto,
  ) {
    const post = await this.findOne(userId, circleId, postId);

    if (post.authorId !== userId) {
      throw new ForbiddenException('Only the author can edit this post');
    }

    return this.prisma.post.update({
      where: { id: postId, circleId, authorId: userId },
      data: { text: dto.text },
      include: authorInclude,
    });
  }

  async remove(userId: number, circleId: number, postId: number) {
    const post = await this.findOne(userId, circleId, postId);

    if (post.authorId !== userId) {
      throw new ForbiddenException('Only the author can delete this post');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Lock the parent first so a new comment cannot appear before the cascade.
        await tx.$queryRaw`
          SELECT "id" FROM "Post" WHERE "id" = ${postId} AND "circleId" = ${circleId}
          FOR UPDATE
        `;
        const comments = await tx.$queryRaw<{ imageKey: string | null }[]>`
          SELECT "imageKey" FROM "Comment" WHERE "postId" = ${postId}
          ORDER BY "id" FOR UPDATE
        `;
        await tx.post.delete({
          where: {
            id: postId,
            circleId,
            authorId: userId,
            imageKey: post.imageKey,
          },
        });

        if (post.imageKey !== null) {
          await tx.fileCleanupTask.create({
            data: { imageKey: post.imageKey },
          });
        }
        const commentImages = comments.flatMap(({ imageKey }) =>
          imageKey ? [{ imageKey }] : [],
        );
        if (commentImages.length) {
          await tx.fileCleanupTask.createMany({ data: commentImages });
        }
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        throw new ConflictException(
          'The post has changed or was deleted during the request',
        );
      }
      throw err;
    }
  }

  uploadImage(
    userId: number,
    postId: number,
    circleId: number,
    file: Express.Multer.File,
  ) {
    return this.changeImage(userId, postId, circleId, file);
  }

  async removeImage(userId: number, postId: number, circleId: number) {
    await this.changeImage(userId, postId, circleId, null);
  }

  private async changeImage(
    userId: number,
    postId: number,
    circleId: number,
    file: Express.Multer.File | null,
  ) {
    const post = await this.findOne(userId, circleId, postId);
    if (post.authorId !== userId) {
      throw new ForbiddenException(
        'Only the author can change this post image',
      );
    }
    return this.images.change(post.imageKey, file, async (tx, imageKey) => {
      const where = {
        id: postId,
        circleId,
        authorId: userId,
        imageKey: post.imageKey,
      };
      if (imageKey === null) {
        const updated = await tx.post.updateMany({ where, data: { imageKey } });
        if (updated.count !== 1)
          throw new ConflictException(
            'The image has changed or the post was deleted',
          );
        return;
      }
      return tx.post.update({ where, data: { imageKey } });
    });
  }

  async getImage(userId: number, postId: number, circleId: number) {
    const post = await this.findOne(userId, circleId, postId);
    return this.images.get(post.imageKey);
  }
}
