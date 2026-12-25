import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ImageFile, UploadImage } from '../images/image-upload.js';
import { CurrentUserId } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { PostsService } from './posts.service.js';
import { CreatePostDto } from './dto/create-post.dto.js';
import { UpdatePostDto } from './dto/update-post.dto.js';
import { ListPostsDto } from './dto/list-posts.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('circles/:circleId/posts')
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Post()
  create(
    @CurrentUserId() userId: number,
    @Param('circleId', ParseIntPipe) circleId: number,
    @Body() dto: CreatePostDto,
  ) {
    return this.postsService.create(userId, circleId, dto);
  }

  @Get()
  findAll(
    @CurrentUserId() userId: number,
    @Param('circleId', ParseIntPipe) circleId: number,
    @Query() dto: ListPostsDto,
  ) {
    return this.postsService.findAll(userId, circleId, dto);
  }

  @Get(':postId')
  findOne(
    @CurrentUserId() userId: number,
    @Param('circleId', ParseIntPipe) circleId: number,
    @Param('postId', ParseIntPipe) postId: number,
  ) {
    return this.postsService.findOne(userId, circleId, postId);
  }

  @Patch(':postId')
  update(
    @CurrentUserId() userId: number,
    @Param('circleId', ParseIntPipe) circleId: number,
    @Param('postId', ParseIntPipe) postId: number,
    @Body() dto: UpdatePostDto,
  ) {
    return this.postsService.update(userId, circleId, postId, dto);
  }

  @Delete(':postId')
  @HttpCode(204)
  remove(
    @CurrentUserId() userId: number,
    @Param('circleId', ParseIntPipe) circleId: number,
    @Param('postId', ParseIntPipe) postId: number,
  ) {
    return this.postsService.remove(userId, circleId, postId);
  }

  @UploadImage(':postId/image')
  uploadImage(
    @CurrentUserId() userId: number,
    @Param('circleId', ParseIntPipe) circleId: number,
    @Param('postId', ParseIntPipe) postId: number,
    @ImageFile() file: Express.Multer.File,
  ) {
    return this.postsService.uploadImage(userId, postId, circleId, file);
  }

  @Get(':postId/image')
  getImage(
    @CurrentUserId() userId: number,
    @Param('circleId', ParseIntPipe) circleId: number,
    @Param('postId', ParseIntPipe) postId: number,
  ) {
    return this.postsService.getImage(userId, postId, circleId);
  }

  @Delete(':postId/image')
  @HttpCode(204)
  removeImage(
    @CurrentUserId() userId: number,
    @Param('circleId', ParseIntPipe) circleId: number,
    @Param('postId', ParseIntPipe) postId: number,
  ) {
    return this.postsService.removeImage(userId, postId, circleId);
  }
}
