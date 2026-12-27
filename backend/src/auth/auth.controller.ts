import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ImageFile, UploadImage } from '../images/image-upload.js';
import { CurrentUserId } from './current-user.decorator.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

const refreshCookie = 'refreshToken';
const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/auth',
} as const;

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.register(dto);
    response.clearCookie(refreshCookie, refreshCookieOptions);
    return result;
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { accessToken, refreshToken, expiresAt } =
      await this.authService.login(dto);
    response.cookie(refreshCookie, refreshToken, {
      ...refreshCookieOptions,
      ...(dto.rememberMe ? { expires: expiresAt } : {}),
    });
    return { accessToken };
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Req() request: Request) {
    return this.authService.refresh(this.readRefreshToken(request));
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.logout(this.readRefreshToken(request));
    response.clearCookie(refreshCookie, refreshCookieOptions);
  }

  private readRefreshToken(request: Request) {
    const origin = process.env.FRONTEND_ORIGIN ?? 'http://localhost:3001';
    if (request.headers.origin && request.headers.origin !== origin) {
      throw new ForbiddenException();
    }

    return request.headers.cookie?.match(
      /(?:^|;\s*)refreshToken=([\w-]{43})(?=;|$)/,
    )?.[1];
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUserId() userId: number) {
    return this.authService.me(userId);
  }

  @UseGuards(JwtAuthGuard)
  @UploadImage('me/image')
  uploadImage(
    @CurrentUserId() userId: number,
    @ImageFile() file: Express.Multer.File,
  ) {
    return this.authService.changeImage(userId, file);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/image')
  getImage(@CurrentUserId() userId: number) {
    return this.authService.getImage(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('me/image')
  @HttpCode(204)
  removeImage(@CurrentUserId() userId: number) {
    return this.authService.changeImage(userId, null);
  }
}
